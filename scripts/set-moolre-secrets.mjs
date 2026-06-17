#!/usr/bin/env node
/**
 * Push Moolre (and related) secrets from client-setup/moolre-secrets.env to Supabase.
 * Usage: npm run secrets:moolre
 */
import { existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const secretsPath = join(root, "client-setup", "moolre-secrets.env");

const REQUIRED = [
  "MOOLRE_API_USER",
  "MOOLRE_PUB_KEY",
  "MOOLRE_API_KEY",
  "MOOLRE_ACCOUNT_NUMBER",
  "MOOLRE_WEBHOOK_SECRET",
  "MOOLRE_SMS_API_KEY",
  "MOOLRE_SMS_SENDER_ID",
];

if (!existsSync(secretsPath)) {
  console.error(`Missing ${secretsPath}`);
  console.error("Copy client-setup/moolre-secrets.env.example → moolre-secrets.env and fill in values.");
  process.exit(1);
}

const raw = readFileSync(secretsPath, "utf8");
const vars = {};
for (const line of raw.split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const eq = trimmed.indexOf("=");
  if (eq === -1) continue;
  const key = trimmed.slice(0, eq).trim();
  const value = trimmed.slice(eq + 1).trim();
  if (value) vars[key] = value;
}

if (!vars.MOOLRE_X_SECRET && vars.MOOLRE_WEBHOOK_SECRET) {
  vars.MOOLRE_X_SECRET = vars.MOOLRE_WEBHOOK_SECRET;
  console.log("MOOLRE_X_SECRET not set — using MOOLRE_WEBHOOK_SECRET");
}

vars.SITE_URL = vars.SITE_URL || "https://kingsuccessdata.com";
vars.STOREFRONT_URL = vars.STOREFRONT_URL || "https://dataking.store";

const missing = REQUIRED.filter((k) => !vars[k]);
if (missing.length) {
  console.error("Fill these in moolre-secrets.env:");
  missing.forEach((k) => console.error(`  - ${k}`));
  process.exit(1);
}

console.log("Setting Supabase secrets:", Object.keys(vars).join(", "));

const result = spawnSync(
  "npx",
  ["supabase", "secrets", "set", "--env-file", secretsPath],
  { cwd: root, stdio: "inherit", shell: true },
);

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

// SITE_URL / STOREFRONT_URL may not be in the env file — set explicitly
spawnSync(
  "npx",
  [
    "supabase",
    "secrets",
    "set",
    `SITE_URL=${vars.SITE_URL}`,
    `STOREFRONT_URL=${vars.STOREFRONT_URL}`,
  ],
  { cwd: root, stdio: "inherit", shell: true },
);

console.log("\nDone. Redeploy edge functions: npx supabase functions deploy");
