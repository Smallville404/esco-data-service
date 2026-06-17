-- Insert default MoMo settings for manual topup
INSERT INTO platform_settings (key, value, description)
VALUES (
  'manual_topup_momo',
  '{"number": "0554303269", "name": "Seth Odame Amanor"}'::jsonb,
  'Mobile Money account details for manual wallet topups'
)
ON CONFLICT (key) DO NOTHING;