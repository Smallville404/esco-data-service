# Moolre credentials — King Success Data Hub

Moolre keys are **not** stored in `.env` (frontend). They live in **Supabase Edge Function secrets** only.

Project: `jkaqzydcgfpuulmpztod`

---

## 1. Get credentials from Moolre

In your [Moolre dashboard](https://app.moolre.com) (or API settings), collect:

| Secret name | Used for |
|-------------|----------|
| `MOOLRE_API_USER` | API user ID |
| `MOOLRE_PUB_KEY` | Public key (payment prompts) |
| `MOOLRE_API_KEY` | Private API key (status, transfers) |
| `MOOLRE_ACCOUNT_NUMBER` | Your Moolre collection account number |
| `MOOLRE_WEBHOOK_SECRET` | Secret Moolre includes in webhook payloads |
| `MOOLRE_SMS_API_KEY` | SMS VAS API key (`X-API-VASKEY`) |
| `MOOLRE_SMS_SENDER_ID` | Approved sender ID (e.g. `KingSuccess`) |

Set `MOOLRE_X_SECRET` to the **same value** as `MOOLRE_WEBHOOK_SECRET` unless Moolre gives you a separate storefront secret.

---

## 2. Fill the secrets file locally

```bash
cp client-setup/moolre-secrets.env.example client-setup/moolre-secrets.env
```

Edit `client-setup/moolre-secrets.env` and paste your values (no quotes).

---

## 3. Push secrets to Supabase

```bash
npm run secrets:moolre
```

Or manually:

```bash
npx supabase secrets set --env-file client-setup/moolre-secrets.env
```

Also ensure these are set (included when you run the script above if added to the file):

```
SITE_URL=https://kingsuccessdata.com
STOREFRONT_URL=https://dataking.store
```

---

## 4. Register webhooks in Moolre

| Purpose | URL |
|---------|-----|
| Wallet / top-up payments | `https://jkaqzydcgfpuulmpztod.supabase.co/functions/v1/moolre-webhook` |
| Storefront MoMo payments | `https://jkaqzydcgfpuulmpztod.supabase.co/functions/v1/storefront-webhook` |

Use the same webhook secret you put in `MOOLRE_WEBHOOK_SECRET`.

---

## 5. Redeploy functions (after first secret setup)

```bash
npx supabase functions deploy moolre-webhook
npx supabase functions deploy moolre-payment
npx supabase functions deploy storefront-payment
npx supabase functions deploy storefront-webhook
npx supabase functions deploy send-sms
npx supabase functions deploy send-otp-moolre
npx supabase functions deploy verify-pending-topups
npx supabase functions deploy verify-pending-payouts
```

Or deploy all:

```bash
npx supabase functions deploy
```

---

## 6. Verify

1. **Super Admin → Moolre Cron Monitor** — pending top-ups should verify
2. **Wallet top-up** — test a small MoMo prompt
3. **Storefront** — test customer payment on `dataking.store`
4. **Forgot PIN / OTP** — SMS should send if `MOOLRE_SMS_*` is set

---

## Functions that use each secret

| Secret | Functions |
|--------|-----------|
| `MOOLRE_API_USER`, `MOOLRE_PUB_KEY`, `MOOLRE_API_KEY`, `MOOLRE_ACCOUNT_NUMBER` | `moolre-payment`, `storefront-payment`, `tier-upgrade-payment`, `verify-pending-topups`, `verify-pending-payouts`, `verify-storefront-payments` |
| `MOOLRE_WEBHOOK_SECRET` | `moolre-webhook` |
| `MOOLRE_X_SECRET` | `storefront-webhook` |
| `MOOLRE_SMS_API_KEY`, `MOOLRE_SMS_SENDER_ID` | `send-sms`, `send-otp-moolre`, `sms-webhook`, order/storefront notification functions |
