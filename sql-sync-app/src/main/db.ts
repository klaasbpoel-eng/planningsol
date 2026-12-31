import tls from 'tls'
import sql from 'mssql'
import { Client } from 'pg'
import { createClient } from '@supabase/supabase-js'
import { assertReadOnlySelectQuery } from './sql-guard'
export { assertReadOnlySelectQuery }

// Official Supabase Root 2021 CA (valid through 2031) used by Supabase Supavisor PG poolers
const SUPABASE_ROOT_2021_CA_PEM = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`

function getStrictPgSslOptions(): tls.ConnectionOptions {
    const extraCa = process.env.SQL_SYNC_PG_CA_CERT ? [process.env.SQL_SYNC_PG_CA_CERT] : []
    return {
        rejectUnauthorized: true,
        ca: [...tls.rootCertificates, SUPABASE_ROOT_2021_CA_PEM, ...extraCa]
    }
}

function stripSslModeParam(connStr: string): string {
    if (!connStr) return connStr
    return connStr
        .replace(/([?&])sslmode=[^&]*(&?)/gi, (_m, p1, p2) => (p1 === '?' && p2 === '&' ? '?' : p2 ? p1 : ''))
        .replace(/[?&]$/, '')
}

// Global connection pool + config fingerprint so concurrent sync jobs never close an active pool
let pool: sql.ConnectionPool | null = null
let activePoolSignature: string | null = null
let connectingPromise: Promise<boolean> | null = null

function buildConfigSignature(config: sql.config): string {
    return JSON.stringify({
        server: config.server || '',
        port: config.port || 1433,
        database: config.database || '',
        user: config.user || '',
        instanceName: (config.options as any)?.instanceName || '',
        encrypt: !!(config.options as any)?.encrypt
    })
}

export function isDatabaseConnected(): boolean {
    return !!(pool && pool.connected)
}

export async function connectToDatabase(config: sql.config, forceReconnect = false): Promise<boolean> {
    const signature = buildConfigSignature(config)

    // Reuse healthy pool when signature matches and forceReconnect is false
    if (!forceReconnect && pool && pool.connected && activePoolSignature === signature) {
        return true
    }

    // Deduplicate concurrent connection attempts to prevent closing a pool mid-query
    if (!forceReconnect && connectingPromise && activePoolSignature === signature) {
        return connectingPromise
    }

    const doConnect = async (): Promise<boolean> => {
        try {
            config.requestTimeout = 300000 // 5 minutes
            config.connectionTimeout = 30000 // 30 seconds
            if (!config.options) {
                config.options = {} as any
            }
            config.options.requestTimeout = 300000

            console.log(`Connecting to MS SQL - Server: ${config.server}, Database: ${config.database}`)
            if (pool) {
                try {
                    await pool.close()
                } catch {
                    // ignore close errors on stale pool
                }
                pool = null
            }
            pool = await sql.connect(config)
            activePoolSignature = signature
            console.log(`Successfully connected to database: ${config.database}`)
            return true
        } catch (error) {
            activePoolSignature = null
            console.error('Failed to connect to MS SQL:', error)
            throw error
        } finally {
            connectingPromise = null
        }
    }

    activePoolSignature = signature
    connectingPromise = doConnect()
    return connectingPromise
}

function mapMsSqlMetaType(colMeta: any): string {
    const typeFn = colMeta?.type
    const typeName = (typeFn?.name || typeFn?.declaration || '').toLowerCase()
    if (
        typeName.includes('int') ||
        typeName.includes('decimal') ||
        typeName.includes('numeric') ||
        typeName.includes('float') ||
        typeName.includes('real') ||
        typeName.includes('money')
    ) {
        return 'float'
    }
    if (typeName.includes('bit')) {
        return 'boolean'
    }
    if (typeName.includes('date') || typeName.includes('time')) {
        return 'date'
    }
    if (typeName.includes('uniqueidentifier')) {
        return 'uuid'
    }
    return 'string'
}

export async function executeQueryWithMeta(query: string): Promise<{ rows: any[]; columns: { name: string; type: string }[] }> {
    assertReadOnlySelectQuery(query)
    if (!pool) {
        throw new Error('Not connected to database')
    }
    try {
        const result = await pool.request().query(query)
        const recordset: any = result.recordset || []
        const rawColumns = recordset.columns || {}
        const columns = Object.keys(rawColumns).map((colName) => ({
            name: colName,
            type: mapMsSqlMetaType(rawColumns[colName])
        }))
        return { rows: recordset, columns }
    } catch (error) {
        console.error('Query execution failed:', error)
        throw error
    }
}

export async function executeQuery(query: string): Promise<any> {
    const { rows } = await executeQueryWithMeta(query)
    return rows
}

/**
 * Converts European date strings (DD-MM-YYYY or DD-MM-YYYY HH:mm:ss, e.g. "13-01-2026")
 * into PostgreSQL-safe ISO format (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss) so PostgreSQL
 * never fails with `date/time field value out of range`.
 */
export function normalizeEuropeanDatesInRows(rows: any[]): any[] {
    if (!rows || rows.length === 0) return rows
    const euDateRegex = /^(\d{2})-(\d{2})-(\d{4})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?$/
    return rows.map((row) => {
        if (!row || typeof row !== 'object') return row
        let changed = false
        const next: any = {}
        for (const key of Object.keys(row)) {
            const val = row[key]
            if (typeof val === 'string') {
                const trimmed = val.trim()
                const m = trimmed.match(euDateRegex)
                if (m) {
                    const dd = Number(m[1])
                    const mm = Number(m[2])
                    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
                        next[key] = m[4] ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}` : `${m[3]}-${m[2]}-${m[1]}`
                        changed = true
                        continue
                    }
                }
            }
            next[key] = val
        }
        return changed ? next : row
    })
}

