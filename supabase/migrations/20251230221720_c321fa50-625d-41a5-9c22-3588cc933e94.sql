-- Add whatsapp_number column for admin support
ALTER TABLE public.profiles ADD COLUMN whatsapp_number text;

-- Add comment for clarity
COMMENT ON COLUMN public.profiles.whatsapp_number IS 'WhatsApp number for admin support';