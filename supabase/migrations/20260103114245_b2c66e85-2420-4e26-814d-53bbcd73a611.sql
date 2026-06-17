-- Create OTP storage table with rate limiting support
CREATE TABLE IF NOT EXISTS public.otp_codes (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  phone_number text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamp with time zone NOT NULL,
  attempt_count integer NOT NULL DEFAULT 0,
  is_verified boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Create index for fast lookups
CREATE INDEX IF NOT EXISTS idx_otp_codes_phone_number ON public.otp_codes(phone_number);
CREATE INDEX IF NOT EXISTS idx_otp_codes_expires_at ON public.otp_codes(expires_at);

-- Enable RLS (no policies needed - only accessed via service role in edge function)
ALTER TABLE public.otp_codes ENABLE ROW LEVEL SECURITY;

-- Create cleanup function to remove expired OTPs
CREATE OR REPLACE FUNCTION public.cleanup_expired_otps()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.otp_codes WHERE expires_at < now();
END;
$$;

-- Create rate limiting check function
CREATE OR REPLACE FUNCTION public.check_otp_rate_limit(p_phone_number text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  recent_attempts integer;
  last_otp_time timestamp with time zone;
  failed_verifications integer;
BEGIN
  -- Count OTPs sent in last 15 minutes
  SELECT COUNT(*), MAX(created_at) INTO recent_attempts, last_otp_time
  FROM public.otp_codes 
  WHERE phone_number = p_phone_number 
    AND created_at > (now() - interval '15 minutes');
  
  -- Count failed verification attempts in last hour
  SELECT COALESCE(SUM(attempt_count), 0) INTO failed_verifications
  FROM public.otp_codes
  WHERE phone_number = p_phone_number
    AND created_at > (now() - interval '1 hour')
    AND is_verified = false;
  
  -- Check if locked out (more than 10 failed attempts in last hour)
  IF failed_verifications >= 10 THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'Too many failed attempts. Please try again in 1 hour.',
      'lockout_remaining_minutes', 60
    );
  END IF;
  
  -- Check rate limit (max 3 OTPs per 15 minutes)
  IF recent_attempts >= 3 THEN
    RETURN jsonb_build_object(
      'allowed', false,
      'reason', 'Too many OTP requests. Please wait before requesting another code.',
      'retry_after_seconds', EXTRACT(EPOCH FROM (last_otp_time + interval '15 minutes' - now()))::integer
    );
  END IF;
  
  RETURN jsonb_build_object('allowed', true);
END;
$$;