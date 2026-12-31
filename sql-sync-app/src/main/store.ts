import fs from 'fs'
import path from 'path'
import { app, safeStorage } from 'electron'
import Store from 'electron-store'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseTable } from './db'

const DPAPI_PREFIX = 'enc:dpapi:v1:'

function canUseSafeStorage(): boolean {
    try {
        return Boolean(safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable())
    } catch {
        return false
    }
}

function encryptSecret(value: unknown): string {
    if (typeof value !== 'string' || value.length === 0) return ''
    if (value.startsWith(DPAPI_PREFIX)) return value
    if (!canUseSafeStorage()) return value
    try {
        return DPAPI_PREFIX + safeStorage.encryptString(value).toString('base64')
    } catch {
        return value
    }
}

function decryptSecret(value: unknown): { plain: string; needsMigration: boolean } {
    if (typeof value !== 'string' || value.length === 0) {
        return { plain: '', needsMigration: false }
    }
    if (!value.startsWith(DPAPI_PREFIX)) {
        return { plain: value, needsMigration: true }
    }
    if (!canUseSafeStorage()) {
        return { plain: '', needsMigration: false }
    }
    try {
        const buf = Buffer.from(value.slice(DPAPI_PREFIX.length), 'base64')
        return { plain: safeStorage.decryptString(buf), needsMigration: false }
    } catch (err) {
        console.error('Failed to decrypt DPAPI credential from config store:', err)
        return { plain: '', needsMigration: false }
    }
}

function serializeSettingsForDisk(settings: any): any {
    if (!settings || typeof settings !== 'object') return settings
    const copy: any = { ...settings }
    if (copy.sqlConfig && typeof copy.sqlConfig === 'object') {
        copy.sqlConfig = {
            ...copy.sqlConfig,
            password: encryptSecret(copy.sqlConfig.password)
        }
    }
    if (copy.supabaseConfig && typeof copy.supabaseConfig === 'object') {
        copy.supabaseConfig = {
            ...copy.supabaseConfig,
            key: encryptSecret(copy.supabaseConfig.key),
            connectionString: encryptSecret(copy.supabaseConfig.connectionString)
        }
    }
    return copy
}

function persistSettingsToStore(settings: any): void {
    store.set('settings', serializeSettingsForDisk(settings))
}

function loadLocalEnv(): void {
    const candidates: string[] = [
        path.resolve(process.cwd(), '.env'),
        path.resolve(__dirname, '../../.env')
    ]
    try {
        if (app?.isReady?.() || typeof app?.getPath === 'function') {
            candidates.push(path.join(app.getPath('userData'), '.env'))
        }
    } catch {
        // userData path unavailable before app init in tests/CLI
    }

    for (const filePath of candidates) {
        try {
            if (!fs.existsSync(filePath)) continue
            const content = fs.readFileSync(filePath, 'utf8')
            for (const rawLine of content.split(/\r?\n/)) {
                const line = rawLine.trim()
                if (!line || line.startsWith('#')) continue
                const eqIdx = line.indexOf('=')
                if (eqIdx <= 0) continue
                const key = line.slice(0, eqIdx).trim()
                let val = line.slice(eqIdx + 1).trim()
                if (
                    (val.startsWith('"') && val.endsWith('"')) ||
                    (val.startsWith("'") && val.endsWith("'"))
                ) {
                    val = val.slice(1, -1)
                }
                if (process.env[key] === undefined) {
                    process.env[key] = val
                }
            }
            break
        } catch {
            // ignore unreadable candidate path
        }
    }
}

loadLocalEnv()

export const store = new Store()

export interface ColumnMapping {
    sourceColumn: string
    targetColumn: string
    transformation: string
    targetType?: string
}

export interface SavedQuery {
    id: string
    name: string
    query: string
    targetTable: string
    autoSyncInterval: number
    watermarkColumn?: string
    lastWatermarkValue?: any
    lastSyncTime?: string
    columnMappings?: ColumnMapping[]
    isPaused?: boolean
    syncStrategy?: 'upsert' | 'hardSync' | 'incremental' | 'append'
    primaryKey?: string
}

export const DEFAULT_SQL_CONFIG = {
    server: process.env.SQL_SYNC_MSSQL_SERVER || '',
    port: Number(process.env.SQL_SYNC_MSSQL_PORT || 1433),
    user: process.env.SQL_SYNC_MSSQL_USER || '',
    password: process.env.SQL_SYNC_MSSQL_PASSWORD || '',
    database: process.env.SQL_SYNC_MSSQL_DATABASE || '',
    options: {
        encrypt: process.env.SQL_SYNC_MSSQL_ENCRYPT === 'true',
        trustServerCertificate: process.env.SQL_SYNC_MSSQL_TRUST_CERT !== 'false',
        instanceName: process.env.SQL_SYNC_MSSQL_INSTANCE || ''
    }
}

