process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'

import fs from 'fs'
import path from 'path'
import { createClient } from '@supabase/supabase-js'
import { app, Notification } from 'electron'
import https from 'https'
if (https.globalAgent && https.globalAgent.options) {
    https.globalAgent.options.rejectUnauthorized = false
}
import { getSettings, addSyncLog, pullSavedQueriesFromCloud, updateQuerySyncMetadata, SavedQuery } from './store'
import { connectToDatabase, executeQueryWithMeta, inferColumnsFromRowsAndMeta, createSupabaseTable, deleteStaleRowsDirectPg, deleteSpecificKeysDirectPg, openDirectPgClient, upsertBatchDiffOnlyDirectPg, normalizeEuropeanDatesInRows } from './db'

export interface SyncProgress {
    queryId: string
    queryName: string
    targetTable: string
    currentBatch: number
    totalBatches: number
    syncedRows: number
    totalRows: number
    percent: number
    etaSeconds: number
}

export interface SyncStatus {
    [queryId: string]: {
        running: boolean
        progress?: SyncProgress
        lastError?: string
        lastSuccess?: string
    }
}

export interface SyncStatusPayload {
    queryId: string
    status: 'running' | 'success' | 'error' | 'canceled'
    queryName?: string
    targetTable?: string
    rowsSynced?: number
    durationMs?: number
    isManual?: boolean
    message?: string
}

export interface HealthCheckItem {
    tableName: string
    queryId?: string
    queryName: string
    rowCount: number | null
    latestDate: string | null
    lastSyncAt: string | null
    status: 'ok' | 'warning' | 'error'
    message: string
}

const lastRunMap: Record<string, number> = {}
const runningJobs = new Map<string, { abort: boolean; progress?: SyncProgress }>()
let broadcastCallback: ((channel: string, data: any) => void) | null = null
let updateTrayCallback: (() => void) | null = null
let schedulerTimer: NodeJS.Timeout | null = null

// 5-minute in-memory cache for Supabase OpenAPI table list (avoids fetching full OpenAPI JSON every sync run)
const TABLES_CACHE_TTL_MS = 5 * 60 * 1000
let supabaseTablesCache: { url: string; tables: string[]; ts: number } | null = null

// Local per-pipeline content-hash snapshot cache (skips sending unchanged rows on scheduled syncs)
const FULL_REVERIFY_INTERVAL_MS = 24 * 60 * 60 * 1000

interface SyncSnapshotCache {
    version: 1
    targetTable: string
    primaryKey: string
    strategy: string
    fullVerifiedAt: number
    hashes: Record<string, string>
}

function getSyncCacheFilePath(queryId: string): string | null {
    try {
        const dir = path.join(app.getPath('userData'), 'sync-cache')
        const safeId = String(queryId).replace(/[^a-zA-Z0-9_-]/g, '_')
        return path.join(dir, `${safeId}.json`)
    } catch {
        return null
    }
}

function readSyncSnapshotCache(queryId: string): SyncSnapshotCache | null {
    const filePath = getSyncCacheFilePath(queryId)
    if (!filePath) return null
    try {
        if (!fs.existsSync(filePath)) return null
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'))
        if (parsed && parsed.version === 1 && parsed.hashes && typeof parsed.hashes === 'object') {
            return parsed as SyncSnapshotCache
        }
    } catch {
        // corrupt or unreadable cache -> fall back to full sync
    }
    return null
}

function writeSyncSnapshotCache(queryId: string, snapshot: SyncSnapshotCache): void {
    const filePath = getSyncCacheFilePath(queryId)
    if (!filePath) return
    try {
        const dir = path.dirname(filePath)
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true })
        const tmpPath = `${filePath}.tmp`
        fs.writeFileSync(tmpPath, JSON.stringify(snapshot), 'utf8')
        fs.renameSync(tmpPath, filePath)
    } catch (err) {
        console.warn('Could not persist sync snapshot cache:', err)
    }
}

/** Fast dual-32-bit deterministic hash (FNV-1a + djb2) over a row's values — hashes 120k rows in ~80 ms. */
function hashRowDeterministic(row: Record<string, any>, sortedKeys: string[]): string {
    let h1 = 0x811c9dc5
    let h2 = 5381
    for (let i = 0; i < sortedKeys.length; i++) {
        const v = row[sortedKeys[i]]
        let s: string
        if (v === null || v === undefined) {
            s = '\u0000'
        } else if (v instanceof Date) {
            s = v.toISOString()
        } else if (typeof v === 'object') {
            s = JSON.stringify(v)
        } else {
            s = String(v)
        }
        for (let j = 0; j < s.length; j++) {
            const c = s.charCodeAt(j)
            h1 ^= c
            h1 = Math.imul(h1, 0x01000193)
            h2 = ((h2 << 5) + h2) ^ c
        }
        // Field separator
        h1 ^= 0x1f
        h1 = Math.imul(h1, 0x01000193)
        h2 = ((h2 << 5) + h2) ^ 0x1f
    }
    return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0')
}

export function setBroadcastCallback(fn: (channel: string, data: any) => void) {
    broadcastCallback = fn
}

export function setUpdateTrayCallback(fn: () => void) {
    updateTrayCallback = fn
}

function broadcast(channel: string, data: any) {
    if (broadcastCallback) {
        broadcastCallback(channel, data)
    }
}

function notify(title: string, body: string) {
    try {
        if (Notification.isSupported()) {
            new Notification({ title, body }).show()
        }
    } catch (e) {
        console.error('Notification error:', e)
    }
}

