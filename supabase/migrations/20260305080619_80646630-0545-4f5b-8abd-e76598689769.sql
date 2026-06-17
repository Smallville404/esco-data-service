ALTER TABLE public.storefront_payment_intents
  ADD CONSTRAINT storefront_payment_intents_agent_id_fkey
  FOREIGN KEY (agent_id) REFERENCES public.profiles(id) ON DELETE CASCADE;