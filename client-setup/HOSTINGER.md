# Hostinger deployment — King Success Data Hub

This app is a **Vite React SPA**. You can deploy it two ways on Hostinger:

| Method | Best for |
|--------|----------|
| **GitHub → Node.js Web App** (recommended) | Auto-deploy on every `git push` |
| **Manual `dist/` upload** | Quick one-off fixes, legacy shared hosting |

Backend (auth, DB, webhooks, cron) runs on **Supabase** — Hostinger only serves the frontend.

## Domains

| Domain | Role |
|--------|------|
| **kingsuccessdata.com** | Main app (dashboard, auth, admin) |
| **dataking.store** | Public agent storefronts |

Both domains should point to the **same** deployment.

---

## Option A — GitHub + Node.js Web App (recommended)

### 1. Push this repo to GitHub

Ensure `dist/` is **not** committed (it is in `.gitignore`). Hostinger builds it on deploy.

### 2. Create the app in hPanel

1. **Websites** → **Add Website** → **Node.js Web App**
2. Connect **GitHub** and select this repository + branch (e.g. `main`)
3. Use these build settings:

| Setting | Value |
|---------|--------|
| Framework | **Other** (or Vite if detected) |
| Node.js version | **20.x** |
| Install command | `npm ci` |
| Build command | `npm run build` |
| Output directory | `dist` |
| Entry / start file | `server.js` |
| Start command | `npm start` |

### 3. Environment variables

In **Deployments → Environment variables**, add (see `client-setup/hostinger-env.example`):

```env
VITE_SUPABASE_URL=https://jkaqzydcgfpuulmpztod.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-anon-key
VITE_SITE_URL=https://kingsuccessdata.com
VITE_STOREFRONT_URL=https://dataking.store
SUPABASE_URL=https://jkaqzydcgfpuulmpztod.supabase.co
```

`VITE_*` vars are baked in at **build** time. `SUPABASE_URL` is used at **runtime** by `server.js` for store link previews.

### 4. Deploy

Click **Deploy**. Each future push to the linked branch rebuilds and redeploys automatically.

### 5. Domains on Node hosting

1. Attach **kingsuccessdata.com** as the primary domain for this Node app.
2. Add **dataking.store** as an additional domain / alias to the same app (hPanel → Domains).
3. Enable **SSL** for both.

### 6. What `server.js` does

- Serves static files from `dist/`
- SPA fallback → `index.html` (React Router)
- Crawler redirects for WhatsApp/Facebook previews (same rules as `public/.htaccess`)

### 7. Troubleshooting

- **Build failed** → Deployments → open failed build → read **Build logs**
- **Blank page** → check env vars were set **before** deploy; redeploy after adding them
- **Old UI after push** → hard-refresh browser; confirm deploy succeeded in hPanel
- **package.json not found** → repo root must contain `package.json` (not a subfolder)

---

## Option B — Manual static upload (legacy)

### 1. Hostinger setup (hPanel)

1. Add **kingsuccessdata.com** as the primary domain (or connect it to your hosting plan).
2. **Park / alias `dataking.store`** to the same `public_html` folder:
   - hPanel → **Domains** → **Parked Domains** or **Addon Domains**
   - Point `dataking.store` to `public_html` (not a separate subfolder).
3. Enable **SSL** for both domains:
   - hPanel → **Security** → **SSL** → install free Let’s Encrypt for each domain.
4. Turn on **Force HTTPS** if available (or ensure HTTP redirects to HTTPS).

---

## 2. Environment (build-time)

Vite bakes env vars into the JS at build time. Before building locally, set `.env`:

```env
VITE_SUPABASE_URL=https://jkaqzydcgfpuulmpztod.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-anon-key
VITE_SITE_URL=https://kingsuccessdata.com
VITE_STOREFRONT_URL=https://dataking.store
```

Then build:

```bash
npm install
npm run build
```

Output is in **`dist/`** — upload **everything inside `dist/`**, not the folder itself.

---

## 3. Upload to Hostinger

### Option B — File Manager (simplest)

1. hPanel → **Files** → **File Manager** → `public_html`
2. Delete old site files if replacing an existing deploy (keep `.htaccess` if you customized it).
3. Upload all contents of `dist/`:
   - `index.html`
   - `assets/` folder
   - `.htaccess` (included from `public/` — required for SPA routing)
   - icons, favicon, `og-image.jpg`, etc.

### Option C — FTP

1. hPanel → **Files** → **FTP Accounts** — create or use main FTP user.
2. Connect with FileZilla (host: your domain or `ftp.yourdomain.com`).
3. Upload `dist/*` into `public_html`.

---

## 4. What `.htaccess` does

The built `.htaccess` (from `public/.htaccess`):

- Sends all non-file routes to `index.html` (React Router).
- Sends social crawlers (WhatsApp, Facebook, etc.) to Supabase `share-preview` for store link previews.

No extra Hostinger config is needed if `mod_rewrite` is enabled (default on Hostinger Apache).

---

## 5. Supabase (after upload)

### Auth redirect URLs

Supabase Dashboard → **Authentication** → **URL configuration**:

- **Site URL:** `https://kingsuccessdata.com`
- **Redirect URLs** (add all):
  - `https://kingsuccessdata.com/**`
  - `https://www.kingsuccessdata.com/**`
  - `https://dataking.store/**`
  - `https://www.dataking.store/**`

### Edge Function secrets

Dashboard → **Edge Functions** → **Secrets**:

```
SITE_URL=https://kingsuccessdata.com
STOREFRONT_URL=https://dataking.store
```

Redeploy `share-preview` after updating secrets:

```bash
npx supabase functions deploy share-preview
```

---

## 6. Verify

| Check | URL |
|-------|-----|
| Main app loads | https://kingsuccessdata.com/auth |
| Dashboard (after login) | https://kingsuccessdata.com/dashboard |
| Storefront (replace `yourstore`) | https://dataking.store/yourstore |
| Legacy store link still works | https://kingsuccessdata.com/s/yourstore |
| Direct refresh on `/dashboard` | Should not 404 (`.htaccess` working) |

---

## 7. Updating the site

Each release:

```bash
npm run build
```

Re-upload **all** of `dist/` to `public_html` (overwrite files). Browsers cache `assets/` with hashed names — replacing the whole folder avoids stale chunks.

---

## Notes

- **GitHub deploy** (Option A) replaces manual uploads for day-to-day releases.
- **Cron jobs** run in Supabase (`client-setup/cron-jobs.sql`), not on Hostinger.
- **Webhooks** (Moolre, Paystack) point to Supabase Edge Functions, not Hostinger.
- If a route returns **404** on static hosting, confirm `.htaccess` uploaded.
- On **Node** hosting, `server.js` handles SPA routing instead of `.htaccess`.