export function getRunningSyncStatuses(): Record<string, { running: boolean; progress?: SyncProgress }> {
    const res: Record<string, { running: boolean; progress?: SyncProgress }> = {}
    for (const [id, val] of runningJobs.entries()) {
        res[id] = { running: true, progress: val.progress }
    }
    return res
}

export function cancelSync(queryId: string): boolean {
    const job = runningJobs.get(queryId)
    if (job) {
        job.abort = true
        broadcast('sync:status', { queryId, status: 'canceled', message: 'Sync canceled by user' })
        return true
    }
    return false
}

function applyMappingsAndTransformations(rows: any[], mappings: any[]) {
    if (!mappings || mappings.length === 0) return rows

    return rows.map(row => {
        const newRow: any = {}
        mappings.forEach(mapping => {
            const { sourceColumn, targetColumn, transformation } = mapping
            if (!targetColumn) return

            let val = row[sourceColumn]

            if (val !== null && val !== undefined) {
                switch (transformation) {
                    case 'lowercase':
                        val = String(val).toLowerCase()
                        break
                    case 'uppercase':
                        val = String(val).toUpperCase()
                        break
                    case 'toString':
                        val = String(val)
                        break
                    case 'toNumber':
                        val = Number(val)
                        break
                    case 'boolean':
                        val = Boolean(val)
                        break
                    case 'none':
                    default:
                        break
                }
            }
            newRow[targetColumn] = val
        })
        return newRow
    })
}

function formatSqlWatermarkLiteral(val: any): string {
    if (typeof val === 'number' && Number.isFinite(val)) {
        return String(val)
    }
    if (val instanceof Date) {
        return `'${val.toISOString().replace('Z', '')}'`
    }
    const str = String(val).trim()
    if (/^-?\d+(\.\d+)?$/.test(str)) {
        return str
    }
    return `'${str.replace(/'/g, "''")}'`
}

/**
 * Strips a trailing top-level ORDER BY clause so T-SQL allows wrapping SELECT in a CTE / derived table.
 */
function stripTrailingTopLevelOrderBy(sqlText: string): string {
    let depth = 0
    let inSingleQuote = false
    let lastOrderByIdx = -1

    for (let i = 0; i < sqlText.length; i++) {
        const ch = sqlText[i]
        if (ch === "'") {
            if (inSingleQuote && sqlText[i + 1] === "'") {
                i++
                continue
            }
            inSingleQuote = !inSingleQuote
            continue
        }
        if (inSingleQuote) continue
        if (ch === '(') depth++
        else if (ch === ')' && depth > 0) depth--
        else if (depth === 0 && sqlText.slice(i, i + 8).toUpperCase() === 'ORDER BY') {
            const prevChar = i === 0 ? ' ' : sqlText[i - 1]
            const nextChar = sqlText[i + 8] || ' '
            if (/\s/.test(prevChar) && /\s/.test(nextChar)) {
                lastOrderByIdx = i
            }
        }
    }

    return lastOrderByIdx >= 0 ? sqlText.slice(0, lastOrderByIdx).trim() : sqlText
}

/**
 * Wraps a regular SELECT or a `WITH ... SELECT ...` T-SQL query safely for incremental watermark filtering.
 */
function buildIncrementalQuery(rawQuery: string, watermarkColumn: string, lastVal: any): string {
    const clean = stripTrailingTopLevelOrderBy(rawQuery.trim().replace(/;+$/, ''))
    const safeCol = `[${watermarkColumn.replace(/\]/g, ']]')}]`
    const hasWatermarkValue = lastVal !== null && lastVal !== undefined && String(lastVal).trim() !== ''
    const whereClause = hasWatermarkValue ? `WHERE _SyncSrc.${safeCol} > ${formatSqlWatermarkLiteral(lastVal)}` : ''

    // Detect leading CTE (`WITH ... AS (...) SELECT ...`)
    if (/^;?\s*WITH\b/i.test(clean)) {
        // Find top-level SELECT that follows the CTE definitions
        let depth = 0
        let inSingleQuote = false
        let mainSelectIdx = -1
        const withoutLeadingSemi = clean.replace(/^;+\s*/, '')

        for (let i = 4; i < withoutLeadingSemi.length; i++) {
            const ch = withoutLeadingSemi[i]
            if (ch === "'") {
                if (inSingleQuote && withoutLeadingSemi[i + 1] === "'") {
                    i++
                    continue
                }
                inSingleQuote = !inSingleQuote
                continue
            }
            if (inSingleQuote) continue
            if (ch === '(') depth++
            else if (ch === ')' && depth > 0) depth--
            else if (depth === 0 && withoutLeadingSemi.slice(i, i + 6).toUpperCase() === 'SELECT') {
                const prev = withoutLeadingSemi[i - 1] || ' '
                const next = withoutLeadingSemi[i + 6] || ' '
                if (/[\s)]/.test(prev) && /\s/.test(next)) {
                    mainSelectIdx = i
                    break
                }
            }
        }

        if (mainSelectIdx > 0) {
            const ctePart = withoutLeadingSemi.slice(0, mainSelectIdx).trim()
            const selectPart = withoutLeadingSemi.slice(mainSelectIdx).trim()
            return `${ctePart}, _SyncSrc AS (\n${selectPart}\n)\nSELECT * FROM _SyncSrc ${whereClause} ORDER BY _SyncSrc.${safeCol} ASC`
        }
    }

    return `SELECT * FROM (\n${clean}\n) AS _SyncSrc ${whereClause} ORDER BY _SyncSrc.${safeCol} ASC`
}

