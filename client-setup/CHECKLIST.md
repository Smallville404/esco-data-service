# Esco Data Service — deployment checklist

| Item | Value |
|------|--------|
| Platform | **Esco Data Service** |
| Main domain | https://escodataservice.com |
| Storefront domain | https://escodata.store |
| Supabase ref | `REPLACE_ESCO_DATASERVICE_SUPABASE_REF` |

## Done by onboard script
- [x] Project copied and branded
- [x] `.env` generated
- [x] `supabase/config.toml` project_id set
- [x] `client-setup/cron-jobs.sql` generated

## You still need to do
- [ ] Create a **new** Supabase project (do not reuse King Success / other clients)
- [ ] Update `.env` with real anon key if you used a placeholder
- [ ] `npx supabase link --project-ref REPLACE_ESCO_DATASERVICE_SUPABASE_REF`
- [ ] `npx supabase db push`
- [ ] `npx supabase functions deploy`
- [ ] Set Edge Function secrets (Moolre, Paystack, CRON_SECRET, SITE_URL, STOREFRONT_URL)
- [ ] Run `client-setup/cron-jobs.sql` in Supabase SQL Editor (after Vault secrets)
- [ ] Replace `public/favicon.png`, `public/og-image.jpg`, `src/assets/logo.png` with client assets
- [ ] `npm install && npm run build` — deploy via Hostinger (see **client-setup/HOSTINGER.md**)
- [ ] Park **storefront domain** on the same deployment as main domain
- [ ] Supabase Auth: Site URL + redirect URLs for both domains
- [ ] Create first super admin in Supabase Auth + promote role in SQL
- [ ] Register payment webhooks → `https://REPLACE_ESCO_DATASERVICE_SUPABASE_REF.supabase.co/functions/v1/...`
- [ ] Configure plans, API providers, and platform settings in Super Admin UI

## GitHub (optional)
```bash
cd "C:/Users/MSI/Documents/esco-data-service"
git remote add origin https://github.com/YOUR_ORG/esco-data-service.git
git add -A && git commit -m "Initial Esco deployment"
git push -u origin main
```