export function inferColumnsFromRowsAndMeta(
    rows: any[],
    metaColumns?: { name: string; type: string }[],
    columnMappings?: any[]
): { name: string; type: string }[] {
    const sampleData = (rows || []).slice(0, 100)
    const metaMap = new Map<string, string>()
    if (metaColumns) {
        for (const mc of metaColumns) {
            metaMap.set(mc.name, mc.type)
        }
    }

    const getInferredType = (key: string, sourceKey?: string): string => {
        let value: any = null
        for (const row of sampleData) {
            if (row && row[key] !== null && row[key] !== undefined) {
                value = row[key]
                break
            }
        }

        if (value === null) {
            if (sourceKey && metaMap.has(sourceKey)) return metaMap.get(sourceKey)!
            if (metaMap.has(key)) return metaMap.get(key)!
            return 'string'
        }

        if (value instanceof Date || Object.prototype.toString.call(value) === '[object Date]') {
            return 'date'
        }

        const type = typeof value
        if (type === 'string') {
            const strVal = String(value)
            const isIsoDate =
                /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/.test(strVal) ||
                /^\d{4}-\d{2}-\d{2}$/.test(strVal) ||
                (!isNaN(Date.parse(strVal)) && (strVal.includes('GMT') || strVal.includes('UTC')))
            if (isIsoDate) return 'date'
            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(strVal)
            if (isUuid) return 'uuid'
            return 'string'
        }
        if (type === 'number') return 'float'
        if (type === 'boolean') return 'boolean'
        if (type === 'object') return 'jsonb'
        return 'string'
    }

    const validMappings = (columnMappings || []).filter((m: any) => m && m.targetColumn && m.targetColumn.trim() !== '')

    if (rows && rows.length > 0) {
        const firstRowKeys = Object.keys(rows[0])
        return firstRowKeys.map((key) => {
            const mapping = validMappings.find((m: any) => m.targetColumn === key || m.sourceColumn === key)
            let finalType = getInferredType(key, mapping?.sourceColumn)
            if (mapping && mapping.targetType && mapping.targetType !== 'auto') {
                finalType = mapping.targetType
            }
            return { name: key, type: finalType }
        })
    }

    if (validMappings.length > 0) {
        return validMappings.map((m: any) => {
            const targetName = m.targetColumn.trim()
            let finalType = m.targetType && m.targetType !== 'auto' ? m.targetType : (metaMap.get(m.sourceColumn) || 'string')
            return { name: targetName, type: finalType }
        })
    }

    if (metaColumns && metaColumns.length > 0) {
        return metaColumns.map((mc) => ({ name: mc.name, type: mc.type }))
    }

    return []
}

export async function disconnectDatabase(): Promise<void> {
    if (pool) {
        await pool.close()
        pool = null
    }
}

export async function fetchDatabases(config: sql.config): Promise<string[]> {
    try {
        config.requestTimeout = 300000 // 5 minutes
        config.connectionTimeout = 30000 // 30 seconds
        if (!config.options) {
            config.options = {} as any
        }
        config.options.requestTimeout = 300000

        // Connect specifically to master using an isolated ConnectionPool so we don't disturb the global pool
        const tempConfig = { ...config, database: 'master' }
        const tempPool = new sql.ConnectionPool(tempConfig)
        await tempPool.connect()

        try {
            const result = await tempPool.request().query("SELECT name FROM sys.databases WHERE state_desc = 'ONLINE' ORDER BY name ASC")
            return result.recordset.map((row: any) => row.name)
        } finally {
            await tempPool.close()
        }
    } catch (error) {
        console.error('Failed to fetch databases from MS SQL:', error)
        throw error
    }
}