export const DEFAULT_SUPABASE_CONFIG = {
    url: process.env.SQL_SYNC_SUPABASE_URL || 'https://sbngjpnvxwwlchenyhhy.supabase.co',
    key: process.env.SQL_SYNC_SUPABASE_SERVICE_ROLE_KEY || '',
    connectionString: process.env.SQL_SYNC_PG_CONNECTION_STRING || '',
    defaultTable: process.env.SQL_SYNC_DEFAULT_TABLE || 'Productie'
}

export const DEFAULT_SAVED_QUERIES: SavedQuery[] = [
    {
        id: '1773374302563',
        name: 'Voorraad',
        query: "WITH BasisData AS (\r\n    SELECT \r\n        ARC02_CENTERS.DS_CENTER_DESCRIPTION AS Locatie, \r\n        VI_WEB_TRACE_BALANCE_BY_SN_WH.ContentDescription AS Product, \r\n        VI_WEB_TRACE_BALANCE_BY_SN_WH.ContainerTypeDescr AS TypeVerpakking, \r\n        VI_WEB_TRACE_BALANCE_BY_SN_WH.Capacity AS Capaciteit, \r\n        COUNT(VI_WEB_TRACE_BALANCE_BY_SN_WH.Barcode) AS Aantal, \r\n        ARC10_MASTERCODES.CD_CONTENT_TYPE AS ContentType\r\n    FROM VI_WEB_TRACE_BALANCE_BY_SN_WH \r\n    INNER JOIN ARC02_CENTERS ON VI_WEB_TRACE_BALANCE_BY_SN_WH.LocationId = ARC02_CENTERS.ID_CENTER \r\n    INNER JOIN ARC10_MASTERCODES ON VI_WEB_TRACE_BALANCE_BY_SN_WH.MasterCodeId = ARC10_MASTERCODES.ID_MASTERCODE\r\n    WHERE VI_WEB_TRACE_BALANCE_BY_SN_WH.LocationType = N'W'\r\n      AND VI_WEB_TRACE_BALANCE_BY_SN_WH.ContentDescription IS NOT NULL\r\n      AND (ARC02_CENTERS.DS_CENTER_DESCRIPTION LIKE N'%Emmen%' OR ARC02_CENTERS.DS_CENTER_DESCRIPTION LIKE N'%Tilburg%')\r\n    GROUP BY \r\n        VI_WEB_TRACE_BALANCE_BY_SN_WH.ContentDescription, \r\n        VI_WEB_TRACE_BALANCE_BY_SN_WH.ContainerTypeDescr, \r\n        VI_WEB_TRACE_BALANCE_BY_SN_WH.Capacity, \r\n        ARC02_CENTERS.DS_CENTER_DESCRIPTION, \r\n        ARC10_MASTERCODES.CD_CONTENT_TYPE\r\n)\r\nSELECT \r\n    -- Genereer de unieke SyncID op basis van Locatie, Product, Verpakking, Capaciteit en Type\r\n    CONCAT(Locatie, '_', Product, '_', TypeVerpakking, '_', CAST(Capaciteit AS VARCHAR), '_', ContentType) AS SyncID,\r\n    \r\n    -- Hieronder de originele data\r\n    Locatie, \r\n    Product, \r\n    TypeVerpakking, \r\n    Capaciteit, \r\n    Aantal, \r\n    ContentType\r\nFROM BasisData;\r\n",
        targetTable: 'Voorraad',
        autoSyncInterval: 60,
        watermarkColumn: '',
        lastWatermarkValue: null,
        columnMappings: [
            { sourceColumn: 'SyncID', targetColumn: 'SyncID', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Locatie', targetColumn: 'Locatie', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Product', targetColumn: 'Product', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'TypeVerpakking', targetColumn: 'TypeVerpakking', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Capaciteit', targetColumn: 'Capaciteit', transformation: 'none', targetType: 'number' },
            { sourceColumn: 'Aantal', targetColumn: 'Aantal', transformation: 'none' },
            { sourceColumn: 'ContentType', targetColumn: 'ContentType', transformation: 'none', targetType: 'string' }
        ],
        syncStrategy: 'hardSync',
        primaryKey: 'SyncID'
    },
    {
        id: '1773378248345',
        name: 'Afname',
        query: "WITH BasisData AS (\r\n    -- Koppelt maximaal 1 adres per klant-entiteit via CROSS APPLY om dubbeltellingen bij meerdere adressen te voorkomen\r\n    SELECT DISTINCT \r\n        CAST(VI_WEB_TRACE_MOVEMENTS_BY_SN.DateDn AS DATE) AS Datum, \r\n        VI_WEB_TRACE_MOVEMENTS_BY_SN.CenterDescription AS Locatie, \r\n        VI_WEB_TRACE_MOVEMENTS_BY_SN.ContentDescription AS Product, \r\n        VI_WEB_TRACE_MOVEMENTS_BY_SN.ContainerTypeDescription AS TypeVerpakking, \r\n        VI_WEB_TRACE_MOVEMENTS_BY_SN.Capacity AS Capaciteit, \r\n        COUNT(DISTINCT VI_WEB_TRACE_MOVEMENTS_BY_SN.SnBarcode) AS Aantal, \r\n        ARC03_ENTITIES.DS_ENTITY_DESCRIPTION AS Klant, \r\n        Addr.TX_ADDRESS AS Adres, \r\n        Addr.TX_ZIP AS Postcode, \r\n        Addr.TX_CITY AS Stad, \r\n        Addr.TX_PROVINCE AS Provincie, \r\n        VI_WEB_TRACE_MOVEMENTS_BY_SN.UserName AS Gebruiker\r\n    FROM VI_WEB_TRACE_MOVEMENTS_BY_SN \r\n    INNER JOIN ARC03_ENTITIES ON VI_WEB_TRACE_MOVEMENTS_BY_SN.EntityId = ARC03_ENTITIES.ID_ENTITY \r\n    CROSS APPLY (\r\n        SELECT TOP 1\r\n            ARC04_ADDRESSES.TX_ADDRESS,\r\n            ARC04_ADDRESSES.TX_ZIP,\r\n            ARC04_ADDRESSES.TX_CITY,\r\n            ARC04_ADDRESSES.TX_PROVINCE\r\n        FROM ARC04_ADDRESSES\r\n        WHERE ARC04_ADDRESSES.ID_ADDRESS_OWNER = ARC03_ENTITIES.ID_ENTITY\r\n        ORDER BY ARC04_ADDRESSES.TX_ADDRESS ASC\r\n    ) AS Addr\r\n    WHERE VI_WEB_TRACE_MOVEMENTS_BY_SN.MovementType = N'DEL'\r\n      AND VI_WEB_TRACE_MOVEMENTS_BY_SN.SnBarcode NOT LIKE N'CL%'\r\n      AND VI_WEB_TRACE_MOVEMENTS_BY_SN.MovementDate >= '2024-01-01'\r\n      AND VI_WEB_TRACE_MOVEMENTS_BY_SN.ContentDescription IS NOT NULL\r\n      AND VI_WEB_TRACE_MOVEMENTS_BY_SN.DateDn IS NOT NULL\r\n      AND (VI_WEB_TRACE_MOVEMENTS_BY_SN.CenterDescription LIKE N'%Emmen%' OR VI_WEB_TRACE_MOVEMENTS_BY_SN.CenterDescription LIKE N'%Tilburg%')\r\n    GROUP BY \r\n        YEAR(VI_WEB_TRACE_MOVEMENTS_BY_SN.MovementDate), \r\n        VI_WEB_TRACE_MOVEMENTS_BY_SN.ContentDescription, \r\n        VI_WEB_TRACE_MOVEMENTS_BY_SN.Capacity, \r\n        VI_WEB_TRACE_MOVEMENTS_BY_SN.CenterDescription, \r\n        CAST(VI_WEB_TRACE_MOVEMENTS_BY_SN.DateDn AS DATE), \r\n        VI_WEB_TRACE_MOVEMENTS_BY_SN.ContainerTypeDescription, \r\n        ARC03_ENTITIES.DS_ENTITY_DESCRIPTION, \r\n        Addr.TX_ADDRESS, \r\n        Addr.TX_ZIP, \r\n        Addr.TX_CITY, \r\n        Addr.TX_PROVINCE, \r\n        VI_WEB_TRACE_MOVEMENTS_BY_SN.UserName\r\n)\r\nSELECT \r\n    -- We maken een unieke SyncID van de velden die samen uniek zijn voor 1 regel transport/levering\r\n    CONCAT(\r\n        CAST(Datum AS VARCHAR), '_', \r\n        Locatie, '_', \r\n        Product, '_', \r\n        TypeVerpakking, '_', \r\n        CAST(Capaciteit AS VARCHAR), '_', \r\n        Klant, '_', \r\n        Adres, '_', \r\n        Gebruiker\r\n    ) AS SyncID,\r\n    \r\n    -- En dan de standaard kolommen in een overzichtelijk formaat\r\n    Datum, \r\n    Locatie, \r\n    Product, \r\n    TypeVerpakking, \r\n    Capaciteit, \r\n    Aantal, \r\n    Klant, \r\n    Adres, \r\n    Postcode, \r\n    Stad, \r\n    Provincie, \r\n    Gebruiker\r\nFROM BasisData\r\nORDER BY Datum;\r\n",
        targetTable: 'Afname',
        autoSyncInterval: 0,
        watermarkColumn: '',
        lastWatermarkValue: null,
        columnMappings: [
            { sourceColumn: 'SyncID', targetColumn: 'SyncID', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Datum', targetColumn: 'Datum', transformation: 'none' },
            { sourceColumn: 'Locatie', targetColumn: 'Locatie', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Product', targetColumn: 'Product', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'TypeVerpakking', targetColumn: 'TypeVerpakking', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Capaciteit', targetColumn: 'Capaciteit', transformation: 'none', targetType: 'number' },
            { sourceColumn: 'Aantal', targetColumn: 'Aantal', transformation: 'none' },
            { sourceColumn: 'Klant', targetColumn: 'Klant', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Adres', targetColumn: 'Adres', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Postcode', targetColumn: 'Postcode', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Stad', targetColumn: 'Stad', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Provincie', targetColumn: 'Provincie', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Gebruiker', targetColumn: 'Gebruiker', transformation: 'none', targetType: 'string' }
        ],
        syncStrategy: 'append',
        primaryKey: 'SyncID'
    },
    {
        id: '1773462885000',
        name: 'Productie',
        query: "WITH BasisData AS (\r\n    SELECT STO03_BATCH_NUMBERS.DT_BATCH_RECORD AS BatchTijd, MIN(STO03_BATCH_NUMBERS.CD_BATCH) AS BatchCode, YEAR(STO03_BATCH_NUMBERS.DT_BATCH_RECORD) AS Jaar, CAST(STO03_BATCH_NUMBERS.DT_BATCH_RECORD AS date) AS Datum, LTRIM(RTRIM(ARC02_CENTERS.DS_CENTER_DESCRIPTION)) AS Locatie, LTRIM(RTRIM(ARC10_MASTERCODES.DS_MASTERCODE)) AS Product,\r\n                 STO05_BATCH_NUMBERS_DETAILS.CD_CAPACITY_CODE AS Capaciteit, STO05_BATCH_NUMBERS_DETAILS.NR_NUM AS Aantal,\r\n                 CASE WHEN ARC10_MASTERCODES.DS_MASTERCODE LIKE '%Sagox%' AND ARC02_CENTERS.DS_CENTER_DESCRIPTION = 'SOL Nederland-Depot Emmen' THEN 'Westfalen'\r\n                 WHEN ARC10_MASTERCODES.DS_MASTERCODE = 'Weldmix 15' AND ARC02_CENTERS.DS_CENTER_DESCRIPTION = 'SOL Nederland-Depot Emmen' THEN 'Gasco'\r\n                 WHEN ARC10_MASTERCODES.DS_MASTERCODE = 'Zuurstof' AND ARC02_CENTERS.DS_CENTER_DESCRIPTION = 'SOL Nederland-Depot Emmen' THEN 'Gasco'\r\n                 WHEN ARC10_MASTERCODES.DS_MASTERCODE = 'Stikstof 4.8' AND ARC02_CENTERS.DS_CENTER_DESCRIPTION = 'SOL Nederland-Depot Emmen' THEN 'Gasco'\r\n                 WHEN ARC10_MASTERCODES.DS_MASTERCODE = 'Argon 4.8' AND ARC02_CENTERS.DS_CENTER_DESCRIPTION = 'SOL Nederland-Depot Emmen' THEN 'Gasco'\r\n                 WHEN ARC10_MASTERCODES.DS_MASTERCODE = 'Weldmix 98C2' AND ARC02_CENTERS.DS_CENTER_DESCRIPTION = 'SOL Nederland-Depot Emmen' THEN 'Gasco'\r\n                 WHEN ARC10_MASTERCODES.DS_MASTERCODE = 'Kooldioxide Koeltechnisch' AND ARC02_CENTERS.DS_CENTER_DESCRIPTION = 'SOL Nederland-Depot Emmen' THEN 'BEIJER REF'\r\n                 WHEN ARC10_MASTERCODES.DS_MASTERCODE = 'Argon 5.0' AND ARC02_CENTERS.DS_CENTER_DESCRIPTION = 'SOL Nederland-Depot Emmen' THEN 'BEIJER REF'\r\n                 WHEN ARC10_MASTERCODES.DS_MASTERCODE = 'Weldmix 20' AND ARC02_CENTERS.DS_CENTER_DESCRIPTION = 'SOL Nederland-Depot Emmen' THEN 'BEIJER REF'\r\n                 WHEN ARC10_MASTERCODES.DS_MASTERCODE = 'Kooldioxide Industrieel' AND ARC02_CENTERS.DS_CENTER_DESCRIPTION = 'SOL Nederland-Depot Emmen' THEN 'Gasco'\r\n                 ELSE 'Overige Klanten' END AS Klant,\r\n                 CASE\r\n                   WHEN UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%VLOEIB%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%LIQUID%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%DROOGIJS%'\r\n                   THEN NULL\r\n                   WHEN UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%300B%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%300 BAR%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%300 B%'\r\n                   THEN 300 ELSE 200\r\n                 END AS Druk\r\n    FROM   STO03_BATCH_NUMBERS INNER JOIN\r\n                 STO05_BATCH_NUMBERS_DETAILS ON STO03_BATCH_NUMBERS.CD_BATCH = STO05_BATCH_NUMBERS_DETAILS.CD_BATCH INNER JOIN\r\n                 ARC02_CENTERS ON STO03_BATCH_NUMBERS.ID_CENTER = ARC02_CENTERS.ID_CENTER INNER JOIN\r\n                 ARC10_MASTERCODES ON STO03_BATCH_NUMBERS.ID_CONTENT = ARC10_MASTERCODES.ID_MASTERCODE\r\n    WHERE STO03_BATCH_NUMBERS.IS_CONFIRMED = 1\r\n      AND STO03_BATCH_NUMBERS.DT_BATCH_RECORD >= '2020-01-01'\r\n      AND STO05_BATCH_NUMBERS_DETAILS.CD_CAPACITY_CODE IS NOT NULL\r\n    GROUP BY YEAR(STO03_BATCH_NUMBERS.DT_BATCH_RECORD), CAST(STO03_BATCH_NUMBERS.DT_BATCH_RECORD AS date), ARC02_CENTERS.DS_CENTER_DESCRIPTION, ARC10_MASTERCODES.DS_MASTERCODE, STO05_BATCH_NUMBERS_DETAILS.CD_CAPACITY_CODE,\r\n                 STO05_BATCH_NUMBERS_DETAILS.NR_NUM, STO03_BATCH_NUMBERS.DT_BATCH_RECORD\r\n    UNION ALL\r\n    SELECT STO03_BATCH_NUMBERS.DT_BATCH_RECORD AS BatchTijd, MIN(STO03_BATCH_NUMBERS.CD_BATCH) AS BatchCode, YEAR(STO03_BATCH_NUMBERS.DT_BATCH_RECORD) AS Jaar, CAST(STO03_BATCH_NUMBERS.DT_BATCH_RECORD AS date) AS Datum, LTRIM(RTRIM(ARC02_CENTERS.DS_CENTER_DESCRIPTION)) AS Locatie, LTRIM(RTRIM(ARC10_MASTERCODES.DS_MASTERCODE)) AS Product,\r\n                 ARC20_SERIAL_NUMBERS.FL_CAPACITY_VALUE AS Capaciteit, SUM(CASE WHEN ARC20_SERIAL_NUMBERS.NR_PACK_CONTENT IS NOT NULL AND ARC20_SERIAL_NUMBERS.NR_PACK_CONTENT > 0 THEN ARC20_SERIAL_NUMBERS.NR_PACK_CONTENT ELSE 1 END) AS Aantal,\r\n                 LTRIM(RTRIM(CASE WHEN ARC20_SERIAL_NUMBERS.TX_OWNER IS NULL\r\n                 THEN ARC02_CENTERS_1.DS_CENTER_DESCRIPTION WHEN ARC20_SERIAL_NUMBERS.TX_OWNER = '*Cliente' THEN ARC02_CENTERS_1.DS_CENTER_DESCRIPTION ELSE ARC20_SERIAL_NUMBERS.TX_OWNER END)) AS Klant,\r\n                 CASE\r\n                   WHEN UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%VLOEIB%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%LIQUID%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%DROOGIJS%'\r\n                   THEN NULL\r\n                   WHEN UPPER(ISNULL(mc_pack.DS_MASTERCODE, '')) LIKE '%300B%'\r\n                     OR UPPER(ISNULL(mc_pack.DS_MASTERCODE, '')) LIKE '%300 BAR%'\r\n                     OR UPPER(ISNULL(mc_pack.DS_MASTERCODE, '')) LIKE '%300 B%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%300B%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%300 BAR%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%300 B%'\r\n                   THEN 300 ELSE 200\r\n                 END AS Druk\r\n    FROM   STO03_BATCH_NUMBERS INNER JOIN\r\n                 STO05_BATCH_NUMBERS_DETAILS ON STO03_BATCH_NUMBERS.CD_BATCH = STO05_BATCH_NUMBERS_DETAILS.CD_BATCH INNER JOIN\r\n                 ARC02_CENTERS ON STO03_BATCH_NUMBERS.ID_CENTER = ARC02_CENTERS.ID_CENTER INNER JOIN\r\n                 ARC10_MASTERCODES ON STO03_BATCH_NUMBERS.ID_CONTENT = ARC10_MASTERCODES.ID_MASTERCODE INNER JOIN\r\n                 ARC20_SERIAL_NUMBERS ON STO05_BATCH_NUMBERS_DETAILS.CD_SN_BARCODE = ARC20_SERIAL_NUMBERS.CD_SN_BARCODE INNER JOIN\r\n                 ARC02_CENTERS AS ARC02_CENTERS_1 ON ARC20_SERIAL_NUMBERS.ID_CE_LEGAL_ENTITY = ARC02_CENTERS_1.ID_CENTER LEFT OUTER JOIN\r\n                 ARC10_MASTERCODES AS mc_pack ON ARC20_SERIAL_NUMBERS.ID_MASTERCODE = mc_pack.ID_MASTERCODE\r\n    WHERE STO03_BATCH_NUMBERS.IS_CONFIRMED = 1\r\n      AND STO03_BATCH_NUMBERS.DT_BATCH_RECORD >= '2020-01-01'\r\n    GROUP BY YEAR(STO03_BATCH_NUMBERS.DT_BATCH_RECORD), CAST(STO03_BATCH_NUMBERS.DT_BATCH_RECORD AS date), ARC02_CENTERS.DS_CENTER_DESCRIPTION, ARC10_MASTERCODES.DS_MASTERCODE, STO03_BATCH_NUMBERS.DT_BATCH_RECORD,\r\n                 ARC20_SERIAL_NUMBERS.TX_OWNER, ARC20_SERIAL_NUMBERS.FL_CAPACITY_VALUE, CASE WHEN ARC20_SERIAL_NUMBERS.NR_PACK_CONTENT IS NOT NULL AND ARC20_SERIAL_NUMBERS.NR_PACK_CONTENT > 0 THEN ARC20_SERIAL_NUMBERS.NR_PACK_CONTENT ELSE 1 END, ARC20_SERIAL_NUMBERS.ID_CE_LEGAL_ENTITY, ARC02_CENTERS_1.DS_CENTER_DESCRIPTION,\r\n                 CASE\r\n                   WHEN UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%VLOEIB%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%LIQUID%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%DROOGIJS%'\r\n                   THEN NULL\r\n                   WHEN UPPER(ISNULL(mc_pack.DS_MASTERCODE, '')) LIKE '%300B%'\r\n                     OR UPPER(ISNULL(mc_pack.DS_MASTERCODE, '')) LIKE '%300 BAR%'\r\n                     OR UPPER(ISNULL(mc_pack.DS_MASTERCODE, '')) LIKE '%300 B%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%300B%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%300 BAR%'\r\n                     OR UPPER(ISNULL(ARC10_MASTERCODES.DS_MASTERCODE, '')) LIKE '%300 B%'\r\n                   THEN 300 ELSE 200\r\n                 END\r\n),\r\nGenummerdeData AS (\r\n  -- Corrigeert cilinderpakketten (300L=6x50, 480L=12x40, 600L=12x50, 720L=9x80, 960L=12x80, 640L/800L=16x40/50) waar het aantal pakketten i.p.v. cilinders is ingevoerd (excl. vloeibaar/droogijs)\r\n  SELECT\r\n    Jaar,\r\n    Datum,\r\n    Locatie,\r\n    Product,\r\n    Capaciteit,\r\n    CASE\r\n      WHEN Product NOT LIKE '%Vloeib%' AND Product NOT LIKE '%Liquid%' AND Product NOT LIKE '%Droogijs%' THEN\r\n        CASE\r\n          WHEN Capaciteit IN (480, 600, 960) AND Aantal > 0 AND Aantal < 12 THEN Aantal * 12\r\n          WHEN Capaciteit IN (640, 800) AND Aantal > 0 AND Aantal < 16 AND Aantal <> 12 THEN Aantal * 16\r\n          WHEN Capaciteit = 300 AND Aantal > 0 AND Aantal < 6 THEN Aantal * 6\r\n          WHEN Capaciteit = 720 AND Aantal > 0 AND Aantal < 9 THEN Aantal * 9\r\n          ELSE Aantal\r\n        END\r\n      ELSE Aantal\r\n    END AS Aantal,\r\n    Klant,\r\n    Druk,\r\n    ROW_NUMBER() OVER (\r\n      PARTITION BY Jaar, Datum, Locatie, Product, Capaciteit, Klant\r\n      ORDER BY BatchTijd ASC, BatchCode ASC, Druk ASC, Aantal ASC\r\n    ) as VolgNummer\r\n  FROM BasisData\r\n)\r\nSELECT\r\n  CONCAT(CAST(Jaar AS VARCHAR), '_', CONVERT(VARCHAR(10), Datum, 23), '_', Locatie, '_', Product, '_', CAST(Capaciteit AS VARCHAR), '_', Klant, '_', CAST(VolgNummer AS VARCHAR)) AS SyncID,\r\n  Jaar,\r\n  Datum,\r\n  Locatie,\r\n  Product,\r\n  Capaciteit,\r\n  Aantal,\r\n  Klant,\r\n  Druk\r\nFROM GenummerdeData\r\nORDER BY Datum;\r\n",
        targetTable: 'Productie',
        autoSyncInterval: 60,
        watermarkColumn: '',
        lastWatermarkValue: null,
        columnMappings: [
            { sourceColumn: 'SyncID', targetColumn: 'SyncID', transformation: 'none', targetType: 'string' },
            { sourceColumn: 'Jaar', targetColumn: 'Jaar', transformation: 'none' },
            { sourceColumn: 'Datum', targetColumn: 'Datum', transformation: 'none' },
            { sourceColumn: 'Locatie', targetColumn: 'Locatie', transformation: 'none' },
            { sourceColumn: 'Product', targetColumn: 'Product', transformation: 'none' },
            { sourceColumn: 'Capaciteit', targetColumn: 'Capaciteit', transformation: 'none' },
            { sourceColumn: 'Aantal', targetColumn: 'Aantal', transformation: 'none' },
            { sourceColumn: 'Klant', targetColumn: 'Klant', transformation: 'none' },
            { sourceColumn: 'Druk', targetColumn: 'Druk', transformation: 'none', targetType: 'integer' }
        ],
        syncStrategy: 'hardSync',
        primaryKey: 'SyncID'
    }
]

const CLOUD_QUERIES_TABLE = 'sql_sync_saved_queries'

export function getSettings(): any {
    const stored: any = store.get('settings') || {}
    const raw: any = {
        ...stored,
        sqlConfig: stored.sqlConfig ? { ...stored.sqlConfig } : undefined,
        supabaseConfig: stored.supabaseConfig ? { ...stored.supabaseConfig } : undefined
    }
    let needsSave = false

    if (raw.sqlConfig && typeof raw.sqlConfig.password === 'string') {
        const dec = decryptSecret(raw.sqlConfig.password)
        raw.sqlConfig.password = dec.plain
        if (dec.needsMigration && canUseSafeStorage()) needsSave = true
    }
    if (raw.supabaseConfig) {
        if (typeof raw.supabaseConfig.key === 'string') {
            const decKey = decryptSecret(raw.supabaseConfig.key)
            raw.supabaseConfig.key = decKey.plain
            if (decKey.needsMigration && canUseSafeStorage()) needsSave = true
        }
        if (typeof raw.supabaseConfig.connectionString === 'string') {
            const decConn = decryptSecret(raw.supabaseConfig.connectionString)
            raw.supabaseConfig.connectionString = decConn.plain
            if (decConn.needsMigration && canUseSafeStorage()) needsSave = true
        }
    }

    if (!raw.sqlConfig || !raw.sqlConfig.server) {
        raw.sqlConfig = { ...DEFAULT_SQL_CONFIG, options: { ...DEFAULT_SQL_CONFIG.options } }
        needsSave = true
    }

    if (!raw.supabaseConfig || !raw.supabaseConfig.url) {
        raw.supabaseConfig = { ...DEFAULT_SUPABASE_CONFIG }
        needsSave = true
    } else {
        if (!raw.supabaseConfig.key && DEFAULT_SUPABASE_CONFIG.key) {
            raw.supabaseConfig.key = DEFAULT_SUPABASE_CONFIG.key
            needsSave = true
        }
        if (!raw.supabaseConfig.connectionString && raw.supabaseConfig.url === DEFAULT_SUPABASE_CONFIG.url && DEFAULT_SUPABASE_CONFIG.connectionString) {
            raw.supabaseConfig.connectionString = DEFAULT_SUPABASE_CONFIG.connectionString
            needsSave = true
        }
    }

    if (!Array.isArray(raw.savedQueries) || raw.savedQueries.length === 0) {
        raw.savedQueries = JSON.parse(JSON.stringify(DEFAULT_SAVED_QUERIES))
        needsSave = true
    }

    if (!Array.isArray(raw.syncLogs)) {
        raw.syncLogs = []
        needsSave = true
    }

    if (needsSave) {
        persistSettingsToStore(raw)
    }

    return raw
}

export async function saveSettings(settings: any, syncCloud = true): Promise<void> {
    const existing: any = getSettings()
    const merged = {
        ...existing,
        ...settings,
        // Preserve savedQueries & syncLogs if caller only passed connection settings
        savedQueries: Array.isArray(settings.savedQueries) ? settings.savedQueries : (existing.savedQueries || DEFAULT_SAVED_QUERIES),
        syncLogs: Array.isArray(settings.syncLogs) ? settings.syncLogs : (existing.syncLogs || [])
    }
    persistSettingsToStore(merged)

    if (syncCloud && Array.isArray(settings.savedQueries)) {
        try {
            await pushSavedQueriesToCloud(merged)
        } catch (err: any) {
            console.warn('Could not push savedQueries to Supabase cloud:', err?.message || err)
        }
    }
}

export function saveConnectionSettingsOnly(partial: { sqlConfig?: any; supabaseConfig?: any }): any {
    const current = getSettings()
    const updated = {
        ...current,
        ...(partial.sqlConfig ? { sqlConfig: partial.sqlConfig } : {}),
        ...(partial.supabaseConfig ? { supabaseConfig: partial.supabaseConfig } : {})
    }
    persistSettingsToStore(updated)
    return updated
}

let cloudTableVerified = false

async function ensureCloudQueriesTable(sbConfig: any): Promise<boolean> {
    if (cloudTableVerified) return true
    if (!sbConfig?.url || !sbConfig?.key) return false

    const res = await createSupabaseTable(
        sbConfig.connectionString || '',
        CLOUD_QUERIES_TABLE,
        [
            { name: 'query_id', type: 'string' },
            { name: 'name', type: 'string' },
            { name: 'target_table', type: 'string' },
            { name: 'query_data', type: 'jsonb' },
            { name: 'updated_at', type: 'date' }
        ],
        'query_id',
        sbConfig
    )
    if (res.success) {
        cloudTableVerified = true
        return true
    }
    return false
}

export async function pushSavedQueriesToCloud(settings?: any): Promise<void> {
    const current = settings || getSettings()
    const sbConfig = current?.supabaseConfig
    if (!sbConfig?.url || !sbConfig?.key) return

    const savedQueries: SavedQuery[] = current?.savedQueries || []

    await ensureCloudQueriesTable(sbConfig)

    const supabase = createClient(sbConfig.url, sbConfig.key, {
        auth: { persistSession: false, autoRefreshToken: false }
    })

    if (savedQueries.length > 0) {
        const rows = savedQueries.map((q) => ({
            query_id: String(q.id),
            name: q.name,
            target_table: q.targetTable,
            query_data: q,
            updated_at: new Date().toISOString()
        }))

        const { error } = await supabase.from(CLOUD_QUERIES_TABLE).upsert(rows, { onConflict: 'query_id' })
        if (error) {
            throw error
        }
    }

    // Remove any queries in cloud that were deleted locally
    const { data: existingCloud } = await supabase.from(CLOUD_QUERIES_TABLE).select('query_id')
    if (existingCloud && existingCloud.length > 0) {
        const localIds = new Set(savedQueries.map((q) => String(q.id)))
        const toDelete = existingCloud
            .map((r: any) => String(r.query_id))
            .filter((id: string) => !localIds.has(id))
        if (toDelete.length > 0) {
            await supabase.from(CLOUD_QUERIES_TABLE).delete().in('query_id', toDelete)
        }
    }
}

export async function pullSavedQueriesFromCloud(): Promise<SavedQuery[]> {
    const current = getSettings()
    const sbConfig = current?.supabaseConfig
    if (!sbConfig?.url || !sbConfig?.key) return current.savedQueries || []

    try {
        await ensureCloudQueriesTable(sbConfig)
        const supabase = createClient(sbConfig.url, sbConfig.key, {
            auth: { persistSession: false, autoRefreshToken: false }
        })

        const { data, error } = await supabase.from(CLOUD_QUERIES_TABLE).select('*')
        if (error) throw error

        const localQueries: SavedQuery[] = current.savedQueries || []

        if (!data || data.length === 0) {
            // Cloud is empty: seed cloud with local/default queries
            if (localQueries.length > 0) {
                await pushSavedQueriesToCloud(current)
            }
            return localQueries
        }

        const cloudQueries: SavedQuery[] = data
            .map((r: any) => r.query_data as SavedQuery)
            .filter((q: any) => q && q.id && q.name && q.query)

        if (cloudQueries.length > 0) {
            // Cloud definitions take precedence while preserving local runtime watermark/lastSyncTime if newer
            const localById = new Map<string, SavedQuery>()
            for (const lq of localQueries) {
                localById.set(String(lq.id), lq)
            }
            const mergedMap = new Map<string, SavedQuery>()
            for (const lq of localQueries) {
                mergedMap.set(String(lq.id), lq)
            }
            for (const cq of cloudQueries) {
                const prev = localById.get(String(cq.id))
                mergedMap.set(String(cq.id), {
                    ...cq,
                    lastWatermarkValue:
                        cq.lastWatermarkValue !== undefined && cq.lastWatermarkValue !== null
                            ? cq.lastWatermarkValue
                            : prev?.lastWatermarkValue ?? null,
                    lastSyncTime: cq.lastSyncTime || prev?.lastSyncTime
                })
            }
            const merged = Array.from(mergedMap.values())
            persistSettingsToStore({ ...current, savedQueries: merged })
            return merged
        }
    } catch (err: any) {
        console.warn('Could not pull savedQueries from Supabase cloud:', err?.message || err)
    }

    return current.savedQueries || []
}

export async function updateQuerySyncMetadata(
    queryId: string,
    patch: { lastSyncTime?: string; lastWatermarkValue?: any }
): Promise<void> {
    const current = getSettings()
    const sq: SavedQuery[] = Array.isArray(current.savedQueries) ? [...current.savedQueries] : []
    const qIdx = sq.findIndex((q) => String(q.id) === String(queryId))
    if (qIdx < 0) return

    const updatedQuery: SavedQuery = {
        ...sq[qIdx],
        ...(patch.lastSyncTime !== undefined ? { lastSyncTime: patch.lastSyncTime } : {}),
        ...(patch.lastWatermarkValue !== undefined ? { lastWatermarkValue: patch.lastWatermarkValue } : {})
    }
    sq[qIdx] = updatedQuery
    persistSettingsToStore({ ...current, savedQueries: sq })

    const sbConfig = current?.supabaseConfig
    if (!sbConfig?.url || !sbConfig?.key) return

    try {
        const supabase = createClient(sbConfig.url, sbConfig.key, {
            auth: { persistSession: false, autoRefreshToken: false }
        })
        await supabase.from(CLOUD_QUERIES_TABLE).upsert(
            {
                query_id: String(updatedQuery.id),
                name: updatedQuery.name,
                target_table: updatedQuery.targetTable,
                query_data: updatedQuery,
                updated_at: patch.lastSyncTime || new Date().toISOString()
            },
            { onConflict: 'query_id' }
        )
    } catch (err: any) {
        console.warn('Could not update sync metadata in Supabase cloud:', err?.message || err)
    }
}

export function clearSyncLogs(): void {
    const settings: any = getSettings()
    settings.syncLogs = []
    persistSettingsToStore(settings)
}

export function addSyncLog(log: any) {
    const settings: any = getSettings()
    const logs = settings.syncLogs || []

    // Add new log to the beginning
    logs.unshift({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        ...log
    })

    // Keep the last 200 logs
    if (logs.length > 200) {
        logs.length = 200
    }

    settings.syncLogs = logs
    persistSettingsToStore(settings)
}
