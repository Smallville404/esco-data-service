#!/usr/bin/env node
/**
 * Prepare this codebase for a new client deployment.
 *
 * Usage:
 *   node scripts/onboard-client.mjs \
 *     --name "MG Data Prime" \
 *     --brand-name "MG Data Prime" \
 *     --brand-tagline "Data Hub" \
 *     --domain "https://mgdataprime.com" \
 *     --storefront-domain "https://mgdataprime.store" \
 *     --supabase-ref "yourprojectref" \
 *     --anon-key "eyJ..." \
 *     --target-dir "C:\path\to\mg-data-prime" \
 *     --init-git
 */

import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from "fs";
import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");

function parseArgs(argv) {
  const args = {};
  for (let i = 2; i < argv.length; i++) {
    const key = argv[i];
    if (!key.startsWith("--")) continue;
    const name = key.slice(2);
    const value = argv[i + 1];
    if (!value || value.startsWith("--")) {
      args[name] = true;
    } else {
      args[name] = value;
      i++;
    }
  }
  return args;
}

function usage() {
  console.log(`
Client onboarding script

Required:
  --name           Platform display name (e.g. "MG Data Prime")
  --domain         Main site URL (e.g. "https://mgdataprime.com")
  --supabase-ref   Supabase project ref (or REPLACE_WITH_SUPABASE_REF)
  --anon-key       Supabase anon/publishable key

Optional:
  --brand-name     Sidebar brand line 1 (default: first two words of --name)
  --brand-tagline  Sidebar brand line 2 (default: "Data Hub")
  --storefront-domain  Storefront domain (default: derived from --domain)
  --tagline        Short tagline for meta (default: --name)
  --description    Meta description
  --target-dir     Copy project to this folder first, then apply branding
  --cron-secret    Pre-fill cron SQL comment with this secret
  --init-git       Run git init in the target directory
  --package-name   package.json name slug (default: slugified --name)

Example:
  node scripts/onboard-client.mjs \\
    --name "MG Data Prime" \\
    --domain "https://mgdataprime.com" \\
    --storefront-domain "https://mgdataprime.store" \\
    --supabase-ref "abcxyz123" \\
    --anon-key "eyJ..." \\
    --target-dir "C:\\\\Users\\\\MSI\\\\Documents\\\\mg-data-prime" \\
    --init-git
`);
}

function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function splitBrandName(name) {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 2) return { brandName: name, brandTagline: "Data Hub" };
  return {
    brandName: parts.slice(0, -1).join(" "),
    brandTagline: parts[parts.length - 1],
  };
}

function replaceInFile(root, relPath, replacer) {
  const fullPath = join(root, relPath);
  if (!existsSync(fullPath)) {
    console.warn(`  skip (missing): ${relPath}`);
    return;
  }
  const before = readFileSync(fullPath, "utf8");
  const after = replacer(before);
  writeFileSync(fullPath, after, "utf8");
  console.log(`  updated: ${relPath}`);
}

function buildCronSql(projectRef, anonKey, cronSecret) {
  const templatePath = join(ROOT, "client-setup", "cron-jobs.sql");
  const template = readFileSync(templatePath, "utf8");
  const oldRef = /https:\/\/[a-z0-9]+\.supabase\.co/g;
  const base = `https://${projectRef}.supabase.co`;

  let sql = template.replace(oldRef, base);
  sql = sql.replace(
    /^-- Generated client cron setup for .+$/m,
    `-- Generated client cron setup for ${projectRef}`,
  );

  const header = `-- 1) Run in Supabase SQL Editor AFTER db push:
--    SELECT vault.create_secret('${cronSecret || "<SET_CRON_SECRET>"}', 'CRON_SECRET', 'Cron auth for edge functions');
--    SELECT vault.create_secret('${anonKey}', 'SUPABASE_ANON_KEY', 'Anon key for pg_cron Authorization header');
-- 2) Set the same CRON_SECRET in Edge Function secrets.
`;

  sql = sql.replace(/^-- 1\) Run in Supabase SQL Editor[\s\S]*?-- 2\) Set the same CRON_SECRET.*\n\n/m, header);

  return sql;
}

