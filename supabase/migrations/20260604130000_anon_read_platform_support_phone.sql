-- Allow anonymous storefront visitors to read platform support phone (order Report → WhatsApp)
DROP POLICY IF EXISTS "Anon can read public storefront platform settings" ON public.platform_settings;

CREATE POLICY "Anon can read public storefront platform settings"
ON public.platform_settings
FOR SELECT
TO anon
USING (
  key IN (
    'storefront_payment_gateway',
    'paystack_fee_percentage',
    'default_platform_name',
    'default_support_phone'
  )
);
