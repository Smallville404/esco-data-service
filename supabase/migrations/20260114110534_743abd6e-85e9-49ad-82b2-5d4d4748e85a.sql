-- Create provider_costs table to store costs per network/size
CREATE TABLE public.provider_costs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  network_id UUID NOT NULL REFERENCES public.networks(id) ON DELETE CASCADE,
  size_gb NUMERIC NOT NULL,
  provider_cost NUMERIC NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(network_id, size_gb)
);

-- Enable RLS
ALTER TABLE public.provider_costs ENABLE ROW LEVEL SECURITY;

-- Only super_admin can manage provider costs
DROP POLICY IF EXISTS "Super admins can manage provider costs" ON public.provider_costs;

CREATE POLICY "Super admins can manage provider costs"
ON public.provider_costs
FOR ALL
USING (public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

-- Create trigger for updated_at
CREATE TRIGGER update_provider_costs_updated_at
BEFORE UPDATE ON public.provider_costs
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Create index for faster lookups
CREATE INDEX idx_provider_costs_network ON public.provider_costs(network_id);
CREATE INDEX idx_provider_costs_lookup ON public.provider_costs(network_id, size_gb);

-- Add comment for documentation
COMMENT ON TABLE public.provider_costs IS 'Stores the costs from providers per network and data size for profit calculation';