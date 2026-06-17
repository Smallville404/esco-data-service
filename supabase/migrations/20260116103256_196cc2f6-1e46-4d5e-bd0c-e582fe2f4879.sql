-- Enable realtime for pending_manual_topups table
ALTER PUBLICATION supabase_realtime ADD TABLE public.pending_manual_topups;