const args = parseArgs(process.argv);

if (args.help || args.h) {
  usage();
  process.exit(0);
}

const required = ["name", "domain", "supabase-ref", "anon-key"];
const missing = required.filter((k) => !args[k]);
if (missing.length) {
  console.error(`Missing required args: ${missing.join(", ")}\n`);
  usage();
  process.exit(1);
}

const name = args.name;
const domain = args.domain.replace(/\/$/, "");
const storefrontDomain = (args["storefront-domain"] || domain).replace(/\/$/, "");
const supabaseRef = args["supabase-ref"];
const anonKey = args["anon-key"];
const cronSecret = args["cron-secret"] || "";
const tagline = args.tagline || name;
const description =
  args.description || "Professional data reselling platform for merchants and partners";
const split = splitBrandName(name);
const brandName = args["brand-name"] || split.brandName;
const brandTagline = args["brand-tagline"] || split.brandTagline;
const packageName = args["package-name"] || slugify(name);

let workRoot = ROOT;

if (args["target-dir"]) {
  const targetDir = resolve(args["target-dir"]);
  if (existsSync(targetDir)) {
    console.error(`Target directory already exists: ${targetDir}`);
    console.error("Delete it first or choose a different --target-dir");
    process.exit(1);
  }
  console.log(`\nCopying project to ${targetDir} ...`);
  cpSync(ROOT, targetDir, {
    recursive: true,
    filter: (src) =>
      !src.includes("node_modules") &&
      !src.includes("\\dist\\") &&
      !src.includes("/dist/") &&
      !src.includes("\\.git\\") &&
      !src.includes("/.git/") &&
      !src.endsWith("deploy-dist.zip") &&
      !src.includes("\\.env") &&
      !src.endsWith("/.env"),
  });
  workRoot = targetDir;
}

console.log(`\nConfiguring client: ${name}`);
console.log(`Working directory: ${workRoot}\n`);

replaceInFile(workRoot, "package.json", (s) => {
  const pkg = JSON.parse(s);
  pkg.name = packageName;
  return JSON.stringify(pkg, null, 4) + "\n";
});

replaceInFile(workRoot, "src/lib/branding.ts", (s) =>
  s
    .replace(/export const APP_NAME = ".*?";/, `export const APP_NAME = "${name}";`)
    .replace(/export const APP_BRAND_NAME = ".*?";/, `export const APP_BRAND_NAME = "${brandName}";`)
    .replace(/export const APP_BRAND_TAGLINE = ".*?";/, `export const APP_BRAND_TAGLINE = "${brandTagline}";`)
    .replace(/export const APP_TAGLINE = ".*?";/, `export const APP_TAGLINE = "${tagline}";`)
    .replace(
      /export const APP_DESCRIPTION = ".*?";/,
      `export const APP_DESCRIPTION = "${description}";`,
    )
    .replace(/\|\| "https:\/\/[^"]+"/, `|| "${domain}"`),
);

replaceInFile(workRoot, "index.html", (s) =>
  s
    .replace(/<title>.*?<\/title>/, `<title>${name}</title>`)
    .replace(/content="King Success Data Hub"/g, `content="${name}"`)
    .replace(/content="King Success"/g, `content="${brandName}"`)
    .replace(/content="https:\/\/kingsuccessdata\.com"/g, `content="${domain}"`)
    .replace(/content="https:\/\/kingsuccessdata\.com\/og-image\.jpg"/g, `content="${domain}/og-image.jpg"`)
    .replace(/content="Professional data reselling platform for merchants and partners"/g, `content="${description}"`),
);

replaceInFile(workRoot, "public/manifest.webmanifest", (s) => {
  try {
    const manifest = JSON.parse(s);
    manifest.name = name;
    manifest.short_name = brandName.length > 12 ? brandName.split(" ")[0] : brandName;
    manifest.description = description;
    return JSON.stringify(manifest, null, 2) + "\n";
  } catch {
    return s;
  }
});

replaceInFile(workRoot, "supabase/config.toml", (s) =>
  s.replace(/project_id = ".*?"/, `project_id = "${supabaseRef}"`),
);

