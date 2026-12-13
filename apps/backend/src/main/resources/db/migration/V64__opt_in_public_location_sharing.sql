ALTER TABLE participants ADD COLUMN IF NOT EXISTS public_location_sharing_decided_at TIMESTAMPTZ;

ALTER TABLE participants ALTER COLUMN public_location_sharing SET DEFAULT FALSE;

UPDATE participants
SET public_location_sharing = FALSE
WHERE public_location_sharing = TRUE
  AND public_location_sharing_decided_at IS NULL;
