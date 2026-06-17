-- Enable realtime for profiles table to support agent approval/tier updates
ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;