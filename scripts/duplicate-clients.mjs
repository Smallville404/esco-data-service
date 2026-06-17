#!/usr/bin/env node
/**
 * Duplicate this repo for MG Data Prime and Esco Data Service.
 * Run from repo root: node scripts/duplicate-clients.mjs
 *
 * Creates sibling folders under Documents with placeholder Supabase keys.
 * Replace REPLACE_WITH_SUPABASE_REF and anon key after creating Supabase projects.
 */

import { dirname, join, resolve } from "path";
import { fileURLToPath } from "url";
import { execSync } from "child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..");
const DOCUMENTS = resolve(ROOT, "..");

const PLACEHOLDER_ANON =
  "REPLACE_WITH_ANON_KEY_AFTER_CREATING_SUPABASE_PROJECT";

const CLIENTS = [
  {
    name: "MG Data Prime",
    brandName: "MG Data Prime",
    brandTagline: "Data Hub",
    domain: "https://mgdataprime.com",
    storefrontDomain: "https://mgdataprime.store",
    supabaseRef: "REPLACE_MG_DATAPRIME_SUPABASE_REF",
    targetDir: join(DOCUMENTS, "mg-data-prime"),
    packageName: "mg-data-prime",
  },
  {
    name: "Esco Data Service",
    brandName: "Esco Data",
    brandTagline: "Service",
    domain: "https://escodataservice.com",
    storefrontDomain: "https://escodata.store",
    supabaseRef: "REPLACE_ESCO_DATASERVICE_SUPABASE_REF",
    targetDir: join(DOCUMENTS, "esco-data-service"),
    packageName: "esco-data-service",
  },
];

for (const client of CLIENTS) {
  console.log(`\n${"=".repeat(60)}\nSetting up: ${client.name}\n${"=".repeat(60)}`);
  const cmd = [
    "node",
    join(ROOT, "scripts", "onboard-client.mjs"),
    "--name",
    JSON.stringify(client.name),
    "--brand-name",
    JSON.stringify(client.brandName),
    "--brand-tagline",
    JSON.stringify(client.brandTagline),
    "--domain",
    client.domain,
    "--storefront-domain",
    client.storefrontDomain,
    "--supabase-ref",
    client.supabaseRef,
    "--anon-key",
    PLACEHOLDER_ANON,
    "--target-dir",
    client.targetDir,
    "--package-name",
    client.packageName,
    "--init-git",
  ];

  execSync(cmd.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" "), {
    cwd: ROOT,
    stdio: "inherit",
    shell: true,
  });
}

console.log(`
\nAll client repos created under:
  ${join(DOCUMENTS, "mg-data-prime")}
  ${join(DOCUMENTS, "esco-data-service")}

Each has its own git repo. Create Supabase projects, update .env, then follow client-setup/CHECKLIST.md in each folder.
`);