export async function runSyncJob(queryDef: SavedQuery, isManual: boolean = false): Promise<{ success: boolean; error?: string; rowsSynced?: number }> {
    const queryId = queryDef.id
    if (runningJobs.has(queryId)) {
        return { success: false, error: 'Synchronisatie voor deze taak draait al' }
    }

    const settings: any = getSettings()
    const sbConfig = settings.supabaseConfig
    if (!sbConfig?.url || !sbConfig?.key) {
        return { success: false, error: 'Supabase-inloggegevens ontbreken in Instellingen' }
    }

    if (!queryDef.query || !queryDef.targetTable) {
        return { success: false, error: 'SQL-query of doeltabel ontbreekt' }
    }

    const jobStartMs = Date.now()
    const jobState = { abort: false, progress: undefined as SyncProgress | undefined }
    runningJobs.set(queryId, jobState)

    broadcast('sync:status', { queryId, status: 'running', queryName: queryDef.name, targetTable: queryDef.targetTable, isManual })
    if (updateTrayCallback) updateTrayCallback()

    try {
        // 1. Reuse healthy SQL Server connection pool (never close an active pool used by sibling jobs)
        const sqlConfig = settings.sqlConfig
        if (sqlConfig?.server && sqlConfig?.database) {
            try {
                const conf = JSON.parse(JSON.stringify(sqlConfig))
                if (conf.options?.instanceName) {
                    delete conf.port
                } else if (conf.options) {
                    delete conf.options.instanceName
                }
                await connectToDatabase(conf, false)
            } catch (err: any) {
                console.warn('Reconnect notice:', err.message)
            }
        }

        // 2. Prepare query (only apply watermark wrapper when syncStrategy === 'incremental')
        const cleanQuery = queryDef.query.trim().replace(/;+$/, '')
        let executionQuery = cleanQuery

        if (queryDef.syncStrategy === 'incremental' && queryDef.watermarkColumn) {
            executionQuery = buildIncrementalQuery(cleanQuery, queryDef.watermarkColumn, queryDef.lastWatermarkValue)
        }

        const { rows, columns: metaColumns } = await executeQueryWithMeta(executionQuery)

        if (jobState.abort) {
            throw new Error('Sync was canceled before upload')
        }

        // 3. Transformations & Mappings
        let finalRowsToSync = rows || []
        if (finalRowsToSync.length > 0 && queryDef.columnMappings && queryDef.columnMappings.length > 0) {
            finalRowsToSync = applyMappingsAndTransformations(finalRowsToSync, queryDef.columnMappings)
        }
        if (finalRowsToSync.length > 0) {
            finalRowsToSync = normalizeEuropeanDatesInRows(finalRowsToSync)
        }

        let targetPrimaryKey = queryDef.primaryKey
        if (targetPrimaryKey && queryDef.columnMappings && queryDef.columnMappings.length > 0) {
            const pksCleaned = targetPrimaryKey.split(',').map((p: string) => p.trim()).filter((p: string) => p)
            targetPrimaryKey = pksCleaned.map((pk: string) => {
                const mapping = queryDef.columnMappings?.find((m: any) => m.sourceColumn === pk && m.targetColumn)
                return mapping ? mapping.targetColumn : pk
            }).join(',')
        }

        // 4. Automatically create the target table in Supabase only if it doesn't exist yet.
        // Avoid running DDL/RLS/NOTIFY on every scheduled sync (reduces catalog churn & Disk IO).
        // If a new column is later added, the upsert error handler below repairs the schema once.
        const existingTables = await fetchSupabaseTables(sbConfig)
        const tableExists = existingTables.some((t) => t === queryDef.targetTable)
        const inferredColumns = inferColumnsFromRowsAndMeta(finalRowsToSync, metaColumns, queryDef.columnMappings)

        if (inferredColumns.length > 0 && !tableExists) {
            const createRes = await createSupabaseTable(
                sbConfig.connectionString || '',
                queryDef.targetTable,
                inferredColumns,
                targetPrimaryKey,
                sbConfig
            )
            if (!createRes.success) {
                throw new Error(`Kon nieuwe tabel "${queryDef.targetTable}" niet automatisch aanmaken in Supabase: ${createRes.error}`)
            }
            supabaseTablesCache = null
        }

        if (!finalRowsToSync || finalRowsToSync.length === 0) {
            const durationMs = Date.now() - jobStartMs
            await updateQuerySyncMetadata(queryId, { lastSyncTime: new Date().toISOString() })
            addSyncLog({
                queryId,
                name: queryDef.name,
                trigger: isManual ? 'manual' : 'scheduled',
                targetTable: queryDef.targetTable,
                status: 'success',
                rowsSynced: 0,
                durationMs,
                message: 'Geen nieuwe rijen om te synchroniseren (tabel gecontroleerd)'
            })
            runningJobs.delete(queryId)
            broadcast('sync:status', { queryId, status: 'success', queryName: queryDef.name, targetTable: queryDef.targetTable, message: 'Geen nieuwe rijen', rowsSynced: 0, durationMs, isManual })
            if (updateTrayCallback) updateTrayCallback()
            return { success: true, rowsSynced: 0 }
        }

        // 5. Local content-hash delta check + Batch Upsert to Supabase
        const supabase = createClient(sbConfig.url, sbConfig.key, {
            auth: {
                persistSession: false,
                autoRefreshToken: false
            }
        })
        const pkColumnsList = targetPrimaryKey
            ? targetPrimaryKey.split(',').map((p: string) => p.trim()).filter((p: string) => p)
            : []

        const strategyName = queryDef.syncStrategy || 'upsert'
        const singlePkCol = pkColumnsList.length === 1 ? pkColumnsList[0] : null
        const canSnapshotHash = Boolean(singlePkCol && strategyName !== 'incremental')

        let rowsToUpload = finalRowsToSync
        let nextHashes: Record<string, string> | null = null
        let removedKeysDelta: string[] | null = null
        let usedLocalDeltaCache = false
        let fullVerifiedAtToPersist = Date.now()

        if (canSnapshotHash && singlePkCol) {
            const sortedRowKeys = Object.keys(finalRowsToSync[0]).sort()
            const computedHashes: Record<string, string> = Object.create(null)
            const dedupedRowsByPk = new Map<string, any>()
            const rowsWithoutPk: any[] = []

            for (const row of finalRowsToSync) {
                const pkVal = row[singlePkCol]
                if (pkVal === null || pkVal === undefined) {
                    rowsWithoutPk.push(row)
                    continue
                }
                const pkStr = String(pkVal)
                computedHashes[pkStr] = hashRowDeterministic(row, sortedRowKeys)
                dedupedRowsByPk.set(pkStr, row)
            }
            nextHashes = computedHashes

            const prevCache = !isManual && tableExists ? readSyncSnapshotCache(queryId) : null
            const isCacheUsable =
                prevCache !== null &&
                prevCache.targetTable === queryDef.targetTable &&
                prevCache.primaryKey === singlePkCol &&
                prevCache.strategy === strategyName &&
                Date.now() - prevCache.fullVerifiedAt < FULL_REVERIFY_INTERVAL_MS

            if (isCacheUsable && prevCache) {
                usedLocalDeltaCache = true
                fullVerifiedAtToPersist = prevCache.fullVerifiedAt
                const prevHashes = prevCache.hashes
                const changedRows: any[] = [...rowsWithoutPk]
                for (const [pkStr, row] of dedupedRowsByPk.entries()) {
                    const prevHash = prevHashes[pkStr]
                    if (strategyName === 'append') {
                        if (prevHash === undefined) changedRows.push(row)
                    } else if (prevHash !== computedHashes[pkStr]) {
                        changedRows.push(row)
                    }
                }
                rowsToUpload = changedRows

                if (strategyName === 'hardSync') {
                    const removed: string[] = []
                    for (const oldPk of Object.keys(prevHashes)) {
                        if (computedHashes[oldPk] === undefined) {
                            removed.push(oldPk)
                        }
                    }
                    removedKeysDelta = removed
                }
            }
        }

        // Fast-path exit when local delta confirms zero inserts, zero updates, and zero deletes
        if (usedLocalDeltaCache && rowsToUpload.length === 0 && (!removedKeysDelta || removedKeysDelta.length === 0)) {
            const syncFinishedIso = new Date().toISOString()
            await updateQuerySyncMetadata(queryId, { lastSyncTime: syncFinishedIso })
            const durationMs = Date.now() - jobStartMs
            addSyncLog({
                queryId,
                name: queryDef.name,
                trigger: isManual ? 'manual' : 'scheduled',
                targetTable: queryDef.targetTable,
                status: 'success',
                rowsSynced: finalRowsToSync.length,
                durationMs,
                message: `${finalRowsToSync.length.toLocaleString('nl-NL')} rijen gecontroleerd voor ${queryDef.targetTable}, 0 gewijzigd (snelle delta-check in ${(durationMs / 1000).toFixed(1)}s)`
            })
            runningJobs.delete(queryId)
            broadcast('sync:status', {
                queryId,
                status: 'success',
                queryName: queryDef.name,
                targetTable: queryDef.targetTable,
                rowsSynced: finalRowsToSync.length,
                durationMs,
                isManual,
                message: `0 gewijzigd van ${finalRowsToSync.length.toLocaleString('nl-NL')} rijen`
            })
            if (updateTrayCallback) updateTrayCallback()
            return { success: true, rowsSynced: finalRowsToSync.length }
        }

        // Open one reusable direct PG client for both diff-only upserts and hardSync deletions
        let diffPgClient =
            pkColumnsList.length > 0 && sbConfig.connectionString
                ? await openDirectPgClient(sbConfig.connectionString, sbConfig)
                : null

        // Larger batches (4000) over direct PG cut WAN roundtrips 4x; PostgREST uses 1000
        const BATCH_SIZE = diffPgClient ? 4000 : 1000
        const totalRows = rowsToUpload.length
        const totalBatches = Math.max(1, Math.ceil(totalRows / BATCH_SIZE))
        let syncedCount = 0
        let changedRowsCount = 0
        let deletedRowsCount = 0
        let usedDiffOnlyPg = false
        const startTime = Date.now()
        let lastProgressBroadcastMs = 0

        try {
        for (let i = 0; i < totalRows; i += BATCH_SIZE) {
            if (jobState.abort) {
                throw new Error('Sync was canceled by user')
            }

            const currentBatchNum = Math.floor(i / BATCH_SIZE) + 1
            const rawChunk = rowsToUpload.slice(i, i + BATCH_SIZE)

            // Deduplicate within batch by primary key to avoid "ON CONFLICT DO UPDATE command cannot affect row a second time"
            let chunk = rawChunk
            if (pkColumnsList.length > 0) {
                const dedupMap = new Map<string, any>()
                const noKeyRows: any[] = []
                for (const r of rawChunk) {
                    const keyParts = pkColumnsList.map((col) => r[col])
                    if (keyParts.some((v) => v === null || v === undefined)) {
                        noKeyRows.push(r)
                    } else {
                        dedupMap.set(keyParts.join('||'), r)
                    }
                }
                chunk = [...dedupMap.values(), ...noKeyRows]
            }

            const upsertOptions: any = {}
            if (targetPrimaryKey) {
                upsertOptions.onConflict = targetPrimaryKey
            }
            if (queryDef.syncStrategy === 'append') {
                upsertOptions.ignoreDuplicates = true
            }

            // Retry up to 3 times per batch (and auto-create/repair schema if table or column is missing)
            let attempt = 0
            let lastErr: any = null
            let batchSuccess = false

            while (attempt < 3 && !batchSuccess) {
                attempt++
                try {
                    // Prefer diff-only direct PG upsert so unchanged historical rows cause ZERO writes / WAL
                    if (diffPgClient && pkColumnsList.length > 0) {
                        const pgRes = await upsertBatchDiffOnlyDirectPg(
                            diffPgClient,
                            queryDef.targetTable,
                            chunk,
                            pkColumnsList,
                            queryDef.syncStrategy === 'append'
                        )
                        if (pgRes.handled) {
                            usedDiffOnlyPg = true
                            changedRowsCount += pgRes.affectedRows ?? 0
                            batchSuccess = true
                            break
                        }
                        if (pgRes.errorCode === '42703' || pgRes.errorCode === '42P01') {
                            // Schema mismatch (new column or table): repair schema once and fall through to retry
                            await createSupabaseTable(
                                sbConfig.connectionString || '',
                                queryDef.targetTable,
                                inferredColumns,
                                targetPrimaryKey,
                                sbConfig
                            )
                            supabaseTablesCache = null
                        } else {
                            // Disable direct PG for remaining batches in this job if connection/cast failed
                            console.warn('Diff-only PG upsert fell back to PostgREST:', pgRes.error)
                            try { await diffPgClient.end() } catch { /* ignore */ }
                            diffPgClient = null
                        }
                    }

                    // Chunk into <=1000 rows if PostgREST fallback is handling a 4000-row direct-PG batch
                    const restChunkSize = 1000
                    let restFailed = false
                    for (let rIdx = 0; rIdx < chunk.length; rIdx += restChunkSize) {
                        const subChunk = chunk.slice(rIdx, rIdx + restChunkSize)
                        const { error } = await supabase.from(queryDef.targetTable).upsert(subChunk, upsertOptions)
                        if (error) {
                            lastErr = error
                            restFailed = true
                            const errCode = error.code || ''
                            const errMsg = (error.message || '').toLowerCase()
                            if (
                                inferredColumns.length > 0 &&
                                (errCode === 'PGRST204' ||
                                    errCode === 'PGRST205' ||
                                    errCode === '42P01' ||
                                    errCode === '42703' ||
                                    errMsg.includes('schema cache') ||
                                    errMsg.includes('does not exist'))
                            ) {
                                await createSupabaseTable(
                                    sbConfig.connectionString || '',
                                    queryDef.targetTable,
                                    inferredColumns,
                                    targetPrimaryKey,
                                    sbConfig
                                )
                                supabaseTablesCache = null
                            }
                            break
                        }
                    }
                    if (restFailed) {
                        if (attempt < 3) await new Promise(r => setTimeout(r, 1000 * attempt))
                    } else {
                        batchSuccess = true
                    }
                } catch (err: any) {
                    lastErr = err
                    if (attempt < 3) await new Promise(r => setTimeout(r, 1000 * attempt))
                }
            }

            if (!batchSuccess) {
                const errDetails = lastErr?.cause?.message 
                    ? `${lastErr.message} (${lastErr.cause.message})` 
                    : (lastErr?.message || (typeof lastErr === 'object' ? JSON.stringify(lastErr) : String(lastErr)))
                throw new Error(`Batch ${currentBatchNum}/${totalBatches} error: ${errDetails}`)
            }

            syncedCount += rawChunk.length

            // Compute progress & ETA (throttle IPC broadcasts to max 4/sec + final batch)
            const nowMs = Date.now()
            const isFinalBatch = i + BATCH_SIZE >= totalRows
            if (isFinalBatch || nowMs - lastProgressBroadcastMs >= 250) {
                lastProgressBroadcastMs = nowMs
                const elapsedSeconds = (nowMs - startTime) / 1000
                const rowsPerSecond = syncedCount / Math.max(elapsedSeconds, 0.1)
                const remainingRows = totalRows - syncedCount
                const etaSeconds = Math.round(remainingRows / rowsPerSecond)
                const percent = Math.min(100, Math.round((syncedCount / totalRows) * 100))

                const progress: SyncProgress = {
                    queryId,
                    queryName: queryDef.name,
                    targetTable: queryDef.targetTable,
                    currentBatch: currentBatchNum,
                    totalBatches,
                    syncedRows: syncedCount,
                    totalRows,
                    percent,
                    etaSeconds
                }
                jobState.progress = progress

                broadcast('sync:progress', progress)
            }
        }

        // 6. HardSync deletions if strategy is hardSync (reusing open diffPgClient!)
        if (queryDef.syncStrategy === 'hardSync' && targetPrimaryKey) {
            const pkCols = targetPrimaryKey.split(',').map((p: string) => p.trim()).filter((p: string) => p)
            if (pkCols.length === 1) {
                const pkCol = pkCols[0]

                if (usedLocalDeltaCache && removedKeysDelta !== null) {
                    if (removedKeysDelta.length > 0) {
                        const surgicalRes = await deleteSpecificKeysDirectPg(
                            diffPgClient,
                            sbConfig.connectionString || '',
                            queryDef.targetTable,
                            pkCol,
                            removedKeysDelta,
                            sbConfig
                        )
                        if (surgicalRes.handled) {
                            deletedRowsCount = surgicalRes.deletedCount ?? removedKeysDelta.length
                        } else {
                            const DELETE_BATCH_SIZE = 50
                            for (let i = 0; i < removedKeysDelta.length; i += DELETE_BATCH_SIZE) {
                                const chunk = removedKeysDelta.slice(i, i + DELETE_BATCH_SIZE)
                                const { error: deleteError } = await supabase.from(queryDef.targetTable).delete().in(pkCol, chunk)
                                if (deleteError) throw new Error(`Delete batch error: ${deleteError.message}`)
                            }
                            deletedRowsCount = removedKeysDelta.length
                        }
                    }
                } else {
                    const pkValues = finalRowsToSync
                        .map((r: any) => r[pkCol])
                        .filter((v: any) => v !== null && v !== undefined)
                        .map((v: any) => String(v))

                    if (pkValues.length > 0) {
                        const directRes = await deleteStaleRowsDirectPg(
                            sbConfig.connectionString || '',
                            queryDef.targetTable,
                            pkCol,
                            pkValues,
                            sbConfig,
                            diffPgClient
                        )

                        if (directRes.handled) {
                            deletedRowsCount = directRes.deletedCount ?? 0
                        } else {
                            const pkSet = new Set(pkValues)

                            // Paginate all existing primary keys deterministically (PostgREST defaults to 1000 rows per request)
                            const existingData: any[] = []
                            let page = 0
                            while (true) {
                                const { data: pageData, error: fetchError } = await supabase
                                    .from(queryDef.targetTable)
                                    .select(pkCol)
                                    .order(pkCol, { ascending: true })
                                    .range(page * 1000, (page + 1) * 1000 - 1)
                                if (fetchError) throw new Error(`Fetch ids error for hardSync: ${fetchError.message}`)
                                if (pageData && pageData.length > 0) existingData.push(...pageData)
                                if (!pageData || pageData.length < 1000) break
                                page++
                            }

                            if (existingData.length > 0) {
                                const idsToDelete = existingData
                                    .map((row: any) => row[pkCol])
                                    .filter((id: any) => id !== null && id !== undefined && !pkSet.has(String(id)))

                                // Use batches of 50 so long SyncID strings stay well within URL query limits
                                const DELETE_BATCH_SIZE = 50
                                for (let i = 0; i < idsToDelete.length; i += DELETE_BATCH_SIZE) {
                                    const chunk = idsToDelete.slice(i, i + DELETE_BATCH_SIZE)
                                    const { error: deleteError } = await supabase.from(queryDef.targetTable).delete().in(pkCol, chunk)
                                    if (deleteError) throw new Error(`Delete batch error: ${deleteError.message}`)
                                }
                                deletedRowsCount = idsToDelete.length
                            }
                        }
                    }
                }
            }
        }
        } finally {
            if (diffPgClient) {
                try { await diffPgClient.end() } catch { /* ignore */ }
                diffPgClient = null
            }
        }

        // Persist updated local hash snapshot only after all DB writes & deletions succeeded
        if (nextHashes && singlePkCol) {
            writeSyncSnapshotCache(queryId, {
                version: 1,
                targetTable: queryDef.targetTable,
                primaryKey: singlePkCol,
                strategy: strategyName,
                fullVerifiedAt: fullVerifiedAtToPersist,
                hashes: nextHashes
            })
        }

        // 7. Update lastSyncTime (and watermark if configured for incremental sync) locally & in Supabase cloud
        const syncFinishedIso = new Date().toISOString()
        let nextWatermark: any = undefined
        if (queryDef.syncStrategy === 'incremental' && queryDef.watermarkColumn && rows.length > 0) {
            const values = rows.map((r: any) => r[queryDef.watermarkColumn!]).filter((v: any) => v !== null && v !== undefined)
            if (values.length > 0) {
                nextWatermark = values[values.length - 1]
            }
        }
        await updateQuerySyncMetadata(queryId, {
            lastSyncTime: syncFinishedIso,
            ...(nextWatermark !== undefined ? { lastWatermarkValue: nextWatermark } : {})
        })

        // 8. Add Log
        const durationMs = Date.now() - jobStartMs
        const totalChecked = finalRowsToSync.length
        const details: string[] = []
        if (usedLocalDeltaCache) {
            details.push(`${rowsToUpload.length.toLocaleString('nl-NL')} delta gewijzigd/nieuw`)
        } else if (usedDiffOnlyPg) {
            details.push(`${changedRowsCount.toLocaleString('nl-NL')} gewijzigd/nieuw`)
        }
        if (deletedRowsCount > 0) {
            details.push(`${deletedRowsCount.toLocaleString('nl-NL')} verwijderd`)
        }
        const changeInfo = details.length > 0 ? `, ${details.join(', ')}` : ''
        addSyncLog({
            queryId,
            name: queryDef.name,
            trigger: isManual ? 'manual' : 'scheduled',
            targetTable: queryDef.targetTable,
            status: 'success',
            rowsSynced: totalChecked,
            durationMs,
            message: `${totalChecked.toLocaleString('nl-NL')} rijen gecontroleerd voor ${queryDef.targetTable}${changeInfo} (${(durationMs / 1000).toFixed(1)}s)`
        })

        runningJobs.delete(queryId)
        broadcast('sync:status', {
            queryId,
            status: 'success',
            queryName: queryDef.name,
            targetTable: queryDef.targetTable,
            rowsSynced: totalChecked,
            durationMs,
            isManual,
            message: `${totalChecked.toLocaleString('nl-NL')} rijen gesynchroniseerd`
        })

        if (updateTrayCallback) updateTrayCallback()
        return { success: true, rowsSynced: totalChecked }

    } catch (err: any) {
        const durationMs = Date.now() - jobStartMs
        runningJobs.delete(queryId)
        console.error(`Sync error for "${queryDef.name}":`, err)

        addSyncLog({
            queryId,
            name: queryDef.name,
            trigger: isManual ? 'manual' : 'scheduled',
            targetTable: queryDef.targetTable,
            status: 'error',
            rowsSynced: 0,
            durationMs,
            message: err.message || 'Onbekende fout tijdens synchronisatie'
        })

        broadcast('sync:status', {
            queryId,
            status: 'error',
            queryName: queryDef.name,
            targetTable: queryDef.targetTable,
            durationMs,
            isManual,
            message: err.message
        })

        notify(`Synchronisatie mislukt: ${queryDef.name}`, err.message)
        if (updateTrayCallback) updateTrayCallback()
        return { success: false, error: err.message }
    }
}