replaceInFile(workRoot, "client-setup/hostinger-env.example", (s) =>
  s
    .replace(/https:\/\/your-project-ref\.supabase\.co/g, `https://${supabaseRef}.supabase.co`)
    .replace(/VITE_SITE_URL=https:\/\/[^\n]+/, `VITE_SITE_URL=${domain}`)
    .replace(/VITE_STOREFRONT_URL=https:\/\/[^\n]+/, `VITE_STOREFRONT_URL=${storefrontDomain}`),
);

const envContent = `# Generated by scripts/onboard-client.mjs — ${name}
VITE_SUPABASE_URL=https://${supabaseRef}.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=${anonKey}
VITE_SITE_URL=${domain}
VITE_STOREFRONT_URL=${storefrontDomain}

# Supabase Edge Functions — see client-setup/MOOLRE.md
# Copy client-setup/moolre-secrets.env.example → moolre-secrets.env, then: npm run secrets:moolre
`;

writeFileSync(join(workRoot, ".env"), envContent, "utf8");
console.log("  updated: .env");

const clientSetupDir = join(workRoot, "client-setup");
mkdirSync(clientSetupDir, { recursive: true });

const cronSql = buildCronSql(supabaseRef, anonKey, cronSecret);
writeFileSync(join(clientSetupDir, "cron-jobs.sql"), cronSql, "utf8");
console.log("  created: client-setup/cron-jobs.sql");

const checklist = `# ${name} — deployment checklist

| Item | Value |
|------|--------|
| Platform | **${name}** |
| Main domain | ${domain} |
| Storefront domain | ${storefrontDomain} |
| Supabase ref | \`${supabaseRef}\` |

## Done by onboard script
- [x] Project copied and branded
- [x] \`.env\` generated
- [x] \`supabase/config.toml\` project_id set
- [x] \`client-setup/cron-jobs.sql\` generated

## You still need to do
- [ ] Create a **new** Supabase project (do not reuse King Success / other clients)
- [ ] Update \`.env\` with real anon key if you used a placeholder
- [ ] \`npx supabase link --project-ref ${supabaseRef}\`
- [ ] \`npx supabase db push\`
- [ ] \`npx supabase functions deploy\`
- [ ] Set Edge Function secrets (Moolre, Paystack, CRON_SECRET, SITE_URL, STOREFRONT_URL)
- [ ] Run \`client-setup/cron-jobs.sql\` in Supabase SQL Editor (after Vault secrets)
- [ ] Replace \`public/favicon.png\`, \`public/og-image.jpg\`, \`src/assets/logo.png\` with client assets
- [ ] \`npm install && npm run build\` — deploy via Hostinger (see **client-setup/HOSTINGER.md**)
- [ ] Park **storefront domain** on the same deployment as main domain
- [ ] Supabase Auth: Site URL + redirect URLs for both domains
- [ ] Create first super admin in Supabase Auth + promote role in SQL
- [ ] Register payment webhooks → \`https://${supabaseRef}.supabase.co/functions/v1/...\`
- [ ] Configure plans, API providers, and platform settings in Super Admin UI

## GitHub (optional)
\`\`\`bash
cd "${workRoot.replace(/\\/g, "/")}"
git remote add origin https://github.com/YOUR_ORG/${packageName}.git
git add -A && git commit -m "Initial ${name} deployment"
git push -u origin main
\`\`\`
`;

writeFileSync(join(clientSetupDir, "CHECKLIST.md"), checklist, "utf8");
console.log("  created: client-setup/CHECKLIST.md");

if (args["init-git"]) {
  try {
    execSync("git init -b main", { cwd: workRoot, stdio: "inherit" });
    console.log("  initialized: git repository (main branch)");
  } catch (err) {
    console.warn("  git init failed:", err.message);
  }
}

console.log(`
Done — ${name}

Folder: ${workRoot}
Main site: ${domain}
Storefront: ${storefrontDomain}
Supabase: https://${supabaseRef}.supabase.co

Next:
  cd "${workRoot}"
  npm install
  npx supabase link --project-ref ${supabaseRef}
  npx supabase db push
  npx supabase functions deploy

See client-setup/CHECKLIST.md
`);
