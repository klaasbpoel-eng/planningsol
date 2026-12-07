-- =============================================================================
-- OMGEVINGSVERGUNNING GEMEENTE EMMEN (BESLUIT 28 MAART 2014, ZAAKNR. 97809)
-- Locatie: James Cookstraat 3 te Emmen (sectie F 14047)
-- Actualiseert Vergunde_Max_Kg en ADR_Klasse in public."Voorraad_Gemeente":
--   * Acetyleen (BRZO deel 1, 1):        2.000 kg (BRZO-drempel   5.000 kg)
--   * Waterstof (BRZO deel 1, 24):         175 kg (BRZO-drempel   5.000 kg)
--   * Brandbare gassen overig (25 / 8):  4.275 kg (BRZO-drempel  10.000 kg)
--   * Zuurstof cilinders (deel 1, 27):   6.350 kg (= 37.350 - 31.000 kg bulk)
--   * Overig oxiderend / Lachgas (2, 3): 1.000 kg (= 38.350 - 37.350 kg O2)
--   * Inerte gassen (ADR 2.2):            NULL    (geen vergunningslimiet)
-- =============================================================================

UPDATE public."Voorraad_Gemeente"
SET "Vergunde_Max_Kg" = CASE
      WHEN "Handelsnaam" ILIKE '%Acetyleen%' OR "Handelsnaam" = 'AD' THEN 2000
      WHEN "Handelsnaam" ILIKE '%Waterstof%' OR "Handelsnaam" = 'H2' THEN 175
      WHEN "Handelsnaam" IN ('MXF', 'PP', 'PROP') OR "Handelsnaam" ILIKE '%Propaan%' OR "Handelsnaam" ILIKE '%Butaan%' THEN 4275
      WHEN "Handelsnaam" ILIKE '%Zuurstof%' OR "Handelsnaam" = 'O2' THEN 6350
      WHEN "Handelsnaam" ILIKE '%Lachgas%' OR "Handelsnaam" ILIKE '%N2O%' THEN 1000
      ELSE NULL
    END,
    "ADR_Klasse" = CASE
      WHEN "Handelsnaam" ILIKE '%Zuurstof%' OR "Handelsnaam" = 'O2' OR "Handelsnaam" ILIKE '%Lachgas%' OR "Handelsnaam" ILIKE '%N2O%' THEN '2.2 & 5.1 (Oxiderend)'
      WHEN "Handelsnaam" ILIKE '%Acetyleen%' OR "Handelsnaam" = 'AD' OR "Handelsnaam" ILIKE '%Waterstof%' OR "Handelsnaam" = 'H2' OR "Handelsnaam" IN ('MXF', 'PP', 'PROP') THEN '2.1 (Brandbaar)'
      ELSE '2.2 (Inert)'
    END;
