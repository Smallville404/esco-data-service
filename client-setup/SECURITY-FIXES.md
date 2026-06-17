# Security hardening — applied phases

## Phase 1 — Database (migration `20260615180000_security_p1_hardening.sql`)

**Apply to Supabase:**
```bash
npx supabase db push
# or paste migration SQL in Dashboard → SQL Editor
```

| Fix | What changed |
|-----|----------------|
| Wallet self-credit | `credit_wallet` revoked from `authenticated`; only `service_role` + `super_admin_credit_wallet_refund` |
| Manual top-ups | `super_admin_complete_*` uses `auth.uid()`, not client `p_admin_id` |
| Commission forgery | `credit_wallet_commission` service-role only; atomic insert-before-balance update |
| AFA purchases | New `secure_afa_registration_purchase` RPC with server-side pricing |
| Order tracking | `get_storefront_order_by_phone` scoped by `p_store_username` |
| Storefront orders | Trigger blocks client changes to `payment_status`, `status`, `amount` |
| RLS | Dropped public payment-intent INSERT and admin transaction INSERT |
| MoMo verify | `verify_transaction_id` requires `auth.uid() = p_user_id` |

## Phase 2 — Edge functions

| Fix | File |
|-----|------|
| Commission race | `_shared/storefront-commission.ts` → `credit_wallet_commission` RPC |
| Legacy collect removed | `storefront-payment/index.ts` returns 410 |
| Store agent binding | `storeUsername` resolves agent server-side |
| Cron auth | `_shared/cron-auth.ts` — `CRON_SECRET` only (no service key) |
| Tier upgrade | Amount check + atomic payment claim |
| Paystack OTP | `moolre-payment` requires JWT + pending tx ownership |

**Redeploy after migration:**
```bash
npx supabase functions deploy
```

## Phase 3 — Frontend

- Refunds → `super_admin_credit_wallet_refund`
- Top-ups → `super_admin_complete_*` without `p_admin_id`
- Commission reconciliation → `super_admin_credit_wallet_commission`
- AFA registration → `secure_afa_registration_purchase`
- Storefront checkout sends `storeUsername`
- Order tracking passes `p_store_username`

## Verify after deploy

As a normal user (browser console), this must **fail**:
```javascript
await supabase.rpc('credit_wallet', { p_user_id: '<your-id>', p_amount: 1, p_reference: 'test' })
```

As super admin, manual top-up completion must only work when **you** are logged in.

## Remaining (Phase 4 — optional follow-up)

- `RequireRole` route wrapper on all admin pages
- Moolre webhook HMAC (if Moolre supports it) + stop logging secrets
- Rate limits on storefront `status` / checkout edge actions
- Paystack branch in `verify-pending-topups` cron
- Rotate `MOOLRE_WEBHOOK_SECRET` if ever logged/exposed
