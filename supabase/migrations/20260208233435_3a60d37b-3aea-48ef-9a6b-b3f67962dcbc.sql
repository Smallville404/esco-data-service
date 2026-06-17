-- Add Paystack fee percentage platform setting
INSERT INTO platform_settings (key, value, description)
VALUES (
  'paystack_fee_percentage',
  '1.95',
  'Percentage fee to add to customer payments when using Paystack gateway (e.g., 1.95 means 1.95%)'
)
ON CONFLICT (key) DO NOTHING;