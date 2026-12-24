-- Add DESC NULLS LAST indexes on Afname("Datum") and Productie("Datum")
-- so ORDER BY "Datum" DESC NULLS LAST LIMIT 1 queries (used by SOL SQL Sync)
-- perform an Index Scan instead of a full Seq Scan + Sort.

CREATE INDEX IF NOT EXISTS idx_afname_datum_desc_nullslast
  ON public."Afname" ("Datum" DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_productie_datum_desc_nullslast
  ON public."Productie" ("Datum" DESC NULLS LAST);