export async function runAllSyncJobs(): Promise<void> {
    const settings = getSettings()
    const queries = (settings.savedQueries || []).filter((q: SavedQuery) => !q.isPaused)
    const CONCURRENCY = 3
    let cursor = 0

    const worker = async () => {
        while (cursor < queries.length) {
            const q = queries[cursor++]
            if (q) {
                await runSyncJob(q, true)
            }
        }
    }

    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queries.length) }, () => worker()))
}

export function startBackgroundScheduler() {
    if (schedulerTimer) clearInterval(schedulerTimer)
    let lastCloudPullMs = 0

    const tick = async () => {
        try {
            let settings = getSettings()
            const sbConfig = settings.supabaseConfig
            if (!sbConfig?.url || !sbConfig?.key) return

            const now = Date.now()
            // Refresh pipeline definitions from Supabase every 5 minutes when idle so web edits take effect automatically
            if (runningJobs.size === 0 && now - lastCloudPullMs >= 5 * 60 * 1000) {
                lastCloudPullMs = now
                await pullSavedQueriesFromCloud().catch(() => {})
                if (updateTrayCallback) updateTrayCallback()
                settings = getSettings()
            }

            const savedQueries = settings.savedQueries || []

            for (const query of savedQueries) {
                const intervalMinutes = parseFloat(query.autoSyncInterval as any)
                if (!intervalMinutes || isNaN(intervalMinutes) || intervalMinutes <= 0) continue
                if (query.isPaused) continue

                const intervalMs = intervalMinutes * 60 * 1000
                const lastRun = lastRunMap[query.id] || 0

                if (now - lastRun >= intervalMs) {
                    lastRunMap[query.id] = now
                    runSyncJob(query, false)
                }
            }
        } catch (err) {
            console.error('Background scheduler tick error:', err)
        }
    }

    schedulerTimer = setInterval(tick, 10000)
    // Run initial check after 2 seconds
    setTimeout(tick, 2000)
}

