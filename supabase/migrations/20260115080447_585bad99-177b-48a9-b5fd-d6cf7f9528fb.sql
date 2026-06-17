-- Fix the set_transaction_description trigger to cast transaction_type enum to text
CREATE OR REPLACE FUNCTION public.set_transaction_description()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Only set description if not already provided
  IF NEW.description IS NULL OR NEW.description = '' THEN
    NEW.description := generate_transaction_description(
      NEW.type::text,  -- Cast enum to text
      NEW.amount,
      NEW.phone_number,
      NEW.reference,
      NEW.refund_reason
    );
  END IF;
  
  RETURN NEW;
END;
$function$;