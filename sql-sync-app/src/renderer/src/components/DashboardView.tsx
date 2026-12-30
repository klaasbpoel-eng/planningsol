import { useState, useEffect, useCallback, useRef, useMemo } from 'react'
import Editor from '@monaco-editor/react'
import { Button } from '@/components/ui/button'
import {
  Play,
  Database,
  UploadCloud,
  Save,
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertTriangle,
  ShieldCheck,
  Search,
  FilePlus2,
  Moon,
  Sun,
  Maximize2,
  Minimize2,
  Layers,
  Columns3
} from 'lucide-react'
import { toast } from 'sonner'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createClient } from '@supabase/supabase-js'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

export type ColumnMapping = {
  sourceColumn: string
  targetColumn: string
  transformation: 'none' | 'lowercase' | 'uppercase' | 'toString' | 'toNumber' | 'boolean'
  targetType?: 'auto' | 'string' | 'number' | 'boolean' | 'date' | 'jsonb' | 'uuid'
}

interface DashboardViewProps {
  studioRequest?: {
    queryId: string | null
    openConfigModal?: boolean
    resetNew?: boolean
  } | null
  onConsumeStudioRequest?: () => void
  onNavigateToPipelines?: () => void
}

const DEFAULT_SQL = 'SELECT TOP 100 *\nFROM UwTabelNaam;'

