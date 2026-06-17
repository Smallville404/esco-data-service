-- Add unique constraint on phone_number in profiles table
-- First, we need to handle existing duplicates by keeping only the most recent profile for each phone number
-- This is done by setting phone_number to NULL for older duplicates

WITH duplicates AS (
  SELECT id, phone_number,
    ROW_NUMBER() OVER (PARTITION BY phone_number ORDER BY created_at DESC) as rn
  FROM profiles
  WHERE phone_number IS NOT NULL
)
UPDATE profiles
SET phone_number = NULL
WHERE id IN (
  SELECT id FROM duplicates WHERE rn > 1
);

-- Now add the unique constraint
ALTER TABLE public.profiles
ADD CONSTRAINT profiles_phone_number_unique UNIQUE (phone_number);