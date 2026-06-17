-- Update the generate_topup_reference function to return numeric-only reference
CREATE OR REPLACE FUNCTION generate_topup_reference()
RETURNS text
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  ref_code text;
  exists_check boolean;
BEGIN
  LOOP
    -- Generate a 10-digit numeric reference
    ref_code := LPAD(FLOOR(RANDOM() * 10000000000)::text, 10, '0');
    
    -- Check if it already exists
    SELECT EXISTS(
      SELECT 1 FROM pending_manual_topups WHERE reference_code = ref_code
    ) INTO exists_check;
    
    -- Exit loop if unique
    EXIT WHEN NOT exists_check;
  END LOOP;
  
  RETURN ref_code;
END;
$$;