export function DashboardView({
  studioRequest,
  onConsumeStudioRequest,
  onNavigateToPipelines
}: DashboardViewProps) {
  const [query, setQuery] = useState(DEFAULT_SQL)
  const [results, setResults] = useState<any[]>([])
  const [columns, setColumns] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [dryRunning, setDryRunning] = useState(false)
  const [selectedRows, setSelectedRows] = useState<Set<number>>(new Set())
  const [isAllSelected, setIsAllSelected] = useState(false)
  const [resultFilter, setResultFilter] = useState('')
  const [debouncedResultFilter, setDebouncedResultFilter] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setDebouncedResultFilter(resultFilter), 200)
    return () => clearTimeout(t)
  }, [resultFilter])

  // Editor display preferences
  const [editorSize, setEditorSize] = useState<'compact' | 'normal' | 'expanded'>('normal')
  const [editorDark, setEditorDark] = useState(false)

  // Sync & Save modal states
  const [syncModalOpen, setSyncModalOpen] = useState(false)
  const [targetTable, setTargetTable] = useState('')
  const [syncing, setSyncing] = useState(false)
  const [availableTables, setAvailableTables] = useState<string[]>([])
  const [fetchingTables, setFetchingTables] = useState(false)

  // Saved Pipeline state
  const [savedQueries, setSavedQueries] = useState<any[]>([])
  const [saveQueryModalOpen, setSaveQueryModalOpen] = useState(false)
  const [newQueryName, setNewQueryName] = useState('')
  const [autoSyncInterval, setAutoSyncInterval] = useState('')
  const [savingQuery, setSavingQuery] = useState(false)
  const [selectedQueryId, setSelectedQueryId] = useState<string>('')
  const [watermarkColumn, setWatermarkColumn] = useState('')
  const [columnMappings, setColumnMappings] = useState<ColumnMapping[]>([])
  const [syncStrategy, setSyncStrategy] = useState<
    'upsert' | 'hardSync' | 'incremental' | 'append'
  >('upsert')
  const [primaryKey, setPrimaryKey] = useState('')

  const executeRef = useRef<() => void>(() => {})

  const applyMappingsAndTransformations = (rows: any[], mappings: ColumnMapping[]) => {
    if (!mappings || mappings.length === 0) return rows

    return rows.map((row) => {
      const newRow: any = {}
      mappings.forEach((mapping) => {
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

  const fetchSettingsAndTables = useCallback(async () => {
    const settings = await window.api?.getSettings()
    if (settings?.supabaseConfig?.defaultTable) {
      setTargetTable((prev) => prev || settings.supabaseConfig.defaultTable)
    }
    if (settings?.savedQueries) {
      setSavedQueries(settings.savedQueries)
    }

    if (settings?.supabaseConfig?.url && settings?.supabaseConfig?.key) {
      setFetchingTables(true)
      try {
        const tables = await window.api?.fetchSupabaseTables?.()
        if (tables && Array.isArray(tables)) {
          setAvailableTables(tables)
        }
      } catch (err) {
        console.error('Failed to fetch table list from Supabase:', err)
      } finally {
        setFetchingTables(false)
      }
    }
    return settings
  }, [])

  useEffect(() => {
    fetchSettingsAndTables()
  }, [fetchSettingsAndTables])

  useEffect(() => {
    if (syncModalOpen) {
      fetchSettingsAndTables()
    }
  }, [syncModalOpen, fetchSettingsAndTables])

  const applyLoadedQuery = useCallback((sq: any, silent = false) => {
    if (!sq) return
    setSelectedQueryId(sq.id)
    setQuery(sq.query || '')
    setTargetTable(sq.targetTable || '')
    setAutoSyncInterval(sq.autoSyncInterval ? String(sq.autoSyncInterval) : '')
    setWatermarkColumn(sq.watermarkColumn || '')
    setColumnMappings(sq.columnMappings || [])
    setSyncStrategy(sq.syncStrategy || 'upsert')
    setPrimaryKey(sq.primaryKey || '')
    setNewQueryName(sq.name || '')
    if (!silent) {
      toast.success(`Pipeline geladen: "${sq.name}"`)
    }
  }, [])

  const handleResetNewQuery = useCallback(() => {
    setSelectedQueryId('')
    setNewQueryName('')
    setQuery(DEFAULT_SQL)
    setAutoSyncInterval('')
    setWatermarkColumn('')
    setColumnMappings([])
    setSyncStrategy('upsert')
    setPrimaryKey('')
    setResults([])
    setColumns([])
    setSelectedRows(new Set())
    setIsAllSelected(false)
    setResultFilter('')
  }, [])

  // Handle cross-view navigation requests from PipelinesOverview
  useEffect(() => {
    if (!studioRequest) return

    let cancelled = false
    const processRequest = async () => {
      if (studioRequest.resetNew) {
        handleResetNewQuery()
        onConsumeStudioRequest?.()
        return
      }
      if (studioRequest.queryId) {
        let list = savedQueries
        if (list.length === 0) {
          const settings = await window.api?.getSettings()
          list = settings?.savedQueries || []
          if (!cancelled) setSavedQueries(list)
        }
        const sq = list.find((q: any) => q.id === studioRequest.queryId)
        if (sq && !cancelled) {
          applyLoadedQuery(sq, true)
          if (studioRequest.openConfigModal) {
            setSaveQueryModalOpen(true)
          } else {
            toast.info(`Pipeline "${sq.name}" geopend in Query Studio`)
          }
        }
        if (!cancelled) onConsumeStudioRequest?.()
      }
    }

    processRequest()
    return () => {
      cancelled = true
    }
  }, [studioRequest, savedQueries, applyLoadedQuery, handleResetNewQuery, onConsumeStudioRequest])

  const handleExecute = async () => {
    if (!query.trim()) return

    setLoading(true)
    try {
      const response = await window.api?.queryDb(query)
      if (response?.success && response.results) {
        setResults(response.results)
        const metaCols = response.columnMeta || []
        const metaTypeMap = new Map(metaCols.map((mc) => [mc.name, mc.type]))

        const newColumns =
          response.results.length > 0
            ? Object.keys(response.results[0])
            : metaCols.map((mc) => mc.name)

        if (newColumns.length > 0) {
          setColumns(newColumns)

          setPrimaryKey((currentPk) => {
            if (currentPk) return currentPk
            const possiblePrimaryKeys = newColumns.filter(
              (c) =>
                c.toLowerCase() === 'id' ||
                c.toLowerCase() === 'syncid' ||
                c.toLowerCase().endsWith('id') ||
                c.toLowerCase() === 'uuid' ||
                c.toLowerCase() === 'key'
            )
            const exactSyncId = possiblePrimaryKeys.find((c) => c.toLowerCase() === 'syncid')
            if (exactSyncId) return exactSyncId
            const exactId = possiblePrimaryKeys.find((c) => c.toLowerCase() === 'id')
            if (exactId) return exactId
            if (possiblePrimaryKeys.length > 0) return possiblePrimaryKeys[0]
            return currentPk
          })

          const sampleData = response.results.slice(0, 100)
          const getInferredType = (key: string): any => {
            let value: any = null
            for (const row of sampleData) {
              if (row[key] !== null && row[key] !== undefined) {
                value = row[key]
                break
              }
            }
            if (value === null) {
              const metaType = metaTypeMap.get(key)
              if (metaType === 'float') return 'number'
              if (metaType) return metaType
              return 'string'
            }
            if (
              value instanceof Date ||
              Object.prototype.toString.call(value) === '[object Date]'
            ) {
              return 'date'
            }
            const type = typeof value
            if (type === 'string') {
              const strVal = String(value)
              const isIsoDate =
                /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?$/.test(
                  strVal
                ) ||
                /^\d{4}-\d{2}-\d{2}$/.test(strVal) ||
                (!isNaN(Date.parse(strVal)) && (strVal.includes('GMT') || strVal.includes('UTC')))
              if (isIsoDate) return 'date'
              const isUuid =
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(strVal)
              if (isUuid) return 'uuid'
              return 'string'
            }
            if (type === 'number') return 'number'
            if (type === 'boolean') return 'boolean'
            return 'string'
          }

          setColumnMappings((prevMappings) => {
            const existingTargetMap = new Map(prevMappings.map((m) => [m.sourceColumn, m]))
            return newColumns.map((c) => {
              if (existingTargetMap.has(c)) {
                return existingTargetMap.get(c)!
              }
              return {
                sourceColumn: c,
                targetColumn: c,
                transformation: 'none',
                targetType: getInferredType(c)
              }
            })
          })
        } else {
          setColumns([])
          setColumnMappings([])
        }
        setSelectedRows(new Set())
        setIsAllSelected(response.results.length > 0)
        toast.success(
          `Query uitgevoerd: ${response.results.length.toLocaleString('nl-NL')} rijen opgehaald.`
        )
      } else {
        toast.error(`Query mislukt: ${response?.error || 'Onbekende SQL-fout'}`)
      }
    } catch (error: any) {
      toast.error(`Query mislukt: ${error.message}`)
    } finally {
      setLoading(false)
    }
  }

  executeRef.current = handleExecute

  const toggleAllRows = (checked: boolean) => {
    setIsAllSelected(checked)
    setSelectedRows(new Set())
  }

  const toggleRow = (index: number) => {
    let newSelected = new Set(selectedRows)
    if (isAllSelected) {
      setIsAllSelected(false)
      newSelected = new Set(results.map((_, i) => i))
    }
    if (newSelected.has(index)) {
      newSelected.delete(index)
    } else {
      newSelected.add(index)
    }
    setSelectedRows(newSelected)
  }

  const handleSync = async () => {
    if (!targetTable.trim()) {
      toast.error('Geef een doeltabel in Supabase op')
      return
    }

    const startedAt = Date.now()
    setSyncing(true)
    try {
      const settings = await window.api?.getSettings()
      const sbConfig = settings?.supabaseConfig

      if (!sbConfig?.url || !sbConfig?.key) {
        toast.error('Supabase-gegevens ontbreken. Stel deze eerst in bij Instellingen.')
        setSyncing(false)
        return
      }

      const supabase = createClient(sbConfig.url, sbConfig.key)

      let rowsToSync: any[] = []
      if (isAllSelected) {
        rowsToSync = [...results]
      } else {
        rowsToSync = Array.from(selectedRows).map((index) => results[index])
      }

      let targetPrimaryKey = primaryKey

      if (columnMappings.length > 0) {
        const validMappings = columnMappings.filter((m) => m.targetColumn.trim() !== '')
        rowsToSync = applyMappingsAndTransformations(rowsToSync, validMappings)

        if (targetPrimaryKey) {
          const pksCleaned = targetPrimaryKey
            .split(',')
            .map((p) => p.trim())
            .filter((p) => p)
          targetPrimaryKey = pksCleaned
            .map((pk) => {
              const mapping = validMappings.find((m) => m.sourceColumn === pk && m.targetColumn)
              return mapping ? mapping.targetColumn : pk
            })
            .join(',')
        }
      }

      // Normalize European DD-MM-YYYY date strings to ISO YYYY-MM-DD
      const euDateRegex = /^(\d{2})-(\d{2})-(\d{4})(?:[ T](\d{2}:\d{2}(?::\d{2})?))?$/
      rowsToSync = rowsToSync.map((row: any) => {
        if (!row || typeof row !== 'object') return row
        const next: any = {}
        for (const key of Object.keys(row)) {
          const val = row[key]
          if (typeof val === 'string') {
            const m = val.trim().match(euDateRegex)
            if (
              m &&
              Number(m[1]) >= 1 &&
              Number(m[1]) <= 31 &&
              Number(m[2]) >= 1 &&
              Number(m[2]) <= 12
            ) {
              next[key] = m[4] ? `${m[3]}-${m[2]}-${m[1]}T${m[4]}` : `${m[3]}-${m[2]}-${m[1]}`
              continue
            }
          }
          next[key] = val
        }
        return next
      })

      const isNewTable = !availableTables.includes(targetTable)

      const getInferredType = (key: string, sampleData: any[]) => {
        let value: any = null
        for (const row of sampleData) {
          if (row[key] !== null && row[key] !== undefined) {
            value = row[key]
            break
          }
        }
        if (value === null) return 'string'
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
          const isUuid =
            /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(strVal)
          if (isUuid) return 'uuid'
          return 'string'
        }
        if (type === 'number') return 'float'
        return type
      }

      const inferredColumns =
        rowsToSync.length > 0
          ? Object.keys(rowsToSync[0]).map((key) => {
              const mapping = columnMappings.find(
                (m) => m.targetColumn === key || m.sourceColumn === key
              )
              let finalType = getInferredType(key, rowsToSync.slice(0, 100))
              if (mapping?.targetType && mapping.targetType !== 'auto') {
                finalType = mapping.targetType
              }
              return { name: key, type: finalType }
            })
          : columnMappings
              .filter((m) => m.targetColumn.trim() !== '')
              .map((m) => ({
                name: m.targetColumn.trim(),
                type: m.targetType && m.targetType !== 'auto' ? m.targetType : 'string'
              }))

      if (inferredColumns.length > 0 && isNewTable) {
        toast.info(
          `Tabel "${targetTable}" bestaat nog niet in Supabase — wordt automatisch aangemaakt...`
        )
        const createResult = await window.api?.createTable({
          connectionString: sbConfig.connectionString,
          tableName: targetTable,
          columns: inferredColumns,
          primaryKey: targetPrimaryKey
        })

        if (!createResult?.success) {
          toast.error(
            `Kon tabel "${targetTable}" niet automatisch aanmaken/verifiëren: ${createResult?.error}`
          )
          setSyncing(false)
          return
        }

        setAvailableTables((prev) => (prev.includes(targetTable) ? prev : [...prev, targetTable]))
      }

      const BATCH_SIZE = 1000
      let syncedCount = 0
      const pkColumnsList = targetPrimaryKey
        ? targetPrimaryKey
            .split(',')
            .map((p) => p.trim())
            .filter((p) => p)
        : []

      for (let i = 0; i < rowsToSync.length; i += BATCH_SIZE) {
        const rawChunk = rowsToSync.slice(i, i + BATCH_SIZE)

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
        if (syncStrategy === 'append') {
          upsertOptions.ignoreDuplicates = true
        }

        let attempt = 0
        let lastErr: any = null
        let batchSuccess = false

        while (attempt < 3 && !batchSuccess) {
          attempt++
          try {
            const { error } = await supabase.from(targetTable).upsert(chunk, upsertOptions)
            if (error) {
              lastErr = error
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
                await window.api?.createTable({
                  connectionString: sbConfig.connectionString,
                  tableName: targetTable,
                  columns: inferredColumns,
                  primaryKey: targetPrimaryKey
                })
              }
              if (attempt < 3) await new Promise((r) => setTimeout(r, 1000 * attempt))
            } else {
              batchSuccess = true
            }
          } catch (err: any) {
            lastErr = err
            if (attempt < 3) await new Promise((r) => setTimeout(r, 1000 * attempt))
          }
        }

        if (!batchSuccess) {
          const errDetails =
            lastErr?.message ||
            lastErr?.details ||
            lastErr?.hint ||
            (typeof lastErr === 'object' ? JSON.stringify(lastErr) : String(lastErr))
          throw new Error(`Batchfout na 3 pogingen: ${errDetails}`)
        }
        syncedCount += rawChunk.length
      }

      const durationMs = Date.now() - startedAt
      await window.api?.addLog({
        queryId: selectedQueryId || undefined,
        name: newQueryName || 'Handmatige Studio Sync',
        targetTable,
        status: 'success',
        rowsSynced: syncedCount,
        durationMs,
        trigger: 'manual',
        message: `${syncedCount.toLocaleString('nl-NL')} rijen handmatig gesynchroniseerd vanuit Query Studio.`
      })

      toast.success(
        `${syncedCount.toLocaleString('nl-NL')} rijen gesynchroniseerd naar Supabase-tabel "${targetTable}".`
      )
      setSyncModalOpen(false)
    } catch (error: any) {
      const durationMs = Date.now() - startedAt
      await window.api?.addLog({
        queryId: selectedQueryId || undefined,
        name: newQueryName || 'Handmatige Studio Sync',
        targetTable,
        status: 'error',
        rowsSynced: 0,
        durationMs,
        trigger: 'manual',
        message: error.message || 'Onbekende synchronisatiefout'
      })
      toast.error(`Synchronisatie mislukt: ${error.message}`)
    } finally {
      setSyncing(false)
    }
  }

  const handleSaveQuery = async () => {
    if (!newQueryName.trim()) {
      toast.error('Geef een naam op voor deze pipeline')
      return
    }
    if (!targetTable.trim()) {
      toast.error('Geef een doeltabel in Supabase op')
      return
    }
    if (syncStrategy === 'incremental' && !watermarkColumn.trim()) {
      toast.error('Selecteer een watermark-kolom voor incrementele synchronisatie')
      return
    }
    if (syncStrategy === 'hardSync' && !primaryKey.trim()) {
      toast.error('Een Primary Key is verplicht bij Hard Sync om rijen veilig te vergelijken')
      return
    }

    setSavingQuery(true)
    try {
      const settings = await window.api?.getSettings()
      const currentSaved = settings.savedQueries || []
      const updatedQueries = [...currentSaved]

      const existingIndex = updatedQueries.findIndex(
        (q: any) =>
          (selectedQueryId && q.id === selectedQueryId) ||
          q.name.toLowerCase() === newQueryName.trim().toLowerCase()
      )

      const autoSyncVal = autoSyncInterval ? parseFloat(autoSyncInterval) : 0
      const cleanedMappings = columnMappings.filter((m) => m.targetColumn.trim() !== '')
      const effectiveWatermark = syncStrategy === 'incremental' ? watermarkColumn.trim() : ''

      let savedId = selectedQueryId
      if (existingIndex >= 0) {
        savedId = updatedQueries[existingIndex].id
        updatedQueries[existingIndex] = {
          ...updatedQueries[existingIndex],
          name: newQueryName.trim(),
          query,
          targetTable: targetTable.trim(),
          autoSyncInterval: autoSyncVal,
          watermarkColumn: effectiveWatermark,
          lastWatermarkValue:
            syncStrategy === 'incremental' &&
            updatedQueries[existingIndex].watermarkColumn === effectiveWatermark
              ? updatedQueries[existingIndex].lastWatermarkValue
              : null,
          columnMappings: cleanedMappings,
          syncStrategy,
          primaryKey: primaryKey.trim()
        }
      } else {
        savedId = Date.now().toString()
        updatedQueries.push({
          id: savedId,
          name: newQueryName.trim(),
          query,
          targetTable: targetTable.trim(),
          autoSyncInterval: autoSyncVal,
          watermarkColumn: effectiveWatermark,
          lastWatermarkValue: null,
          columnMappings: cleanedMappings,
          syncStrategy,
          primaryKey: primaryKey.trim()
        })
      }

      const updatedSettings = {
        ...settings,
        savedQueries: updatedQueries
      }

      await window.api?.saveSettings(updatedSettings)
      setSavedQueries(updatedQueries)
      setSelectedQueryId(savedId)
      setWatermarkColumn(effectiveWatermark)

      // Auto-create missing Supabase table right away if possible
      const cleanTarget = targetTable.trim()
      if (cleanTarget && !availableTables.includes(cleanTarget)) {
        let colsToCreate: { name: string; type: string }[] = cleanedMappings.map((m) => ({
          name: m.targetColumn.trim(),
          type: m.targetType && m.targetType !== 'auto' ? m.targetType : 'string'
        }))

        if (colsToCreate.length === 0 && query.trim()) {
          const qRes = await window.api?.queryDb(query)
          if (qRes?.success) {
            const rows = qRes.results || []
            const meta = qRes.columnMeta || []
            if (rows.length > 0) {
              colsToCreate = Object.keys(rows[0]).map((k) => ({ name: k, type: 'string' }))
            } else if (meta.length > 0) {
              colsToCreate = meta
            }
          }
        }

        if (colsToCreate.length > 0) {
          toast.info(`Tabel "${cleanTarget}" wordt automatisch aangemaakt in Supabase...`)
          const createRes = await window.api?.createTable({
            connectionString: settings?.supabaseConfig?.connectionString,
            tableName: cleanTarget,
            columns: colsToCreate,
            primaryKey: primaryKey.trim()
          })
          if (createRes?.success) {
            setAvailableTables((prev) => (prev.includes(cleanTarget) ? prev : [...prev, cleanTarget]))
            toast.success(`Tabel "${cleanTarget}" is aangemaakt in Supabase.`)
          } else {
            toast.warning(
              `Pipeline opgeslagen; tabel "${cleanTarget}" wordt aangemaakt bij de eerste sync (${createRes?.error}).`
            )
          }
        }
      }

      toast.success(`Pipeline "${newQueryName.trim()}" opgeslagen en gesynchroniseerd met cloud.`)
      setSaveQueryModalOpen(false)
    } catch (error: any) {
      toast.error(`Opslaan mislukt: ${error.message}`)
    } finally {
      setSavingQuery(false)
    }
  }

  const handleLoadQuery = (id: string) => {
    if (!id) return
    const sq = savedQueries.find((q) => q.id === id)
    if (sq) {
      applyLoadedQuery(sq)
    }
  }

  const handleDryRun = async () => {
    if (!query.trim()) return
    if (!targetTable.trim()) {
      toast.error('Selecteer eerst een doeltabel (bijv. via "Pipeline opslaan") voor Dry Run')
      return
    }

    setDryRunning(true)
    try {
      toast.info(`Dry Run controle gestart tegen tabel "${targetTable}"...`)
      const response = await window.api?.queryDb(query)
      if (!response?.success) {
        toast.error(`Dry Run SQL-fout: ${response?.error}`)
        return
      }

      const rows = response.results || []
      if (rows.length === 0) {
        toast.info('Dry Run geslaagd: SQL-query is geldig en gaf 0 rijen terug.')
        return
      }

      const settings = await window.api?.getSettings()
      const sbConfig = settings?.supabaseConfig
      if (!sbConfig?.url || !sbConfig?.key) {
        toast.error('Supabase-gegevens zijn nog niet ingesteld.')
        return
      }

      const supabase = createClient(sbConfig.url, sbConfig.key)
      const { data: existingSample, error: sbError } = await supabase
        .from(targetTable)
        .select('*')
        .limit(1)

      if (sbError) {
        const cols =
          rows.length > 0
            ? Object.keys(rows[0]).map((k) => {
                const m = columnMappings.find(
                  (cm) => cm.targetColumn === k || cm.sourceColumn === k
                )
                return {
                  name: m?.targetColumn || k,
                  type: m?.targetType && m.targetType !== 'auto' ? m.targetType : 'string'
                }
              })
            : response.columnMeta || []

        if (cols.length > 0) {
          toast.info(
            `Tabel "${targetTable}" bestaat nog niet in Supabase — wordt nu voorbereid...`
          )
          const createRes = await window.api?.createTable({
            connectionString: sbConfig.connectionString,
            tableName: targetTable,
            columns: cols,
            primaryKey
          })
          if (createRes?.success) {
            setAvailableTables((prev) =>
              prev.includes(targetTable) ? prev : [...prev, targetTable]
            )
            toast.success(
              `Tabel "${targetTable}" is aangemaakt en gereed voor ${rows.length.toLocaleString('nl-NL')} rijen!`,
              { duration: 6000 }
            )
            return
          }
        }
        toast.warning(
          `Tabelcontrole "${targetTable}": ${sbError.message}. Tabel wordt automatisch aangemaakt tijdens het synchroniseren.`
        )
        return
      }

      const queryColumns = Object.keys(rows[0])
      const targetColumns =
        existingSample && existingSample.length > 0 ? Object.keys(existingSample[0]) : []
      const missingInTarget = queryColumns.filter(
        (c) => targetColumns.length > 0 && !targetColumns.includes(c) && c !== 'SyncID'
      )

      if (missingInTarget.length > 0) {
        toast.warning(
          `Dry Run voltooid: ${rows.length.toLocaleString('nl-NL')} rijen. Let op: kolommen [${missingInTarget.join(', ')}] bestaan nog niet in "${targetTable}".`,
          { duration: 7000 }
        )
      } else {
        toast.success(
          `Dry Run geslaagd! ${rows.length.toLocaleString('nl-NL')} rijen gevalideerd voor "${targetTable}". Schema is compatibel; er is geen data gewijzigd.`,
          { duration: 6000 }
        )
      }
    } catch (err: any) {
      toast.error(`Dry Run mislukt: ${err.message}`)
    } finally {
      setDryRunning(false)
    }
  }

  // Filtered preview rows (up to 500 displayed for crisp UI speed; debounced 200ms)
  const filteredPreviewRows = useMemo(() => {
    const q = debouncedResultFilter.trim().toLowerCase()
    if (!q) {
      return results.slice(0, 500).map((row, originalIndex) => ({ row, originalIndex }))
    }
    const matched: Array<{ row: any; originalIndex: number }> = []
    for (let i = 0; i < results.length && matched.length < 500; i++) {
      const row = results[i]
      for (let c = 0; c < columns.length; c++) {
        const val = row[columns[c]]
        if (val !== null && val !== undefined && String(val).toLowerCase().includes(q)) {
          matched.push({ row, originalIndex: i })
          break
        }
      }
    }
    return matched
  }, [results, columns, debouncedResultFilter])

  const selectedCount = isAllSelected ? results.length : selectedRows.size
  const editorHeightClass =
    editorSize === 'compact' ? 'h-40' : editorSize === 'expanded' ? 'h-88' : 'h-56'

  return (
    <div className="h-full flex flex-col gap-4 min-h-0">
      {/* Studio Top Bar */}
      <div className="bg-white border border-slate-200/90 rounded-xl px-5 py-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#004B86] text-white flex items-center justify-center shrink-0 shadow-2xs">
            <Database className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-slate-900 leading-tight">SQL Query Studio</h2>
              {newQueryName ? (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#eaf3fb] text-[#004B86] border border-[#c8dff3]">
                  Pipeline: {newQueryName}
                </span>
              ) : (
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                  Nieuwe query
                </span>
              )}
              {targetTable && (
                <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                  ➔ {targetTable}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Schrijf en test T-SQL queries op MS SQL Server en configureer Supabase-pipelines
            </p>
          </div>
        </div>

        {/* Studio Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          {savedQueries.length > 0 && (
            <Select
              value={selectedQueryId || undefined}
              onValueChange={(val) => {
                setSelectedQueryId(val)
                handleLoadQuery(val)
              }}
            >
              <SelectTrigger className="h-9 w-52 bg-slate-50 border-slate-200 text-slate-800 text-xs font-medium">
                <SelectValue placeholder="Bestaande pipeline laden..." />
              </SelectTrigger>
              <SelectContent className="bg-white border-slate-200 text-slate-800">
                {savedQueries.map((sq) => (
                  <SelectItem key={sq.id} value={sq.id} className="cursor-pointer text-xs">
                    {sq.name} ({sq.targetTable})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleResetNewQuery}
            className="h-9 border-slate-200 text-slate-700 hover:bg-slate-50 gap-1.5"
            title="Editor leegmaken voor een nieuwe pipeline"
          >
            <FilePlus2 className="w-4 h-4 text-slate-500" />
            Nieuw
          </Button>

          {onNavigateToPipelines && (
            <Button
              variant="outline"
              size="sm"
              onClick={onNavigateToPipelines}
              className="h-9 border-slate-200 text-slate-700 hover:bg-slate-50 gap-1.5"
            >
              <Layers className="w-4 h-4 text-[#004B86]" />
              Pipelines
            </Button>
          )}

          <div className="h-6 w-px bg-slate-200 hidden sm:block" />

          <Button
            variant="outline"
            size="sm"
            onClick={handleDryRun}
            disabled={dryRunning || loading}
            className="h-9 border-[#62B5E5] bg-[#eaf3fb]/60 text-[#004B86] hover:bg-[#eaf3fb] gap-1.5"
            title="Controleer SQL en doeltabel zonder data weg te schrijven"
          >
            <ShieldCheck className={`w-4 h-4 ${dryRunning ? 'animate-spin' : ''}`} />
            Dry Run
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setSaveQueryModalOpen(true)}
            className="h-9 border-[#004B86]/30 text-[#004B86] hover:bg-[#eaf3fb] gap-1.5 font-semibold"
          >
            <Save className="w-4 h-4" />
            Pipeline opslaan
          </Button>

          <Button
            size="sm"
            onClick={handleExecute}
            disabled={loading}
            className="h-9 bg-[#004B86] hover:bg-[#003B6D] text-white gap-1.5 px-4 shadow-2xs"
          >
            <Play className={`w-3.5 h-3.5 fill-current ${loading ? 'animate-pulse' : ''}`} />
            {loading ? 'Uitvoeren...' : 'Uitvoeren'}
          </Button>

          <Button
            size="sm"
            onClick={() => setSyncModalOpen(true)}
            disabled={selectedCount === 0}
            className="h-9 bg-[#F26B43] hover:bg-[#e05b33] text-white gap-1.5 px-3.5 shadow-2xs"
          >
            <UploadCloud className="w-4 h-4" />
            Sync selectie ({selectedCount.toLocaleString('nl-NL')})
          </Button>
        </div>
      </div>

      {/* SQL Editor Card */}
      <div className="bg-white border border-slate-200/90 rounded-xl overflow-hidden shadow-2xs shrink-0 flex flex-col">
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200/80 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-slate-600 font-medium">
            <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-[#004B86]/10 text-[#004B86]">
              T-SQL
            </span>
            <span>MS SQL Query Editor</span>
            <span className="text-slate-300">•</span>
            <span className="text-slate-400">Druk op Ctrl+Enter om direct uit te voeren</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setEditorSize((s) =>
                  s === 'compact' ? 'normal' : s === 'normal' ? 'expanded' : 'compact'
                )
              }
              className="px-2 py-1 rounded text-xs text-slate-600 hover:bg-slate-200/60 inline-flex items-center gap-1 cursor-pointer"
              title="Hoogte van de SQL-editor aanpassen"
            >
              {editorSize === 'expanded' ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" /> Compact
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />{' '}
                  {editorSize === 'compact' ? 'Standaard' : 'Groter'}
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setEditorDark((d) => !d)}
              className="px-2 py-1 rounded text-xs text-slate-600 hover:bg-slate-200/60 inline-flex items-center gap-1 cursor-pointer"
              title="Schakel tussen licht en donker editor-thema"
            >
              {editorDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              {editorDark ? 'Licht' : 'Donker'}
            </button>
          </div>
        </div>

        <div className={`${editorHeightClass} w-full transition-all duration-200`}>
          <Editor
            height="100%"
            defaultLanguage="sql"
            theme={editorDark ? 'vs-dark' : 'vs'}
            value={query}
            onChange={(value) => setQuery(value || '')}
            onMount={(editor, monaco) => {
              editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
                executeRef.current()
              })
            }}
            options={{
              minimap: { enabled: false },
              fontSize: 13,
              fontFamily: "'JetBrains Mono', Consolas, monospace",
              wordWrap: 'on',
              scrollBeyondLastLine: false,
              lineNumbersMinChars: 3,
              padding: { top: 12, bottom: 12 }
            }}
          />
        </div>
      </div>

      {/* Results Preview Table Card */}
      <div className="flex-1 bg-white border border-slate-200/90 rounded-xl shadow-2xs overflow-hidden flex flex-col min-h-[200px]">
        {/* Results Header Bar */}
        <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 text-xs">
            <Columns3 className="w-4 h-4 text-[#004B86]" />
            <span className="font-bold text-slate-800">Queryresultaten</span>
            {results.length > 0 && (
              <>
                <span className="px-2 py-0.5 rounded-full bg-[#eaf3fb] text-[#004B86] font-semibold tabular-nums">
                  {results.length.toLocaleString('nl-NL')} rijen
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium tabular-nums">
                  {columns.length} kolommen
                </span>
                {results.length > 500 && (
                  <span className="text-slate-500">
                    (weergave beperkt tot eerste 500 rijen — sync verwerkt alle{' '}
                    {selectedCount.toLocaleString('nl-NL')} geselecteerde rijen)
                  </span>
                )}
              </>
            )}
          </div>

          {results.length > 0 && (
            <div className="relative w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={resultFilter}
                onChange={(e) => setResultFilter(e.target.value)}
                placeholder="Zoek in voorbeeldresultaten..."
                className="h-8 pl-8 text-xs bg-white border-slate-200"
              />
            </div>
          )}
        </div>

        {results.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-2 p-6">
            <div className="w-11 h-11 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
              <Database className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-slate-600">Nog geen queryresultaten geladen</p>
            <p className="text-xs text-slate-400">
              Klik op &ldquo;Uitvoeren&rdquo; of druk op Ctrl+Enter om gegevens uit MS SQL Server te bekijken.
            </p>
          </div>
        ) : (
          <ScrollArea className="flex-1 min-h-0">
            <Table>
              <TableHeader className="bg-slate-50 sticky top-0 z-10 shadow-[0_1px_0_0_#e2e8f0]">
                <TableRow className="border-slate-200 hover:bg-transparent">
                  <TableHead className="w-11 text-center border-r border-slate-200 bg-slate-50">
                    <Checkbox
                      checked={isAllSelected}
                      onCheckedChange={(checked) => toggleAllRows(Boolean(checked))}
                    />
                  </TableHead>
                  <TableHead className="w-12 text-right text-[11px] font-mono text-slate-400 border-r border-slate-200 bg-slate-50">
                    #
                  </TableHead>
                  {columns.map((col) => (
                    <TableHead
                      key={col}
                      className="text-slate-700 font-semibold text-xs whitespace-nowrap px-3 bg-slate-50"
                    >
                      {col}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPreviewRows.map(({ row, originalIndex }) => {
                  const isSelected = isAllSelected || selectedRows.has(originalIndex)
                  return (
                    <TableRow
                      key={originalIndex}
                      className={`border-slate-100 hover:bg-[#f4f9fe] transition-colors ${
                        isSelected ? 'bg-[#eaf3fb]/45' : ''
                      }`}
                    >
                      <TableCell className="text-center border-r border-slate-100 py-1.5">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => toggleRow(originalIndex)}
                        />
                      </TableCell>
                      <TableCell className="text-right text-[11px] font-mono text-slate-400 border-r border-slate-100 py-1.5 tabular-nums">
                        {originalIndex + 1}
                      </TableCell>
                      {columns.map((col) => {
                        const cellVal = row[col]
                        return (
                          <TableCell
                            key={`${originalIndex}-${col}`}
                            className="text-slate-700 text-xs whitespace-nowrap max-w-xs truncate px-3 py-1.5"
                            title={cellVal === null || cellVal === undefined ? 'NULL' : String(cellVal)}
                          >
                            {cellVal === null || cellVal === undefined ? (
                              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-400">
                                NULL
                              </span>
                            ) : (
                              String(cellVal)
                            )}
                          </TableCell>
                        )
                      })}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </ScrollArea>
        )}
      </div>

      {/* Manual Sync Selected Rows Modal */}
      <Dialog open={syncModalOpen} onOpenChange={setSyncModalOpen}>
        <DialogContent className="sm:max-w-[460px] bg-white text-slate-800 border-slate-200">
          <DialogHeader>
            <DialogTitle className="text-slate-900">Selectie synchroniseren naar Supabase</DialogTitle>
            <DialogDescription className="text-slate-500">
              Synchroniseer{' '}
              <strong className="text-slate-800">{selectedCount.toLocaleString('nl-NL')}</strong>{' '}
              geselecteerde rijen naar een Supabase-tabel. Bestaande rijen op de Primary Key worden
              bijgewerkt.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-3">
            <div className="space-y-2">
              <Label htmlFor="targetTable" className="text-slate-700 font-semibold">
                Doeltabel in Supabase
                {fetchingTables && (
                  <span className="ml-2 text-xs font-normal text-[#004B86]">
                    Tabellen ophalen...
                  </span>
                )}
              </Label>

              {availableTables.length > 0 ? (
                <div className="space-y-2.5">
                  <Select
                    value={availableTables.includes(targetTable) ? targetTable : 'none'}
                    onValueChange={(val) => setTargetTable(val === 'none' ? '' : val)}
                  >
                    <SelectTrigger className="bg-white border-slate-200 text-slate-800 h-10">
                      <SelectValue placeholder="Kies een bestaande tabel..." />
                    </SelectTrigger>
                    <SelectContent className="bg-white border-slate-200 text-slate-800 max-h-64">
                      <SelectItem value="none" className="text-slate-400">
                        -- Handmatig nieuwe tabelnaam invoeren --
                      </SelectItem>
                      {availableTables.map((t) => (
                        <SelectItem key={t} value={t} className="cursor-pointer font-mono text-xs">
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-400 font-medium shrink-0">OF</span>
                    <Input
                      id="targetTableCustom"
                      value={targetTable}
                      onChange={(e) => setTargetTable(e.target.value)}
                      placeholder="Typ een nieuwe tabelnaam voor automatische aanmaak..."
                      className="bg-white border-slate-200 text-slate-800 font-mono text-xs"
                    />
                  </div>
                </div>
              ) : (
                <Input
                  id="targetTable"
                  value={targetTable}
                  onChange={(e) => setTargetTable(e.target.value)}
                  placeholder="bijv. Voorraad of Productie"
                  className="bg-white border-slate-200 text-slate-800 font-mono"
                />
              )}

              {targetTable.trim() && !availableTables.includes(targetTable.trim()) && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>
                    Nieuwe tabel <strong>&ldquo;{targetTable.trim()}&rdquo;</strong> bestaat nog niet
                    in Supabase en wordt automatisch aangemaakt op basis van de kolomtypen.
                  </span>
                </div>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setSyncModalOpen(false)}
              className="border-slate-200 text-slate-700"
            >
              Annuleren
            </Button>
            <Button
              onClick={handleSync}
              disabled={syncing || !targetTable.trim()}
              className="bg-[#004B86] hover:bg-[#003B6D] text-white gap-1.5"
            >
              {syncing ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" /> Synchroniseren...
                </>
              ) : (
                <>
                  <UploadCloud className="w-4 h-4" /> Start Synchronisatie
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Save & Configure Pipeline Modal */}
      <Dialog open={saveQueryModalOpen} onOpenChange={setSaveQueryModalOpen}>
        <DialogContent className="sm:max-w-[760px] bg-white text-slate-800 border-slate-200 max-h-[90vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-slate-900">
              Pipeline opslaan &amp; configureren
            </DialogTitle>
            <DialogDescription className="text-slate-500">
              Stel de naam, doeltabel, synchronisatiestrategie en kolom-mapping in. Opgeslagen
              pipelines worden automatisch bewaard in de cloud zodat ze behouden blijven bij updates.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-5 py-3 overflow-y-auto pr-2">
            {/* Section 1: Name & Interval */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="queryName" className="text-slate-700 font-semibold">
                  Pipeline-naam
                </Label>
                <Input
                  id="queryName"
                  value={newQueryName}
                  onChange={(e) => setNewQueryName(e.target.value)}
                  placeholder="bijv. Voorraad of Productie"
                  className="bg-white border-slate-200 text-slate-800"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="autoSyncInterval" className="text-slate-700 font-semibold">
                  Automatisch interval (minuten)
                </Label>
                <div className="flex items-center gap-1.5">
                  <Input
                    id="autoSyncInterval"
                    type="number"
                    min="0"
                    step="1"
                    value={autoSyncInterval}
                    onChange={(e) => setAutoSyncInterval(e.target.value)}
                    placeholder="Leeg = alleen handmatig"
                    className="bg-white border-slate-200 text-slate-800"
                  />
                  {[
                    { label: 'Uit', val: '' },
                    { label: '5m', val: '5' },
                    { label: '15m', val: '15' },
                    { label: '60m', val: '60' }
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setAutoSyncInterval(preset.val)}
                      className={`h-9 px-2.5 rounded-md text-xs font-medium border transition-colors shrink-0 cursor-pointer ${
                        autoSyncInterval === preset.val
                          ? 'bg-[#004B86] border-[#004B86] text-white'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Section 2: Target Table */}
            <div className="space-y-2 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between">
                <Label htmlFor="saveTargetTable" className="text-slate-700 font-semibold">
                  Doeltabel in Supabase
                </Label>
                {targetTable && (
                  <span className="text-xs text-[#004B86] font-mono font-semibold">
                    Doel: {targetTable}
                  </span>
                )}
              </div>

              {newQueryName.trim() &&
                targetTable.trim() &&
                newQueryName.trim().toLowerCase() !== targetTable.trim().toLowerCase() && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">Afwijkende tabelnaam:</span> Pipeline heet{' '}
                        <strong>&ldquo;{newQueryName}&rdquo;</strong> terwijl doeltabel{' '}
                        <strong>&ldquo;{targetTable}&rdquo;</strong> is.
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setTargetTable(newQueryName.trim())}
                      className="h-7 text-xs border-amber-300 bg-white text-amber-900 hover:bg-amber-100 shrink-0"
                    >
                      Zet op &ldquo;{newQueryName.trim()}&rdquo;
                    </Button>
                  </div>
                )}

              {availableTables.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-slate-500">Snel kiezen:</span>
                  {availableTables.slice(0, 10).map((tbl) => (
                    <button
                      key={tbl}
                      type="button"
                      onClick={() => setTargetTable(tbl)}
                      className={`text-[11px] px-2 py-0.5 rounded font-mono border transition-colors cursor-pointer ${
                        targetTable === tbl
                          ? 'bg-[#004B86] border-[#004B86] text-white font-semibold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:border-[#62B5E5]'
                      }`}
                    >
                      {tbl}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {availableTables.length > 0 && (
                  <Select
                    value={availableTables.includes(targetTable) ? targetTable : 'none'}
                    onValueChange={(val) => setTargetTable(val === 'none' ? '' : val)}
                  >
                    <SelectTrigger className="bg-white border-slate-200 text-slate-800 h-9 text-xs">
                      <SelectValue placeholder="Kies bestaande Supabase-tabel..." />
                    </SelectTrigger>
                    <SelectContent className="bg-white border-slate-200 text-slate-800 max-h-60">
                      <SelectItem value="none" className="text-slate-400 text-xs">
                        -- Handmatig tabelnaam invoeren --
                      </SelectItem>
                      {availableTables.map((t) => (
                        <SelectItem key={t} value={t} className="font-mono text-xs cursor-pointer">
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                <Input
                  id="saveTargetTableCustom"
                  value={targetTable}
                  onChange={(e) => setTargetTable(e.target.value)}
                  placeholder="Typ bestaande of nieuwe tabelnaam..."
                  className="bg-white border-slate-200 text-slate-800 font-mono text-xs h-9"
                />
              </div>
            </div>

            {/* Section 3: Sync Strategy, Primary Key & Watermark */}
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <Label className="text-slate-700 font-semibold">
                Synchronisatiestrategie &amp; Sleutelkolommen
              </Label>

              <Select
                value={syncStrategy}
                onValueChange={(val: any) => {
                  setSyncStrategy(val)
                  if (val !== 'incremental') {
                    setWatermarkColumn('')
                  }
                }}
              >
                <SelectTrigger className="bg-white border-slate-200 text-slate-800">
                  <SelectValue placeholder="Kies strategie" />
                </SelectTrigger>
                <SelectContent className="bg-white border-slate-200 text-slate-800">
                  <SelectItem value="upsert">
                    Standaard Upsert — Nieuwe rijen toevoegen &amp; bestaande bijwerken
                  </SelectItem>
                  <SelectItem value="hardSync">
                    Hard Sync — Volledige spiegel (verwijdert rijen die niet meer in MS SQL staan)
                  </SelectItem>
                  <SelectItem value="incremental">
                    Incrementeel — Alleen rijen ophalen nieuwer dan watermark-kolom
                  </SelectItem>
                  <SelectItem value="append">
                    Alleen toevoegen — Bestaande sleutels ongewijzigd laten
                  </SelectItem>
                </SelectContent>
              </Select>

              {/* Primary Key Box */}
              <div
                className={`p-3.5 rounded-lg border space-y-2 ${
                  syncStrategy === 'hardSync'
                    ? 'bg-orange-50/60 border-orange-200'
                    : 'bg-slate-50 border-slate-200'
                }`}
              >
                <Label
                  htmlFor="primaryKey"
                  className={`text-xs font-bold ${
                    syncStrategy === 'hardSync' ? 'text-[#d9532b]' : 'text-slate-700'
                  }`}
                >
                  Primary Key / Unieke Sleutel{' '}
                  {syncStrategy === 'hardSync' ? '(Verplicht bij Hard Sync)' : '(Aanbevolen)'}
                </Label>
                <p className="text-xs text-slate-500">
                  {syncStrategy === 'hardSync' ? (
                    <>
                      Rijen in Supabase waarvan de sleutel niet meer voorkomt in het MS SQL-resultaat
                      worden bij Hard Sync <strong>verwijderd</strong> uit Supabase.
                    </>
                  ) : (
                    <>
                      Unieke kolomnaam (bijv. <code>SyncID</code> of <code>id</code>) om duplicaten te
                      voorkomen bij het bijwerken.
                    </>
                  )}
                </p>

                {columnMappings && columnMappings.length > 0 ? (
                  <div className="space-y-2">
                    {primaryKey &&
                      primaryKey
                        .split(',')
                        .filter((p) => p.trim()).length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {primaryKey.split(',').map((pk) => {
                            const p = pk.trim()
                            if (!p) return null
                            return (
                              <span
                                key={p}
                                className="inline-flex items-center gap-1 bg-white border border-slate-300 text-[#004B86] font-mono text-xs font-semibold px-2.5 py-1 rounded-md"
                              >
                                {p}
                                <XCircle
                                  className="w-3.5 h-3.5 cursor-pointer text-slate-400 hover:text-rose-600"
                                  onClick={() => {
                                    const pks = primaryKey
                                      .split(',')
                                      .map((s) => s.trim())
                                      .filter((s) => s && s !== p)
                                    setPrimaryKey(pks.join(','))
                                  }}
                                />
                              </span>
                            )
                          })}
                        </div>
                      )}

                    <Select
                      value="none"
                      onValueChange={(val: any) => {
                        if (val === 'none') {
                          setPrimaryKey('')
                        } else {
                          const pks = primaryKey
                            ? primaryKey
                                .split(',')
                                .map((s) => s.trim())
                                .filter((s) => s)
                            : []
                          if (!pks.includes(val)) {
                            setPrimaryKey([...pks, val].join(','))
                          }
                        }
                      }}
                    >
                      <SelectTrigger className="bg-white border-slate-200 text-slate-800 h-9 text-xs">
                        <SelectValue placeholder="Kolom toevoegen aan Primary Key..." />
                      </SelectTrigger>
                      <SelectContent className="bg-white border-slate-200 text-slate-800 max-h-60">
                        <SelectItem value="none" className="text-slate-400 italic text-xs">
                          Selectie wissen
                        </SelectItem>
                        {columnMappings.map((m) => {
                          const pks = primaryKey ? primaryKey.split(',').map((s) => s.trim()) : []
                          if (pks.includes(m.sourceColumn)) return null
                          return (
                            <SelectItem
                              key={m.sourceColumn}
                              value={m.sourceColumn}
                              className="text-xs font-mono"
                            >
                              {m.sourceColumn}{' '}
                              {m.targetColumn && m.targetColumn !== m.sourceColumn
                                ? `(➔ ${m.targetColumn})`
                                : ''}
                            </SelectItem>
                          )
                        })}
                      </SelectContent>
                    </Select>
                  </div>
                ) : (
                  <Input
                    id="primaryKey"
                    value={primaryKey}
                    onChange={(e) => setPrimaryKey(e.target.value)}
                    placeholder="bijv. SyncID of id"
                    className="bg-white border-slate-200 text-slate-800 font-mono text-xs"
                  />
                )}
              </div>

              {/* Watermark Column Box (Only when Incremental) */}
              {syncStrategy === 'incremental' && (
                <div className="p-3.5 rounded-lg bg-[#eaf3fb]/60 border border-[#62B5E5] space-y-2">
                  <Label htmlFor="watermarkColumn" className="text-xs font-bold text-[#004B86]">
                    Watermark-kolom (Verplicht voor Incrementeel)
                  </Label>
                  <p className="text-xs text-slate-600">
                    Kies een oplopende kolom (zoals <code>Datum</code>, <code>updated_at</code> of een
                    oplopend <code>ID</code>). Alleen rijen groter dan de laatst gesynchroniseerde waarde
                    worden opgehaald.
                  </p>
                  {columnMappings && columnMappings.length > 0 ? (
                    <Select
                      value={watermarkColumn || 'none'}
                      onValueChange={(val: any) => setWatermarkColumn(val === 'none' ? '' : val)}
                    >
                      <SelectTrigger className="bg-white border-slate-200 text-slate-800 h-9 text-xs">
                        <SelectValue placeholder="Kies watermark-kolom..." />
                      </SelectTrigger>
                      <SelectContent className="bg-white border-slate-200 text-slate-800 max-h-60">
                        <SelectItem value="none" className="text-slate-400 italic text-xs">
                          Geen kolom geselecteerd
                        </SelectItem>
                        {columnMappings.map((m) => (
                          <SelectItem
                            key={m.sourceColumn}
                            value={m.sourceColumn}
                            className="text-xs font-mono"
                          >
                            {m.sourceColumn}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id="watermarkColumn"
                      value={watermarkColumn}
                      onChange={(e) => setWatermarkColumn(e.target.value)}
                      placeholder="bijv. updated_at of id"
                      className="bg-white border-slate-200 text-slate-800 font-mono text-xs"
                    />
                  )}
                </div>
              )}
            </div>

            {/* Section 4: Column Mappings */}
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-semibold text-slate-800">
                    Kolom-mapping &amp; Transformaties
                  </h4>
                  <p className="text-xs text-slate-500">
                    Koppel MS SQL-kolommen aan Supabase-kolommen. Laat een doelkolom leeg om deze over te
                    slaan.
                  </p>
                </div>

                {columnMappings.length > 0 ? (
                  <div className="flex gap-1.5 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs border-slate-200"
                      onClick={() =>
                        setColumnMappings((prev) =>
                          prev.map((m) => ({ ...m, targetColumn: m.sourceColumn }))
                        )
                      }
                    >
                      Alles koppelen
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs border-slate-200 text-rose-600 hover:bg-rose-50"
                      onClick={() =>
                        setColumnMappings((prev) => prev.map((m) => ({ ...m, targetColumn: '' })))
                      }
                    >
                      Alles wissen
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleExecute}
                    disabled={loading}
                    className="h-8 text-xs border-[#004B86]/30 text-[#004B86]"
                  >
                    Kolommen detecteren uit query
                  </Button>
                )}
              </div>

              {columnMappings.length > 0 && (
                <div className="space-y-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
                  <div className="grid grid-cols-12 gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                    <div className="col-span-3">Bron (MS SQL)</div>
                    <div className="col-span-3">Doel (Supabase)</div>
                    <div className="col-span-3">Datatype</div>
                    <div className="col-span-3">Transformatie</div>
                  </div>
                  {columnMappings.map((mapping, idx) => (
                    <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                      <div className="col-span-3">
                        <div
                          className="bg-white border border-slate-200 rounded-md px-2.5 h-8 flex items-center text-xs font-mono text-slate-700 truncate"
                          title={mapping.sourceColumn}
                        >
                          {mapping.sourceColumn}
                        </div>
                      </div>
                      <div className="col-span-3">
                        <Input
                          value={mapping.targetColumn}
                          onChange={(e) => {
                            const newMap = [...columnMappings]
                            newMap[idx] = { ...newMap[idx], targetColumn: e.target.value }
                            setColumnMappings(newMap)
                          }}
                          placeholder="Kolom negeren"
                          className="h-8 bg-white border-slate-200 text-slate-800 font-mono text-xs placeholder:italic px-2"
                        />
                      </div>
                      <div className="col-span-3">
                        <Select
                          value={mapping.targetType || 'auto'}
                          onValueChange={(val: any) => {
                            const newMap = [...columnMappings]
                            newMap[idx] = { ...newMap[idx], targetType: val }
                            setColumnMappings(newMap)
                          }}
                        >
                          <SelectTrigger className="h-8 bg-white border-slate-200 text-slate-800 text-xs px-2">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-white border-slate-200 text-slate-800">
                            <SelectItem value="auto">Automatisch</SelectItem>
                            <SelectItem value="string">Tekst (TEXT)</SelectItem>
                            <SelectItem value="number">Getal (NUMERIC)</SelectItem>
                            <SelectItem value="boolean">Ja/Nee (BOOLEAN)</SelectItem>
                            <SelectItem value="date">Datum/Tijd</SelectItem>
                            <SelectItem value="jsonb">JSONB</SelectItem>
                            <SelectItem value="uuid">UUID</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="col-span-3">
                        <Select
                          value={mapping.transformation}
                          onValueChange={(val: any) => {
                            const newMap = [...columnMappings]
                            newMap[idx] = { ...newMap[idx], transformation: val }
                            setColumnMappings(newMap)
                          }}
                        >
                          <SelectTrigger className="h-8 bg-white border-slate-200 text-slate-800 text-xs px-2">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent className="bg-white border-slate-200 text-slate-800">
                            <SelectItem value="none">Geen</SelectItem>
                            <SelectItem value="lowercase">kleine letters</SelectItem>
                            <SelectItem value="uppercase">HOOFDLETTERS</SelectItem>
                            <SelectItem value="toString">Naar tekst</SelectItem>
                            <SelectItem value="toNumber">Naar getal</SelectItem>
                            <SelectItem value="boolean">Naar boolean</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="border-t border-slate-100 pt-3">
            <Button
              variant="outline"
              onClick={() => setSaveQueryModalOpen(false)}
              className="border-slate-200 text-slate-700"
            >
              Annuleren
            </Button>
            <Button
              onClick={handleSaveQuery}
              disabled={savingQuery || !newQueryName.trim()}
              className="bg-[#004B86] hover:bg-[#003B6D] text-white gap-1.5"
            >
              <Save className="w-4 h-4" />
              {savingQuery ? 'Opslaan...' : 'Pipeline opslaan'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
