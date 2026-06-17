-- Add flexible configuration columns to external_api_providers for hybrid approach
ALTER TABLE public.external_api_providers 
ADD COLUMN IF NOT EXISTS auth_type TEXT DEFAULT 'bearer' CHECK (auth_type IN ('bearer', 'header', 'query', 'basic', 'custom')),
ADD COLUMN IF NOT EXISTS auth_header_name TEXT DEFAULT 'Authorization',
ADD COLUMN IF NOT EXISTS auth_value_prefix TEXT DEFAULT 'Bearer ',
ADD COLUMN IF NOT EXISTS request_method TEXT DEFAULT 'POST' CHECK (request_method IN ('GET', 'POST', 'PUT', 'PATCH')),
ADD COLUMN IF NOT EXISTS request_headers JSONB DEFAULT '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb,
ADD COLUMN IF NOT EXISTS request_body_template JSONB DEFAULT '{"phoneNumber": "{{phone_number}}", "capacity": "{{size_gb}}"}'::jsonb,
ADD COLUMN IF NOT EXISTS response_success_path TEXT DEFAULT 'success',
ADD COLUMN IF NOT EXISTS response_success_value TEXT DEFAULT 'true',
ADD COLUMN IF NOT EXISTS response_reference_path TEXT DEFAULT 'data.purchaseId',
ADD COLUMN IF NOT EXISTS response_message_path TEXT DEFAULT 'data.message',
ADD COLUMN IF NOT EXISTS response_error_path TEXT DEFAULT 'message',
ADD COLUMN IF NOT EXISTS status_check_method TEXT DEFAULT 'GET' CHECK (status_check_method IN ('GET', 'POST')),
ADD COLUMN IF NOT EXISTS status_check_auth_in_query BOOLEAN DEFAULT true,
ADD COLUMN IF NOT EXISTS status_check_body_template JSONB DEFAULT NULL,
ADD COLUMN IF NOT EXISTS status_response_status_path TEXT DEFAULT 'order.status',
ADD COLUMN IF NOT EXISTS status_response_completed_values TEXT[] DEFAULT ARRAY['delivered', 'completed'],
ADD COLUMN IF NOT EXISTS status_response_failed_values TEXT[] DEFAULT ARRAY['failed', 'cancelled'],
ADD COLUMN IF NOT EXISTS status_response_is_completed_path TEXT DEFAULT 'order.is_completed',
ADD COLUMN IF NOT EXISTS custom_handler TEXT DEFAULT NULL;

-- Add comments for documentation
COMMENT ON COLUMN public.external_api_providers.auth_type IS 'Authentication type: bearer (Authorization: Bearer token), header (custom header), query (API key in URL), basic (Basic auth), custom (use custom_handler)';
COMMENT ON COLUMN public.external_api_providers.request_body_template IS 'JSON template with placeholders: {{phone_number}}, {{size_gb}}, {{network}}, {{amount}}, {{order_id}}';
COMMENT ON COLUMN public.external_api_providers.response_success_path IS 'Dot-notation path to success indicator in response (e.g., success, data.status)';
COMMENT ON COLUMN public.external_api_providers.custom_handler IS 'Name of custom handler function for complex providers (e.g., databundles-hub, hubtel, expresspay)';