export async function fetchSupabaseTables(sbConfig: { url: string; key: string }, forceRefresh = false): Promise<string[]> {
    if (!sbConfig?.url || !sbConfig?.key) return []
    if (
        !forceRefresh &&
        supabaseTablesCache &&
        supabaseTablesCache.url === sbConfig.url &&
        Date.now() - supabaseTablesCache.ts < TABLES_CACHE_TTL_MS
    ) {
        return supabaseTablesCache.tables
    }
    try {
        const res = await fetch(`${sbConfig.url}/rest/v1/?apikey=${sbConfig.key}`, {
            headers: {
                'apikey': sbConfig.key,
                'Authorization': `Bearer ${sbConfig.key}`
            }
        })
        if (res.ok) {
            const schema: any = await res.json()
            if (schema.definitions) {
                const tables = Object.keys(schema.definitions)
                supabaseTablesCache = { url: sbConfig.url, tables, ts: Date.now() }
                return tables
            }
        }
    } catch (err) {
        console.error('Failed to fetch tables from Supabase OpenAPI:', err)
    }
    return []
}

function buildHealthStatusItem(
    q: SavedQuery,
    lastSyncAt: string | null,
    count: number | null,
    latestDate: string | null,
    tableReachable: boolean
): HealthCheckItem {
    const table = q.targetTable
    const hasDatumCol = (q.columnMappings || []).some(
        (m) => (m.targetColumn || m.sourceColumn || '').toLowerCase() === 'datum'
    )
    let status: 'ok' | 'warning' | 'error' = 'ok'
    let message = 'Actueel'

    if (count === null || !tableReachable) {
        status = 'error'
        message = `Tabel "${table}" niet gevonden of onbereikbaar`
    } else if (count === 0) {
        status = 'warning'
        message = 'Tabel is leeg (0 rijen)'
    } else if (lastSyncAt) {
        const syncAgeHours = (Date.now() - new Date(lastSyncAt).getTime()) / (1000 * 60 * 60)
        const timeStr = new Date(lastSyncAt).toLocaleString('nl-NL', {
            day: '2-digit',
            month: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        })
        status = syncAgeHours > 48 ? 'warning' : 'ok'
        message = `Laatste sync: ${timeStr}`
    } else if (latestDate) {
        const diffHours = (Date.now() - new Date(latestDate).getTime()) / (1000 * 60 * 60)
        const dateStr = new Date(latestDate).toLocaleDateString('nl-NL')
        if (hasDatumCol && diffHours > 120) {
            status = 'warning'
            message = `Laatste recorddatum: ${dateStr}`
        } else {
            status = 'ok'
            message = hasDatumCol ? `Data t/m ${dateStr}` : `${count.toLocaleString('nl-NL')} rijen aanwezig`
        }
    }

    return {
        tableName: table,
        queryId: q.id,
        queryName: q.name,
        rowCount: count,
        latestDate,
        lastSyncAt,
        status,
        message
    }
}

