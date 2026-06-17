-- Create admin referral codes table
CREATE TABLE public.admin_referral_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  code text NOT NULL UNIQUE,
  is_active boolean DEFAULT true,
  uses_count integer DEFAULT 0,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.admin_referral_codes ENABLE ROW LEVEL SECURITY;

-- Policy: Admins can manage their own codes
DROP POLICY IF EXISTS "Admins can manage their own referral codes" ON public.admin_referral_codes;

CREATE POLICY "Admins can manage their own referral codes"
ON public.admin_referral_codes
FOR ALL
USING (admin_id = auth.uid());

-- Policy: Anyone can read active codes (for signup validation)
DROP POLICY IF EXISTS "Anyone can view active referral codes" ON public.admin_referral_codes;

CREATE POLICY "Anyone can view active referral codes"
ON public.admin_referral_codes
FOR SELECT
USING (is_active = true);

-- Create index for code lookups
CREATE INDEX idx_referral_codes_code ON public.admin_referral_codes(code);
CREATE INDEX idx_referral_codes_admin ON public.admin_referral_codes(admin_id);

-- Add trigger for updated_at
CREATE TRIGGER update_admin_referral_codes_updated_at
BEFORE UPDATE ON public.admin_referral_codes
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Generate default referral code for existing admins
INSERT INTO public.admin_referral_codes (admin_id, code)
SELECT id, UPPER(SUBSTRING(MD5(id::text || NOW()::text) FROM 1 FOR 8))
FROM public.profiles
WHERE role = 'admin'
ON CONFLICT DO NOTHING;