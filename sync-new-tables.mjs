/**
 * sync-new-tables.mjs
 * Exporteert pgs_substances + bulk_storage_tanks uit het OUDE Lovable project
 * en importeert ze direct in het NIEUWE externe Supabase project.
 *
 * Gebruik: node sync-new-tables.mjs
 */

import { createClient } from '@supabase/supabase-js';

// ─── Oud (Lovable) ────────────────────────────────────────────────────────────
const OLD_URL = process.env.OLD_SUPABASE_URL || '';
const OLD_ANON = process.env.OLD_SUPABASE_ANON_KEY || '';
const EMAIL = process.env.OLD_ADMIN_EMAIL || '';
const PASSWORD = process.env.OLD_ADMIN_PASSWORD || '';

// ─── Nieuw (extern) ───────────────────────────────────────────────────────────
const NEW_URL = process.env.VITE_SUPABASE_URL || 'https://sbngjpnvxwwlchenyhhy.supabase.co';
const NEW_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
if (!OLD_URL || !OLD_ANON || !EMAIL || !PASSWORD || !NEW_KEY) {
  throw new Error('Stel OLD_SUPABASE_URL, OLD_SUPABASE_ANON_KEY, OLD_ADMIN_EMAIL, OLD_ADMIN_PASSWORD en SUPABASE_SERVICE_ROLE_KEY in via environment variables.');
}

// ─── Tabellen ─────────────────────────────────────────────────────────────────
const TABLES = ['pgs_substances', 'bulk_storage_tanks'];

async function fetchAll(client, table) {
  const rows = [];
  let offset = 0;
  while (true) {
    const { data, error } = await client.from(table).select('*').range(offset, offset + 999);
    if (error) throw new Error(`[${table}] ${error.message}`);
    if (!data || data.length === 0) break;
    rows.push(...data);
    if (data.length < 1000) break;
    offset += 1000;
  }
  return rows;
}

async function main() {
  // Inloggen op oud project
  const oldClient = createClient(OLD_URL, OLD_ANON, { auth: { persistSession: false } });
  const { error: authErr } = await oldClient.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
  if (authErr) { console.error('❌ Inloggen mislukt:', authErr.message); process.exit(1); }
  console.log('✓ Ingelogd op oud project\n');

  const newClient = createClient(NEW_URL, NEW_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

  for (const table of TABLES) {
    const rows = await fetchAll(oldClient, table);
    console.log(`  ← ${table}: ${rows.length} rijen opgehaald`);

    if (rows.length === 0) { console.log(`  ⏭  ${table}: geen data\n`); continue; }

    const { error } = await newClient.from(table).upsert(rows, { onConflict: 'id', ignoreDuplicates: false });
    if (error) {
      console.error(`  ❌ ${table}: ${error.code} – ${error.message}`);
    } else {
      console.log(`  ✓  ${table}: ${rows.length} rijen geïmporteerd\n`);
    }
  }

  console.log('✅ Klaar!');
}

main();