export async function getSupabaseHealthCheck(): Promise<HealthCheckItem[]> {
    const settings = getSettings()
    const sbConfig = settings.supabaseConfig
    if (!sbConfig?.url || !sbConfig?.key) {
        return []
    }

    const savedQueries: SavedQuery[] = (settings.savedQueries || []).filter((q: SavedQuery) => !!q.targetTable)
    if (savedQueries.length === 0) return []
    const syncLogs: any[] = settings.syncLogs || []

    const lastSyncFor = (q: SavedQuery): string | null => {
        const matchingSuccessLog = syncLogs.find(
            (l: any) => l.status === 'success' && (l.queryId === q.id || l.targetTable === q.targetTable || l.name === q.name)
        )
        return matchingSuccessLog?.timestamp || null
    }

    // Fast path: 1 single RPC call (~38 ms) instead of 2×N REST requests (~3,000 ms)
    try {
        const uniqueTables = Array.from(new Set(savedQueries.map((q) => q.targetTable)))
        const rpcRes = await fetch(`${sbConfig.url}/rest/v1/rpc/get_sync_tables_health`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                apikey: sbConfig.key,
                Authorization: `Bearer ${sbConfig.key}`
            },
            body: JSON.stringify({ p_tables: uniqueTables })
        })
        if (rpcRes.ok) {
            const rpcItems = (await rpcRes.json()) as Array<{
                tableName: string
                exists: boolean
                rowCount: number | null
                latestDate: string | null
            }>
            if (Array.isArray(rpcItems)) {
                const byTable = new Map(rpcItems.map((it) => [it.tableName, it]))
                return savedQueries.map((q) => {
                    const info = byTable.get(q.targetTable)
                    return buildHealthStatusItem(
                        q,
                        lastSyncFor(q),
                        info?.exists ? info.rowCount : null,
                        info?.latestDate ?? null,
                        Boolean(info?.exists)
                    )
                })
            }
        }
    } catch {
        // Fall through to legacy REST checks
    }

    const checks = savedQueries.map(async (q): Promise<HealthCheckItem> => {
            const table = q.targetTable
            const lastSyncAt = lastSyncFor(q)

            try {
                // Count rows via HEAD + Prefer: count=estimated to avoid full table scans (Disk IO)
                const countRes = await fetch(`${sbConfig.url}/rest/v1/${encodeURIComponent(table)}`, {
                    method: 'HEAD',
                    headers: {
                        apikey: sbConfig.key,
                        Authorization: `Bearer ${sbConfig.key}`,
                        Prefer: 'count=estimated'
                    }
                })

                let count: number | null = null
                if (countRes.ok || countRes.status === 206) {
                    const rangeHeader = countRes.headers.get('content-range')
                    if (rangeHeader && rangeHeader.includes('/')) {
                        const totalStr = rangeHeader.split('/')[1]
                        count = totalStr !== '*' ? parseInt(totalStr, 10) : null
                    }
                }

                // Latest record date: prefer Datum DESC if table has Datum, otherwise created_at DESC
                let latestDate: string | null = null
                const hasDatumCol = (q.columnMappings || []).some(
                    (m) => (m.targetColumn || m.sourceColumn || '').toLowerCase() === 'datum'
                )
                const orderCol = hasDatumCol ? 'Datum.desc.nullslast' : 'created_at.desc'
                const selectCols = hasDatumCol ? 'Datum,created_at' : 'created_at'
                const latestRes = await fetch(
                    `${sbConfig.url}/rest/v1/${encodeURIComponent(table)}?select=${selectCols}&limit=1&order=${orderCol}`,
                    {
                        headers: {
                            apikey: sbConfig.key,
                            Authorization: `Bearer ${sbConfig.key}`
                        }
                    }
                )

                if (latestRes.ok) {
                    const latestData: any = await latestRes.json()
                    if (latestData && latestData.length > 0) {
                        const item = latestData[0]
                        latestDate = item.Datum || item.datum || item.updated_at || item.created_at || null
                    }
                }

                return buildHealthStatusItem(q, lastSyncAt, count, latestDate, countRes.status < 400)
            } catch (err: any) {
                return {
                    tableName: table,
                    queryId: q.id,
                    queryName: q.name,
                    rowCount: null,
                    latestDate: null,
                    lastSyncAt,
                    status: 'error',
                    message: err.message
                }
            }
        })

    return Promise.all(checks)
}
