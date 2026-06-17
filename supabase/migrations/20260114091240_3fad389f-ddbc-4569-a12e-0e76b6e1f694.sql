
-- Add 'body' to the auth_type check constraint for external_api_providers
ALTER TABLE external_api_providers DROP CONSTRAINT IF EXISTS external_api_providers_auth_type_check;
ALTER TABLE external_api_providers ADD CONSTRAINT external_api_providers_auth_type_check 
  CHECK (auth_type IN ('bearer', 'header', 'basic', 'custom', 'query', 'body'));
