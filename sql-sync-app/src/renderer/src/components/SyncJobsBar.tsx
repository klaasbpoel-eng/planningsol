import { useState, useEffect, useMemo } from 'react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import {
  Play,
  Pause,
  RefreshCw,
  X,
  FileEdit,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Layers,
  Trash2,
  Clock,
  SlidersHorizontal,
  Plus,
  KeyRound
} from 'lucide-react'
import { toast } from 'sonner'

export interface SyncProgressData {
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

export interface SyncStatusData {
  queryId: string
  status: 'running' | 'success' | 'error' | 'canceled'
  queryName?: string
  targetTable?: string
  rowsSynced?: number
  durationMs?: number
  isManual?: boolean
  message?: string
}

interface SyncJobsBarProps {
  savedQueries: any[]
  syncLogs: any[]
  onLoadQuery: (id: string, openConfigModal?: boolean) => void
  onCreateNew?: () => void
  onQueriesUpdated: () => void
}

const STRATEGY_LABELS: Record<string, { label: string; className: string }> = {
  upsert: {
    label: 'Upsert',
    className: 'bg-[#eaf3fb] text-[#1c4a81] border-[#c8dff3]'
  },
  hardSync: {
    label: 'Hard Sync',
    className: 'bg-orange-50 text-[#d9532b] border-orange-200'
  },
  incremental: {
    label: 'Incrementeel',
    className: 'bg-sky-50 text-sky-700 border-sky-200'
  },
  append: {
    label: 'Toevoegen',
    className: 'bg-slate-100 text-slate-700 border-slate-200'
  }
}

export function SyncJobsBar({
  savedQueries,
  syncLogs,
  onLoadQuery,
  onCreateNew,
  onQueriesUpdated
}: SyncJobsBarProps) {
  const [runningMap, setRunningMap] = useState<
    Record<string, { running: boolean; progress?: SyncProgressData }>
  >({})
  const [queryToDelete, setQueryToDelete] = useState<any | null>(null)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    window.api?.getRunningSyncs?.().then((statuses) => {
      if (statuses) setRunningMap(statuses)
    })

    const unsubProgress = window.api?.onSyncProgress?.((progress: SyncProgressData) => {
      setRunningMap((prev) => ({
        ...prev,
        [progress.queryId]: {
          running: true,
          progress
        }
      }))
    })

    const unsubStatus = window.api?.onSyncStatus?.((status: SyncStatusData) => {
      setRunningMap((prev) => {
        const next = { ...prev }
        if (status.status === 'running') {
          next[status.queryId] = { running: true }
        } else {
          delete next[status.queryId]
          onQueriesUpdated()
        }
        return next
      })
    })

    return () => {
      if (unsubProgress) unsubProgress()
      if (unsubStatus) unsubStatus()
    }
  }, [onQueriesUpdated])

  const handleRunNow = async (queryId: string, name: string) => {
    setRunningMap((prev) => ({ ...prev, [queryId]: { running: true } }))
    toast.info(`Synchronisatie gestart voor "${name}"...`)
    try {
      const res = await window.api?.runSyncNow?.(queryId)
      if (res?.success) {
        toast.success(
          `Synchronisatie voltooid: ${(res.rowsSynced || 0).toLocaleString('nl-NL')} rijen verwerkt voor "${name}".`
        )
      } else if (res?.error) {
        toast.error(`Synchronisatie mislukt voor "${name}": ${res.error}`)
      }
      onQueriesUpdated()
    } catch (err: any) {
      toast.error(`Fout tijdens synchronisatie: ${err.message}`)
    }
  }

  const handleCancel = async (queryId: string) => {
    try {
      await window.api?.cancelSync?.(queryId)
      toast.info('Annuleringsverzoek verzonden...')
    } catch (err) {
      console.error('Cancel failed:', err)
    }
  }

  const togglePause = async (id: string, currentPaused: boolean) => {
    try {
      const settings = await window.api?.getSettings()
      const updated = (settings?.savedQueries || []).map((q: any) => {
        if (q.id === id) return { ...q, isPaused: !currentPaused }
        return q
      })
      await window.api?.saveSettings({ ...settings, savedQueries: updated })
      toast.success(currentPaused ? 'Automatische sync hervat' : 'Automatische sync gepauzeerd')
      onQueriesUpdated()
    } catch {
      toast.error('Status kon niet worden bijgewerkt')
    }
  }

  const confirmDelete = async () => {
    if (!queryToDelete) return
    setDeleting(true)
    try {
      const settings = await window.api?.getSettings()
      const updated = (settings?.savedQueries || []).filter((q: any) => q.id !== queryToDelete.id)
      await window.api?.saveSettings({ ...settings, savedQueries: updated })
      toast.success(`Pipeline "${queryToDelete.name}" verwijderd`)
      setQueryToDelete(null)
      onQueriesUpdated()
    } catch {
      toast.error('Pipeline kon niet worden verwijderd')
    } finally {
      setDeleting(false)
    }
  }

  const latestLogByQueryId = useMemo(() => {
    const map = new Map<string, any>()
    for (const sq of savedQueries || []) {
      const match = (syncLogs || []).find(
        (l: any) =>
          (l.queryId && l.queryId === sq.id) ||
          l.name === sq.name ||
          l.targetTable === sq.targetTable
      )
      if (match) map.set(sq.id, match)
    }
    return map
  }, [savedQueries, syncLogs])

  const formatDuration = (ms?: number) => {
    if (!ms && ms !== 0) return null
    if (ms < 1000) return `${ms} ms`
    return `${(ms / 1000).toFixed(1).replace('.', ',')} s`
  }

  return (
    <section className="bg-white border border-slate-200/90 rounded-xl shadow-xs overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/60">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#1c4a81]/10 text-[#1c4a81] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-800 leading-tight">
              Geconfigureerde Sync Pipelines ({savedQueries?.length || 0})
            </h3>
            <p className="text-xs text-slate-500">
              Beheer schema&apos;s, voer handmatige runs uit of open een pipeline in de SQL Query Studio
            </p>
          </div>
        </div>

        {onCreateNew && (
          <Button
            size="sm"
            onClick={onCreateNew}
            className="h-8 text-xs bg-[#1c4a81] hover:bg-[#153a66] text-white gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            Nieuwe Pipeline
          </Button>
        )}
      </div>

      {!savedQueries || savedQueries.length === 0 ? (
        <div className="p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-full bg-[#eaf3fb] text-[#1c4a81] flex items-center justify-center mx-auto">
            <Layers className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h4 className="text-base font-semibold text-slate-800">
              Nog geen synchronisatie-pipelines ingesteld
            </h4>
            <p className="text-xs text-slate-500">
              Maak een SQL-query aan in de SQL Query Studio en sla deze op als pipeline om automatisch of handmatig met Supabase te synchroniseren.
            </p>
          </div>
          {onCreateNew && (
            <Button
              onClick={onCreateNew}
              className="mt-2 bg-[#1c4a81] hover:bg-[#153a66] text-white gap-2"
            >
              <Plus className="w-4 h-4" />
              Eerste Pipeline Aanmaken
            </Button>
          )}
        </div>
      ) : (
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {savedQueries.map((sq) => {
            const runningState = runningMap[sq.id]
            const isRunning = !!runningState?.running
            const progress = runningState?.progress
            const latestLog = latestLogByQueryId.get(sq.id)
            const isPaused = !!sq.isPaused
            const strategyMeta =
              STRATEGY_LABELS[sq.syncStrategy || 'upsert'] || STRATEGY_LABELS.upsert

            return (
              <div
                key={sq.id}
                className={`rounded-xl border p-4 flex flex-col justify-between transition-all ${
                  isRunning
                    ? 'bg-[#f4f9fe] border-[#8bb8e8] ring-2 ring-[#8bb8e8]/25 shadow-sm'
                    : isPaused
                    ? 'bg-slate-50/70 border-slate-200 opacity-85'
                    : 'bg-white border-slate-200 hover:border-[#8bb8e8] hover:shadow-xs'
                }`}
              >
                <div>
                  {/* Card Top Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-bold text-slate-900 text-[15px] truncate" title={sq.name}>
                          {sq.name}
                        </h4>
                        {isPaused && (
                          <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full bg-amber-100 border border-amber-200 text-amber-800">
                            Gepauzeerd
                          </span>
                        )}
                      </div>

                      {/* Route Breadcrumb */}
                      <div className="flex items-center gap-1.5 text-xs mt-1.5 font-mono">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium text-[11px]">
                          MSSQL
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="px-2 py-0.5 rounded bg-[#1c4a81]/8 text-[#1c4a81] font-semibold truncate">
                          {sq.targetTable || 'Geen tabel'}
                        </span>
                      </div>
                    </div>

                    {/* Schedule Pill */}
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1 rounded-full border shrink-0 ${
                        sq.autoSyncInterval && !isPaused
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-slate-100 border-slate-200 text-slate-600'
                      }`}
                    >
                      <Clock className="w-3 h-3" />
                      {sq.autoSyncInterval ? `Elke ${sq.autoSyncInterval}m` : 'Handmatig'}
                    </span>
                  </div>

                  {/* Metadata Badges */}
                  <div className="flex items-center gap-1.5 flex-wrap mt-3">
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${strategyMeta.className}`}
                    >
                      {strategyMeta.label}
                    </span>
                    {sq.primaryKey && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">
                        <KeyRound className="w-2.5 h-2.5 text-slate-400" />
                        {sq.primaryKey}
                      </span>
                    )}
                    {sq.syncStrategy === 'incremental' && sq.watermarkColumn && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200">
                        WM: {sq.watermarkColumn}
                      </span>
                    )}
                  </div>

                  {/* Live Batch Progress */}
                  {isRunning ? (
                    <div className="mt-3.5 p-3 bg-white border border-[#8bb8e8]/60 rounded-lg space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#1c4a81] font-semibold flex items-center gap-1.5">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#1c4a81]" />
                          {progress
                            ? `Batch ${progress.currentBatch}/${progress.totalBatches} (${progress.percent}%)`
                            : 'Verbinden & SQL-query uitvoeren...'}
                        </span>
                        {progress?.etaSeconds !== undefined && progress.etaSeconds > 0 && (
                          <span className="text-[11px] text-slate-500 font-mono">
                            ~{progress.etaSeconds}s resterend
                          </span>
                        )}
                      </div>

                      <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                        <div
                          className="bg-gradient-to-r from-[#1c4a81] to-[#8bb8e8] h-full rounded-full transition-all duration-300"
                          style={{ width: `${progress ? Math.max(progress.percent, 6) : 15}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          {progress
                            ? `${progress.syncedRows.toLocaleString('nl-NL')} / ${progress.totalRows.toLocaleString('nl-NL')} rijen`
                            : 'Data ophalen uit MS SQL...'}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCancel(sq.id)}
                          className="text-rose-600 hover:text-rose-700 font-semibold inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" /> Afbreken
                        </button>
                      </div>
                    </div>
                  ) : (
                    /* Last Sync Status */
                    <div className="mt-3.5 pt-2.5 border-t border-slate-100">
                      {latestLog ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 min-w-0">
                              {latestLog.status === 'success' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                              )}
                              <span className="truncate">
                                {latestLog.status === 'success'
                                  ? `${(latestLog.rowsSynced || 0).toLocaleString('nl-NL')} rijen gesynchroniseerd`
                                  : 'Laatste sync mislukt'}
                              </span>
                            </span>
                            <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                              {new Date(latestLog.timestamp).toLocaleTimeString('nl-NL', {
                                hour: '2-digit',
                                minute: '2-digit'
                              })}
                              {latestLog.durationMs ? ` · ${formatDuration(latestLog.durationMs)}` : ''}
                            </span>
                          </div>
                          {latestLog.status === 'error' && latestLog.message && (
                            <p
                              className="text-[11px] text-rose-600 bg-rose-50 border border-rose-100 rounded px-2 py-1 truncate"
                              title={latestLog.message}
                            >
                              {latestLog.message}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400 flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-slate-300" />
                          Nog niet eerder uitgevoerd
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div className="mt-3.5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <Button
                    size="sm"
                    disabled={isRunning}
                    onClick={() => handleRunNow(sq.id, sq.name)}
                    className="h-8 text-xs bg-[#1c4a81] hover:bg-[#153a66] text-white gap-1.5 px-3"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    Nu syncen
                  </Button>

                  <div className="flex items-center gap-1">
                    {sq.autoSyncInterval > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isRunning}
                        onClick={() => togglePause(sq.id, isPaused)}
                        className="h-8 w-8 p-0 border-slate-200 text-slate-600 hover:text-[#1c4a81] hover:bg-slate-50"
                        title={isPaused ? 'Automatische sync hervatten' : 'Automatische sync pauzeren'}
                      >
                        {isPaused ? (
                          <Play className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Pause className="w-3.5 h-3.5" />
                        )}
                      </Button>
                    )}

                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isRunning}
                      onClick={() => onLoadQuery(sq.id, false)}
                      className="h-8 px-2.5 text-xs border-slate-200 text-slate-700 hover:text-[#1c4a81] hover:bg-[#eaf3fb]/60 gap-1"
                      title="Query openen in SQL Query Studio"
                    >
                      <FileEdit className="w-3.5 h-3.5" />
                      Studio
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isRunning}
                      onClick={() => onLoadQuery(sq.id, true)}
                      className="h-8 w-8 p-0 border-slate-200 text-slate-600 hover:text-[#1c4a81] hover:bg-slate-50"
                      title="Pipeline-instellingen en kolom-mapping bewerken"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </Button>

                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isRunning}
                      onClick={() => setQueryToDelete(sq)}
                      className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                      title="Pipeline verwijderen"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Safe Delete Confirmation Dialog */}
      <Dialog open={!!queryToDelete} onOpenChange={(open) => !open && setQueryToDelete(null)}>
        <DialogContent className="sm:max-w-[440px] bg-white border-slate-200 text-slate-800">
          <DialogHeader>
            <DialogTitle className="text-slate-900">Pipeline verwijderen?</DialogTitle>
            <DialogDescription className="text-slate-500">
              Weet je zeker dat je de pipeline{' '}
              <strong className="text-slate-800">&ldquo;{queryToDelete?.name}&rdquo;</strong> wilt
              verwijderen? De bijbehorende tabel in Supabase ({queryToDelete?.targetTable}) blijft
              behouden, maar automatische synchronisaties voor deze query stoppen.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setQueryToDelete(null)}
              className="border-slate-200 text-slate-700"
            >
              Annuleren
            </Button>
            <Button
              variant="destructive"
              onClick={confirmDelete}
              disabled={deleting}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {deleting ? 'Verwijderen...' : 'Definitief verwijderen'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}
