-- SPFast was configured with example placeholder values ({{0240834122}}) instead of
-- template variables ({{phone_number}}), so orders were sent with literal braces.
-- Auth should be body-only (api_key in JSON), not Bearer header.
UPDATE external_api_providers
SET
  auth_type = 'body',
  request_body_template = jsonb_build_object(
    'api_key', '{{api_key}}',
    'network', 'mtn',
    'phone', '{{phone_number}}',
    'reference', '{{order_id}}',
    'size_mb', '{{size_mb}}',
    'webhook_url', 'https://fabsdata.com/webhook'
  ),
  updated_at = now()
WHERE slug = 'spfast';
