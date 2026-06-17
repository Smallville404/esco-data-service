-- Add key_type column to admin_api_keys to distinguish admin vs agent keys
ALTER TABLE public.admin_api_keys 
ADD COLUMN IF NOT EXISTS key_type text NOT NULL DEFAULT 'admin' 
CHECK (key_type IN ('admin', 'agent'));

-- Add index for efficient lookups
CREATE INDEX IF NOT EXISTS idx_admin_api_keys_key_type ON public.admin_api_keys(key_type);

-- Update existing keys: if created_for_agent_id is set, it's an agent key
UPDATE public.admin_api_keys 
SET key_type = 'agent' 
WHERE created_for_agent_id IS NOT NULL;

-- Create function to create agent API key (for agents to generate their own keys)
CREATE OR REPLACE FUNCTION public.create_agent_api_key(
    _agent_id uuid,
    _name text DEFAULT 'Agent API Key'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    _api_key text;
    _key_prefix text;
    _key_hash text;
    _parent_id uuid;
    _existing_count integer;
BEGIN
    -- Get agent's parent admin
    SELECT parent_id INTO _parent_id 
    FROM public.profiles 
    WHERE id = _agent_id AND role = 'agent';
    
    IF _parent_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'Agent not found or has no parent admin');
    END IF;
    
    -- Check if agent already has an active key
    SELECT COUNT(*) INTO _existing_count
    FROM public.admin_api_keys
    WHERE created_for_agent_id = _agent_id 
      AND key_type = 'agent'
      AND is_active = true;
    
    IF _existing_count > 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Agent already has an active API key');
    END IF;
    
    -- Generate API key
    _api_key := 'agk_' || encode(extensions.gen_random_bytes(32), 'hex');
    _key_prefix := substring(_api_key from 1 for 12);
    _key_hash := encode(sha256(_api_key::bytea), 'hex');
    
    -- Insert the key
    INSERT INTO public.admin_api_keys (
        admin_id,
        created_for_agent_id,
        name,
        api_key_hash,
        api_key_prefix,
        is_active,
        key_type
    ) VALUES (
        _parent_id,
        _agent_id,
        _name,
        _key_hash,
        _key_prefix,
        true,
        'agent'
    );
    
    RETURN jsonb_build_object('success', true, 'api_key', _api_key);
END;
$$;

-- Create function to revoke agent API key
CREATE OR REPLACE FUNCTION public.revoke_agent_api_key(
    _key_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    _user_id uuid := auth.uid();
    _key_owner uuid;
    _key_agent uuid;
BEGIN
    -- Get key details
    SELECT admin_id, created_for_agent_id INTO _key_owner, _key_agent
    FROM public.admin_api_keys
    WHERE id = _key_id AND key_type = 'agent';
    
    IF _key_owner IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'API key not found');
    END IF;
    
    -- Check authorization: agent can revoke their own key, admin can revoke their agents' keys
    IF _key_agent != _user_id AND _key_owner != _user_id THEN
        RETURN jsonb_build_object('success', false, 'error', 'Not authorized to revoke this key');
    END IF;
    
    -- Deactivate the key
    UPDATE public.admin_api_keys
    SET is_active = false, updated_at = now()
    WHERE id = _key_id;
    
    RETURN jsonb_build_object('success', true);
END;
$$;