const ENSURE_SYNC_TABLE_RPC_SQL = `
CREATE OR REPLACE FUNCTION public.ensure_sync_table(
    p_table_name text,
    p_columns jsonb,
    p_primary_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
    col_item jsonb;
    col_name text;
    col_type text;
    pg_type text;
    has_id_col boolean := false;
    has_created_at_col boolean := false;
    col_defs text := '';
    pk_cols text[];
    pk_col text;
    quoted_pks text := '';
    constraint_name text;
BEGIN
    IF (SELECT auth.uid()) IS NOT NULL AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
    END IF;

    IF p_table_name IS NULL OR btrim(p_table_name) = '' THEN
        RAISE EXCEPTION 'Table name cannot be empty';
    END IF;

    FOR col_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_columns, '[]'::jsonb))
    LOOP
        col_name := btrim(col_item->>'name');
        IF lower(col_name) = 'id' THEN
            has_id_col := true;
        END IF;
        IF lower(col_name) = 'created_at' THEN
            has_created_at_col := true;
        END IF;
    END LOOP;

    IF NOT has_id_col THEN
        col_defs := 'id UUID DEFAULT gen_random_uuid() PRIMARY KEY';
    END IF;

    FOR col_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_columns, '[]'::jsonb))
    LOOP
        col_name := btrim(col_item->>'name');
        col_type := lower(COALESCE(col_item->>'type', 'string'));

        pg_type := CASE
            WHEN col_type IN ('integer', 'int') THEN 'INTEGER'
            WHEN col_type IN ('bigint', 'float', 'number', 'decimal', 'numeric') THEN 'NUMERIC'
            WHEN col_type IN ('boolean', 'bool', 'bit') THEN 'BOOLEAN'
            WHEN col_type IN ('date', 'datetime', 'timestamp') THEN 'TIMESTAMP WITH TIME ZONE'
            WHEN col_type IN ('object', 'json', 'jsonb') THEN 'JSONB'
            WHEN col_type = 'uuid' THEN 'UUID'
            ELSE 'TEXT'
        END;

        IF col_defs <> '' THEN
            col_defs := col_defs || ', ';
        END IF;
        col_defs := col_defs || format('%I %s', col_name, pg_type);
    END LOOP;

    IF NOT has_created_at_col THEN
        IF col_defs <> '' THEN
            col_defs := col_defs || ', ';
        END IF;
        col_defs := col_defs || 'created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE(''utc''::text, NOW())';
    END IF;

    EXECUTE format('CREATE TABLE IF NOT EXISTS public.%I (%s)', p_table_name, col_defs);

    -- Ensure all columns exist even if the table already existed
    FOR col_item IN SELECT * FROM jsonb_array_elements(COALESCE(p_columns, '[]'::jsonb))
    LOOP
        col_name := btrim(col_item->>'name');
        col_type := lower(COALESCE(col_item->>'type', 'string'));

        pg_type := CASE
            WHEN col_type IN ('integer', 'int') THEN 'INTEGER'
            WHEN col_type IN ('bigint', 'float', 'number', 'decimal', 'numeric') THEN 'NUMERIC'
            WHEN col_type IN ('boolean', 'bool', 'bit') THEN 'BOOLEAN'
            WHEN col_type IN ('date', 'datetime', 'timestamp') THEN 'TIMESTAMP WITH TIME ZONE'
            WHEN col_type IN ('object', 'json', 'jsonb') THEN 'JSONB'
            WHEN col_type = 'uuid' THEN 'UUID'
            ELSE 'TEXT'
        END;

        BEGIN
            EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS %I %s', p_table_name, col_name, pg_type);
        EXCEPTION WHEN others THEN
            NULL;
        END;
    END LOOP;

    -- Ensure unique constraint on primaryKey if specified
    IF p_primary_key IS NOT NULL AND btrim(p_primary_key) <> '' THEN
        pk_cols := string_to_array(p_primary_key, ',');
        FOREACH pk_col IN ARRAY pk_cols
        LOOP
            pk_col := btrim(pk_col);
            IF pk_col <> '' THEN
                IF quoted_pks <> '' THEN
                    quoted_pks := quoted_pks || ', ';
                END IF;
                quoted_pks := quoted_pks || format('%I', pk_col);
            END IF;
        END LOOP;

        IF quoted_pks <> '' THEN
            IF NOT EXISTS (
                SELECT 1
                FROM pg_constraint c
                WHERE c.conrelid = format('public.%I', p_table_name)::regclass
                  AND c.contype IN ('u', 'p')
                  AND pg_get_constraintdef(c.oid) = format('UNIQUE (%s)', quoted_pks)
            ) THEN
                constraint_name := left(p_table_name || '_' || replace(replace(btrim(p_primary_key), ',', '_'), ' ', '') || '_key', 63);
                BEGIN
                    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I UNIQUE (%s)', p_table_name, constraint_name, quoted_pks);
                EXCEPTION WHEN duplicate_table OR duplicate_object OR others THEN
                    NULL;
                END;
            END IF;
        END IF;
    END IF;

    -- Grants & RLS Policies (service_role writes; approved authenticated colleagues read; no anon access)
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon', p_table_name);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM authenticated', p_table_name);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO postgres, service_role', p_table_name);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', p_table_name);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', p_table_name);

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'anon_read_' || p_table_name, p_table_name);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'sync_write_' || p_table_name, p_table_name);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'authenticated_read_' || p_table_name, p_table_name);

    IF p_table_name = 'sql_sync_saved_queries' THEN
        EXECUTE 'DROP POLICY IF EXISTS "Admins can manage sql_sync_saved_queries" ON public.sql_sync_saved_queries';
        EXECUTE 'CREATE POLICY "Admins can manage sql_sync_saved_queries" ON public.sql_sync_saved_queries FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())';
    ELSE
        EXECUTE format(
            'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.is_user_approved())',
            'authenticated_read_' || p_table_name,
            p_table_name
        );
    END IF;

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'service_role_all_' || p_table_name, p_table_name);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)', 'service_role_all_' || p_table_name, p_table_name);

    NOTIFY pgrst, 'reload schema';

    RETURN jsonb_build_object('success', true, 'table', p_table_name);
END;
$func$;

REVOKE EXECUTE ON FUNCTION public.ensure_sync_table(text, jsonb, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_sync_table(text, jsonb, text) TO service_role, postgres;
`

