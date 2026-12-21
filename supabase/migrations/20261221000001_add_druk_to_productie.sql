ALTER TABLE public."Productie"
ADD COLUMN IF NOT EXISTS "Druk" integer;

UPDATE public."Productie"
SET "Druk" = 300
WHERE "Druk" IS NULL
  AND (
    UPPER(COALESCE("Product", '')) LIKE '%300B%'
    OR UPPER(COALESCE("Product", '')) LIKE '%300 BAR%'
    OR UPPER(COALESCE("Product", '')) LIKE '%300 B%'
  );
