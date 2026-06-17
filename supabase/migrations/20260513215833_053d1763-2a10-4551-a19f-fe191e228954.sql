-- Backfill missing profile for the seeded admin user
INSERT INTO public.profiles (id, email, full_name, role, is_approved)
SELECT u.id, u.email, COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)), 'admin', true
FROM auth.users u
WHERE u.id = '69cbb742-8868-41b3-8c4f-8af71011fb33'
  AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = u.id);

-- Ensure a wallet exists too (only if profile was backfilled)
INSERT INTO public.wallets (user_id, balance, commission_balance)
SELECT '69cbb742-8868-41b3-8c4f-8af71011fb33', 0, 0
WHERE EXISTS (SELECT 1 FROM public.profiles WHERE id = '69cbb742-8868-41b3-8c4f-8af71011fb33')
  AND NOT EXISTS (SELECT 1 FROM public.wallets WHERE user_id = '69cbb742-8868-41b3-8c4f-8af71011fb33');