async function waitForPostgrestSchemaCache(
    sbConfig: { url: string; key: string } | undefined,
    tableName: string,
    pgClient?: Client | null
): Promise<void> {
    if (!sbConfig?.url || !sbConfig?.key) {
        await new Promise((resolve) => setTimeout(resolve, 2000))
        return
    }

    const maxAttempts = 10
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
            const res = await fetch(`${sbConfig.url}/rest/v1/${encodeURIComponent(tableName)}?select=*&limit=1`, {
                headers: {
                    apikey: sbConfig.key,
                    Authorization: `Bearer ${sbConfig.key}`
                }
            })
            if (res.ok || res.status === 206) {
                return
            }
            // If 404 / PGRST205, schema cache hasn't reloaded yet
            if (pgClient) {
                try {
                    await pgClient.query(`NOTIFY pgrst, 'reload schema';`)
                } catch {
                    // ignore
                }
            }
        } catch {
            // ignore network hiccup during poll
        }
        await new Promise((resolve) => setTimeout(resolve, 800))
    }
}

export async function createSupabaseTable(
    connectionString: string,
    tableName: string,
    columns: { name: string; type: string }[],
    primaryKey?: string,
    sbConfig?: { url: string; key: string }
): Promise<{ success: boolean; error?: string }> {
    const cleanTable = (tableName || '').trim()
    if (!cleanTable) {
        return { success: false, error: 'Target table name is empty.' }
    }
    if (!columns || columns.length === 0) {
        return { success: false, error: `No columns found to create or verify table "${cleanTable}".` }
    }

    // Map JS/JSON types to Postgres types
    const mapType = (type: string) => {
        const t = (type || '').toLowerCase()
        if (t === 'integer' || t === 'int') return 'INTEGER'
        if (t === 'bigint' || t === 'float' || t === 'number' || t === 'decimal' || t === 'numeric') return 'NUMERIC'
        if (t === 'boolean' || t === 'bool' || t === 'bit') return 'BOOLEAN'
        if (t === 'date' || t === 'datetime' || t === 'timestamp') return 'TIMESTAMP WITH TIME ZONE'
        if (t === 'object' || t === 'json' || t === 'jsonb') return 'JSONB'
        if (t === 'uuid') return 'UUID'
        return 'TEXT'
    }

    // Deduplicate columns (case-insensitive check for id / created_at)
    const uniqueCols: { name: string; type: string }[] = []
    const seenNames = new Set<string>()
    for (const col of columns) {
        const trimmedName = (col.name || '').trim()
        if (!trimmedName) continue
        if (!seenNames.has(trimmedName.toLowerCase())) {
            seenNames.add(trimmedName.toLowerCase())
            uniqueCols.push({ name: trimmedName, type: col.type })
        }
    }

    let effectiveConnString = stripSslModeParam((connectionString || '').trim())
    if (effectiveConnString && sbConfig?.url) {
        const urlMatch = sbConfig.url.match(/https?:\/\/([a-z0-9-]+)\.supabase\.co/i)
        const connMatch = effectiveConnString.match(/postgres\.([a-z0-9-]+):/i)
        if (urlMatch && connMatch && urlMatch[1].toLowerCase() !== connMatch[1].toLowerCase()) {
            console.warn(
                `Connection string project ref (${connMatch[1]}) differs from Supabase URL project ref (${urlMatch[1]}). Updating ref in connection string.`
            )
            effectiveConnString = effectiveConnString.replace(
                `postgres.${connMatch[1]}:`,
                `postgres.${urlMatch[1]}:`
            )
        }
    }

    let pgError: string | null = null

    // 1. Try direct PostgreSQL connection if connectionString is available
    if (effectiveConnString) {
        let client: Client | null = null
        try {
            client = new Client({
                connectionString: effectiveConnString,
                ssl: getStrictPgSslOptions(),
                connectionTimeoutMillis: 15000
            })

            await client.connect()

            // Install/update the ensure_sync_table RPC function so future calls can also work via HTTPS REST RPC
            try {
                await client.query(ENSURE_SYNC_TABLE_RPC_SQL)
            } catch (rpcInstallErr) {
                console.warn('Could not install ensure_sync_table RPC helper:', rpcInstallErr)
            }

            const hasIdCol = uniqueCols.some((c) => c.name.toLowerCase() === 'id')
            const hasCreatedAtCol = uniqueCols.some((c) => c.name.toLowerCase() === 'created_at')

            const colDefsList: string[] = []
            if (!hasIdCol) {
                colDefsList.push('id UUID DEFAULT gen_random_uuid() PRIMARY KEY')
            }
            for (const col of uniqueCols) {
                const escapedCol = col.name.replace(/"/g, '""')
                colDefsList.push(`"${escapedCol}" ${mapType(col.type)}`)
            }
            if (!hasCreatedAtCol) {
                colDefsList.push(`created_at TIMESTAMP WITH TIME ZONE DEFAULT TIMEZONE('utc'::text, NOW())`)
            }

            let uniqueConstraint = ''
            if (primaryKey) {
                const pkCols = primaryKey
                    .split(',')
                    .map((p) => p.trim())
                    .filter((p) => p)
                const hasAllPkColumns = pkCols.every((pk) =>
                    uniqueCols.some((c) => c.name.toLowerCase() === pk.toLowerCase())
                )
                if (hasAllPkColumns && pkCols.length > 0) {
                    const quotedPks = pkCols
                        .map((pk) => {
                            const matched = uniqueCols.find((c) => c.name.toLowerCase() === pk.toLowerCase())
                            return `"${(matched ? matched.name : pk).replace(/"/g, '""')}"`
                        })
                        .join(', ')
                    uniqueConstraint = `, UNIQUE (${quotedPks})`
                }
            }

            const escapedTable = cleanTable.replace(/"/g, '""')
            const queryText = `
                CREATE TABLE IF NOT EXISTS public."${escapedTable}" (
                    ${colDefsList.join(',\n                    ')}${uniqueConstraint}
                );
            `

            console.log('EXECUTING TABLE CREATION / VERIFICATION:', queryText)
            await client.query(queryText)

            // Fetch existing column metadata once so we never run redundant ALTER TABLE rewrites
            // (ALTER COLUMN TYPE with USING rewrites the entire table & all indexes, draining Disk IO).
            const existingColsRes = await client.query<{ column_name: string; data_type: string }>(
                `SELECT column_name, data_type
                 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = $1`,
                [cleanTable]
            )
            const existingCols = new Map(
                existingColsRes.rows.map((r) => [r.column_name.toLowerCase(), r.data_type.toLowerCase()])
            )

            // Ensure all columns exist and Datum/date columns are timestamptz only when needed
            for (const col of uniqueCols) {
                const escapedCol = col.name.replace(/"/g, '""')
                const currentType = existingCols.get(col.name.toLowerCase())
                try {
                    if (!currentType) {
                        await client.query(
                            `ALTER TABLE public."${escapedTable}" ADD COLUMN IF NOT EXISTS "${escapedCol}" ${mapType(col.type)};`
                        )
                    } else if (
                        (col.name.toLowerCase() === 'datum' || col.type === 'date') &&
                        currentType !== 'timestamp with time zone'
                    ) {
                        try {
                            await client.query(
                                `ALTER TABLE public."${escapedTable}" ALTER COLUMN "${escapedCol}" TYPE TIMESTAMP WITH TIME ZONE USING "${escapedCol}"::text::timestamp with time zone;`
                            )
                        } catch {
                            // Ignore if conversion not needed
                        }
                    }
                } catch (alterErr) {
                    console.log(`Column ${col.name} likely exists or could not be added:`, alterErr)
                }
            }

            // Ensure unique constraint on primaryKey if table already existed (avoiding duplicate UNIQUE constraints)
            if (primaryKey) {
                const pkCols = primaryKey
                    .split(',')
                    .map((p) => p.trim())
                    .filter((p) => p)
                if (pkCols.length > 0) {
                    const constraintName = `${cleanTable}_${pkCols.join('_')}_key`
                        .replace(/"/g, '')
                        .slice(0, 63)
                    const quotedPks = pkCols
                        .map((pk) => {
                            const matched = uniqueCols.find((c) => c.name.toLowerCase() === pk.toLowerCase())
                            return `"${(matched ? matched.name : pk).replace(/"/g, '""')}"`
                        })
                        .join(', ')
                    try {
                        const existingUnique = await client.query(
                            `SELECT 1
                             FROM pg_constraint c
                             WHERE c.conrelid = $1::regclass
                               AND c.contype IN ('u', 'p')
                               AND pg_get_constraintdef(c.oid) = $2`,
                            [`public."${escapedTable}"`, `UNIQUE (${quotedPks})`]
                        )
                        if (existingUnique.rowCount === 0) {
                            await client.query(
                                `ALTER TABLE public."${escapedTable}" ADD CONSTRAINT "${constraintName}" UNIQUE (${quotedPks});`
                            )
                        }
                    } catch {
                        // Constraint already exists
                    }
                }
            }

            // Ensure Grants & RLS policies (service_role writes; approved colleagues read; no anon access)
            const readOrAdminPolicySql =
                cleanTable === 'sql_sync_saved_queries'
                    ? `
                DROP POLICY IF EXISTS "Admins can manage sql_sync_saved_queries" ON public.sql_sync_saved_queries;
                CREATE POLICY "Admins can manage sql_sync_saved_queries"
                    ON public.sql_sync_saved_queries
                    FOR ALL
                    TO authenticated
                    USING (public.is_admin())
                    WITH CHECK (public.is_admin());
                `
                    : `
                CREATE POLICY "authenticated_read_${escapedTable}"
                    ON public."${escapedTable}"
                    FOR SELECT
                    TO authenticated
                    USING (public.is_user_approved());
                `

            const rlsText = `
                REVOKE ALL ON TABLE public."${escapedTable}" FROM PUBLIC, anon;
                REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public."${escapedTable}" FROM authenticated;
                GRANT ALL ON TABLE public."${escapedTable}" TO postgres, service_role;
                GRANT SELECT ON TABLE public."${escapedTable}" TO authenticated;
                ALTER TABLE public."${escapedTable}" ENABLE ROW LEVEL SECURITY;

                DROP POLICY IF EXISTS "anon_read_${escapedTable}" ON public."${escapedTable}";
                DROP POLICY IF EXISTS "sync_write_${escapedTable}" ON public."${escapedTable}";
                DROP POLICY IF EXISTS "authenticated_read_${escapedTable}" ON public."${escapedTable}";
                ${readOrAdminPolicySql}

                DROP POLICY IF EXISTS "service_role_all_${escapedTable}" ON public."${escapedTable}";
                CREATE POLICY "service_role_all_${escapedTable}"
                    ON public."${escapedTable}"
                    FOR ALL
                    TO service_role
                    USING (true)
                    WITH CHECK (true);
            `
            await client.query(rlsText)
            await client.query(`NOTIFY pgrst, 'reload schema';`)

            await waitForPostgrestSchemaCache(sbConfig, cleanTable, client)
            await client.end()
            return { success: true }
        } catch (err: any) {
            pgError = err.message || String(err)
            console.warn('Direct PostgreSQL table creation failed, attempting Supabase RPC fallback:', pgError)
            if (client) {
                try {
                    await client.end()
                } catch {
                    // ignore
                }
            }
        }
    }

    // 2. Fallback: Use Supabase RPC ensure_sync_table over HTTPS (works without connectionString)
    if (sbConfig?.url && sbConfig?.key) {
        try {
            const supabase = createClient(sbConfig.url, sbConfig.key, {
                auth: { persistSession: false, autoRefreshToken: false }
            })
            const { error: rpcError } = await supabase.rpc('ensure_sync_table', {
                p_table_name: cleanTable,
                p_columns: uniqueCols,
                p_primary_key: primaryKey || null
            })

            if (!rpcError) {
                await waitForPostgrestSchemaCache(sbConfig, cleanTable, null)
                return { success: true }
            }

            return {
                success: false,
                error: pgError
                    ? `Postgres error: ${pgError} | RPC error: ${rpcError.message}`
                    : `RPC ensure_sync_table error: ${rpcError.message}`
            }
        } catch (rpcErr: any) {
            return {
                success: false,
                error: pgError
                    ? `Postgres error: ${pgError} | RPC exception: ${rpcErr.message}`
                    : `Failed to auto-create table via RPC: ${rpcErr.message}`
            }
        }
    }

    return {
        success: false,
        error: pgError || 'Database Connection String or Supabase credentials are missing. Cannot automatically create table.'
    }
}

/**
 * Fast direct-PostgreSQL hardSync deletion of rows whose single-column primary key is not in `validKeys`.
 * Uses a transaction-scoped TEMP TABLE Hash Anti-Join instead of `NOT (col = ANY($1))` (23s -> <0.3s)
 * and reuses an already-open PG client when supplied.
 */
export async function deleteStaleRowsDirectPg(
    connectionString: string,
    tableName: string,
    pkCol: string,
    validKeys: string[],
    sbConfig?: { url: string; key: string },
    existingClient?: Client | null
): Promise<{ handled: boolean; deletedCount?: number }> {
    const cleanTable = (tableName || '').trim()
    const cleanPk = (pkCol || '').trim()
    const effectiveConnString = existingClient ? '' : resolveEffectivePgConnString(connectionString, sbConfig)
    if ((!existingClient && !effectiveConnString) || !cleanTable || !cleanPk || validKeys.length === 0) {
        return { handled: false }
    }

    const escIdent = (ident: string) => `"${ident.replace(/"/g, '""')}"`
    const ownsClient = !existingClient
    let client: Client | null = existingClient || null
    let inTx = false
    try {
        if (!client) {
            client = new Client({
                connectionString: effectiveConnString,
                ssl: getStrictPgSslOptions(),
                connectionTimeoutMillis: 15000
            })
            await client.connect()
        }
        await client.query('BEGIN')
        inTx = true
        await client.query('CREATE TEMP TABLE _sync_valid_keys (k text PRIMARY KEY) ON COMMIT DROP')
        await client.query(
            'INSERT INTO _sync_valid_keys (k) SELECT DISTINCT x FROM unnest($1::text[]) AS x ON CONFLICT DO NOTHING',
            [validKeys]
        )
        const sqlText = `DELETE FROM public.${escIdent(cleanTable)} t WHERE t.${escIdent(cleanPk)} IS NULL OR NOT EXISTS (SELECT 1 FROM _sync_valid_keys v WHERE v.k = t.${escIdent(cleanPk)}::text)`
        const res = await client.query(sqlText)
        await client.query('COMMIT')
        inTx = false
        if (ownsClient) await client.end()
        return { handled: true, deletedCount: res.rowCount ?? 0 }
    } catch (err: any) {
        console.warn('Direct PG hardSync cleanup unavailable, falling back to REST pagination:', err?.message || err)
        if (client && inTx) {
            try { await client.query('ROLLBACK') } catch { /* ignore */ }
        }
        if (client && ownsClient) {
            try {
                await client.end()
            } catch {
                // ignore
            }
        }
        return { handled: false }
    }
}

/**
 * Surgical index-backed deletion of specific removed primary keys (used by delta hash sync).
 */
export async function deleteSpecificKeysDirectPg(
    client: Client | null,
    connectionString: string,
    tableName: string,
    pkCol: string,
    keysToDelete: string[],
    sbConfig?: { url: string; key: string }
): Promise<{ handled: boolean; deletedCount?: number }> {
    const cleanTable = (tableName || '').trim()
    const cleanPk = (pkCol || '').trim()
    if (!cleanTable || !cleanPk) return { handled: false }
    if (keysToDelete.length === 0) return { handled: true, deletedCount: 0 }

    const effectiveConnString = client ? '' : resolveEffectivePgConnString(connectionString, sbConfig)
    if (!client && !effectiveConnString) return { handled: false }

    const escIdent = (ident: string) => `"${ident.replace(/"/g, '""')}"`
    const ownsClient = !client
    let activeClient: Client | null = client
    try {
        if (!activeClient) {
            activeClient = new Client({
                connectionString: effectiveConnString,
                ssl: getStrictPgSslOptions(),
                connectionTimeoutMillis: 15000
            })
            await activeClient.connect()
        }
        let totalDeleted = 0
        const CHUNK = 2000
        for (let i = 0; i < keysToDelete.length; i += CHUNK) {
            const slice = keysToDelete.slice(i, i + CHUNK)
            const res = await activeClient.query(
                `DELETE FROM public.${escIdent(cleanTable)} WHERE ${escIdent(cleanPk)}::text = ANY($1::text[])`,
                [slice]
            )
            totalDeleted += res.rowCount ?? 0
        }
        if (ownsClient) await activeClient.end()
        return { handled: true, deletedCount: totalDeleted }
    } catch (err: any) {
        console.warn('Direct PG surgical delete failed, falling back to REST:', err?.message || err)
        if (activeClient && ownsClient) {
            try { await activeClient.end() } catch { /* ignore */ }
        }
        return { handled: false }
    }
}

/**
 * Resolves the effective PostgreSQL connection string (keeping the project ref aligned with sbConfig.url).
 */
function resolveEffectivePgConnString(connectionString: string, sbConfig?: { url: string; key: string }): string {
    let effectiveConnString = stripSslModeParam((connectionString || '').trim())
    if (!effectiveConnString) return ''
    if (sbConfig?.url) {
        const urlMatch = sbConfig.url.match(/https?:\/\/([a-z0-9-]+)\.supabase\.co/i)
        const connMatch = effectiveConnString.match(/postgres\.([a-z0-9-]+):/i)
        if (urlMatch && connMatch && urlMatch[1].toLowerCase() !== connMatch[1].toLowerCase()) {
            effectiveConnString = effectiveConnString.replace(
                `postgres.${connMatch[1]}:`,
                `postgres.${urlMatch[1]}:`
            )
        }
    }
    return effectiveConnString
}

/**
 * Opens a direct PostgreSQL client reusable across all batches of a single sync job.
 * Returns null if no connection string is configured or the connection cannot be established.
 */
export async function openDirectPgClient(
    connectionString: string,
    sbConfig?: { url: string; key: string }
): Promise<Client | null> {
    const effectiveConnString = resolveEffectivePgConnString(connectionString, sbConfig)
    if (!effectiveConnString) return null
    const client = new Client({
        connectionString: effectiveConnString,
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 15000
    })
    try {
        await client.connect()
        return client
    } catch (err: any) {
        console.warn('Direct PG client unavailable, falling back to PostgREST:', err?.message || err)
        try {
            await client.end()
        } catch {
            // ignore
        }
        return null
    }
}

/**
 * Diff-only upsert via direct PostgreSQL using `IS DISTINCT FROM` guards.
 * Unchanged rows cause ZERO heap writes, ZERO index updates, ZERO WAL, and ZERO autovacuum churn —
 * eliminating massive Disk IO waste when syncing full tables like Productie and Voorraad hourly.
 */
export async function upsertBatchDiffOnlyDirectPg(
    client: Client,
    tableName: string,
    rows: Record<string, any>[],
    pkCols: string[],
    ignoreDuplicates: boolean
): Promise<{ handled: boolean; affectedRows?: number; errorCode?: string; error?: string }> {
    const cleanTable = (tableName || '').trim()
    if (!cleanTable || rows.length === 0 || pkCols.length === 0) {
        return { handled: false }
    }

    const colSet = new Set<string>()
    for (const r of rows) {
        for (const k of Object.keys(r)) {
            if (k && k.trim()) colSet.add(k)
        }
    }
    const allCols = Array.from(colSet)
    if (allCols.length === 0) return { handled: false }

    const pkLowerSet = new Set(pkCols.map((p) => p.toLowerCase()))
    const allColsLower = new Set(allCols.map((c) => c.toLowerCase()))
    if (!pkCols.every((pk) => allColsLower.has(pk.toLowerCase()))) {
        return { handled: false }
    }

    const escIdent = (ident: string) => `"${ident.replace(/"/g, '""')}"`
    const tbl = `public.${escIdent(cleanTable)}`
    const colList = allCols.map(escIdent).join(', ')
    const conflictCols = pkCols.map(escIdent).join(', ')
    const updateCols = allCols.filter(
        (c) => !pkLowerSet.has(c.toLowerCase()) && c.toLowerCase() !== 'id' && c.toLowerCase() !== 'created_at'
    )

    const conflictClause =
        ignoreDuplicates || updateCols.length === 0
            ? `ON CONFLICT (${conflictCols}) DO NOTHING`
            : `ON CONFLICT (${conflictCols}) DO UPDATE SET ${updateCols
                  .map((c) => `${escIdent(c)} = EXCLUDED.${escIdent(c)}`)
                  .join(', ')} WHERE ${updateCols
                  .map((c) => `${tbl}.${escIdent(c)} IS DISTINCT FROM EXCLUDED.${escIdent(c)}`)
                  .join(' OR ')}`

    const sqlText = `INSERT INTO ${tbl} (${colList}) SELECT ${colList} FROM jsonb_populate_recordset(NULL::${tbl}, $1::jsonb) ${conflictClause}`

    try {
        const res = await client.query(sqlText, [JSON.stringify(rows)])
        return { handled: true, affectedRows: res.rowCount ?? 0 }
    } catch (err: any) {
        return {
            handled: false,
            errorCode: err?.code,
            error: err?.message || String(err)
        }
    }
}
