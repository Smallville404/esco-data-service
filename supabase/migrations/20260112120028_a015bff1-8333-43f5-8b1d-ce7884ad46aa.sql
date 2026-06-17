-- Fix handle_new_user to set is_approved = NULL for agents (pending) vs false (which means suspended)
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, parent_id, is_approved, pricing_tier)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    COALESCE((NEW.raw_user_meta_data->>'role')::app_role, 'agent'),
    (NEW.raw_user_meta_data->>'parent_id')::uuid,
    -- Super admins: auto-approved (true)
    -- Admins: pending approval (null) - requires super admin approval
    -- Agents: pending approval (null) - may require admin approval based on setting
    CASE 
      WHEN (NEW.raw_user_meta_data->>'role')::app_role = 'super_admin' THEN true
      ELSE NULL  -- NULL means pending, false means suspended
    END,
    -- Set correct default pricing tier based on role
    CASE 
      WHEN COALESCE((NEW.raw_user_meta_data->>'role')::app_role, 'agent') = 'agent' THEN 'subscriber'
      ELSE 'customer'
    END
  );
  
  -- Insert into user_roles
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, COALESCE((NEW.raw_user_meta_data->>'role')::app_role, 'agent'));
  
  -- Create wallet for the user
  INSERT INTO public.wallets (user_id, balance)
  VALUES (NEW.id, 0);
  
  RETURN NEW;
END;
$$;