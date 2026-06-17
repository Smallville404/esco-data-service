-- Add column to store encrypted API key (reversible, unlike hash)
ALTER TABLE public.external_api_providers
ADD COLUMN api_key_encrypted text;

-- Add a comment explaining the columns
COMMENT ON COLUMN public.external_api_providers.api_key_hash IS 'SHA-256 hash for display/verification (first 8 chars shown as prefix)';
COMMENT ON COLUMN public.external_api_providers.api_key_encrypted IS 'Base64 encoded API key for making requests to external providers';