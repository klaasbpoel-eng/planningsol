-- =============================================================================
-- OMGEVINGSVERGUNNING VOORRAAD TABELLEN & RLS POLICIES
-- Zorgt dat Voorraad_Gemeente, Voorraad_Gemeente_Cilinders en
-- Voorraad_Gemeente_Cilinders_Medisch alle kolommen en leesrechten hebben.
-- =============================================================================

SELECT public.ensure_sync_table(
  'Voorraad_Gemeente',
  '[
    {"name": "SyncID", "type": "string"},
    {"name": "Locatie", "type": "string"},
    {"name": "Handelsnaam", "type": "string"},
    {"name": "UN_Nummer", "type": "string"},
    {"name": "ADR_Klasse", "type": "string"},
    {"name": "Aantal", "type": "number"},
    {"name": "Liters", "type": "number"},
    {"name": "Totaal_Kg", "type": "number"},
    {"name": "Vergunde_Max_Kg", "type": "number"}
  ]'::jsonb,
  'SyncID'
);

SELECT public.ensure_sync_table(
  'Voorraad_Gemeente_Cilinders',
  '[
    {"name": "SyncID", "type": "string"},
    {"name": "Locatie", "type": "string"},
    {"name": "Handelsnaam", "type": "string"},
    {"name": "CdContentType", "type": "string"},
    {"name": "Capacity", "type": "number"},
    {"name": "Aantal", "type": "number"},
    {"name": "Liters", "type": "number"},
    {"name": "Kg", "type": "number"}
  ]'::jsonb,
  'SyncID'
);

SELECT public.ensure_sync_table(
  'Voorraad_Gemeente_Cilinders_Medisch',
  '[
    {"name": "SyncID", "type": "string"},
    {"name": "Locatie", "type": "string"},
    {"name": "Handelsnaam", "type": "string"},
    {"name": "CdContentType", "type": "string"},
    {"name": "Capacity", "type": "number"},
    {"name": "Aantal", "type": "number"},
    {"name": "Liters", "type": "number"},
    {"name": "Kg", "type": "number"},
    {"name": "CdUseDestination", "type": "string"}
  ]'::jsonb,
  'SyncID'
);
