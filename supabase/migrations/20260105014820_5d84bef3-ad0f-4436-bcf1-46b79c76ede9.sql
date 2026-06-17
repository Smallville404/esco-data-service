-- Result Checker PIN Stock Table
CREATE TABLE public.result_checker_pins (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    exam_type TEXT NOT NULL CHECK (exam_type IN ('WASSCE', 'BECE')),
    pin TEXT NOT NULL,
    serial_number TEXT NOT NULL,
    price NUMERIC NOT NULL CHECK (price > 0),
    status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'sold')),
    sold_to UUID REFERENCES public.profiles(id),
    sold_at TIMESTAMP WITH TIME ZONE,
    notes TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    UNIQUE(admin_id, pin, serial_number)
);

-- Enable RLS
ALTER TABLE public.result_checker_pins ENABLE ROW LEVEL SECURITY;

-- Policies for result_checker_pins
-- Admins can manage their own PIN stock
DROP POLICY IF EXISTS "Admins can manage their own PIN stock" ON public.result_checker_pins;

CREATE POLICY "Admins can manage their own PIN stock"
ON public.result_checker_pins
FOR ALL
USING (admin_id = auth.uid())
WITH CHECK (admin_id = auth.uid());

-- Agents can view their purchased PINs
DROP POLICY IF EXISTS "Agents can view their purchased PINs" ON public.result_checker_pins;

CREATE POLICY "Agents can view their purchased PINs"
ON public.result_checker_pins
FOR SELECT
USING (sold_to = auth.uid());

-- Super admins can view all PINs
DROP POLICY IF EXISTS "Super admins can view all PINs" ON public.result_checker_pins;

CREATE POLICY "Super admins can view all PINs"
ON public.result_checker_pins
FOR SELECT
USING (has_role(auth.uid(), 'super_admin'::app_role));

-- Result Checker Sales/Transactions Table
CREATE TABLE public.result_checker_sales (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    pin_id UUID NOT NULL REFERENCES public.result_checker_pins(id),
    agent_id UUID NOT NULL REFERENCES public.profiles(id),
    admin_id UUID NOT NULL REFERENCES public.profiles(id),
    exam_type TEXT NOT NULL,
    amount NUMERIC NOT NULL,
    agent_wallet_transaction_id UUID,
    admin_wallet_transaction_id UUID,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.result_checker_sales ENABLE ROW LEVEL SECURITY;

-- Policies for result_checker_sales
DROP POLICY IF EXISTS "Admins can view their sales" ON public.result_checker_sales;

CREATE POLICY "Admins can view their sales"
ON public.result_checker_sales
FOR SELECT
USING (admin_id = auth.uid());

DROP POLICY IF EXISTS "Agents can view their purchases" ON public.result_checker_sales;

CREATE POLICY "Agents can view their purchases"
ON public.result_checker_sales
FOR SELECT
USING (agent_id = auth.uid());

DROP POLICY IF EXISTS "Super admins can view all sales" ON public.result_checker_sales;

CREATE POLICY "Super admins can view all sales"
ON public.result_checker_sales
FOR SELECT
USING (has_role(auth.uid(), 'super_admin'::app_role));

DROP POLICY IF EXISTS "Service can insert sales" ON public.result_checker_sales;

CREATE POLICY "Service can insert sales"
ON public.result_checker_sales
FOR INSERT
WITH CHECK (true);

-- Admin Result Checker Settings (for pricing and activation)
CREATE TABLE public.admin_result_checker_settings (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    admin_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
    wassce_price NUMERIC NOT NULL DEFAULT 0,
    bece_price NUMERIC NOT NULL DEFAULT 0,
    is_wassce_active BOOLEAN NOT NULL DEFAULT false,
    is_bece_active BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.admin_result_checker_settings ENABLE ROW LEVEL SECURITY;

-- Policies
DROP POLICY IF EXISTS "Admins can manage their settings" ON public.admin_result_checker_settings;

CREATE POLICY "Admins can manage their settings"
ON public.admin_result_checker_settings
FOR ALL
USING (admin_id = auth.uid())
WITH CHECK (admin_id = auth.uid());

DROP POLICY IF EXISTS "Agents can view their admin's settings" ON public.admin_result_checker_settings;

CREATE POLICY "Agents can view their admin's settings"
ON public.admin_result_checker_settings
FOR SELECT
USING (admin_id IN (SELECT parent_id FROM profiles WHERE id = auth.uid()));

DROP POLICY IF EXISTS "Super admins can view all settings" ON public.admin_result_checker_settings;

CREATE POLICY "Super admins can view all settings"
ON public.admin_result_checker_settings
FOR SELECT
USING (has_role(auth.uid(), 'super_admin'::app_role));

-- Enable realtime for result_checker_pins
ALTER PUBLICATION supabase_realtime ADD TABLE public.result_checker_pins;

-- Trigger for updated_at
CREATE TRIGGER update_result_checker_pins_updated_at
BEFORE UPDATE ON public.result_checker_pins
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_admin_result_checker_settings_updated_at
BEFORE UPDATE ON public.admin_result_checker_settings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();