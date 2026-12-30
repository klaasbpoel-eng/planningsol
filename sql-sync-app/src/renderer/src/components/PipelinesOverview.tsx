import { useState, useEffect, useCallback, useRef } from 'react'
import { Button } from '@/components/ui/button'
import { WebHealthWidget, HealthCheckResult } from './WebHealthWidget'
import { SyncJobsBar } from './SyncJobsBar'
import {
  Play,
  CloudDownload,
  Code2,
  Layers,
  Database,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Settings,
  ArrowRight
} from 'lucide-react'
import { toast } from 'sonner'

interface PipelinesOverviewProps {
  onOpenInStudio: (queryId: string, openConfigModal?: boolean) => void
  onCreateNewInStudio: () => void
  onOpenSettings: () => void
  onOpenLogs: () => void
}

export function PipelinesOverview({
  onOpenInStudio,
  onCreateNewInStudio,
  onOpenSettings,
  onOpenLogs
}: PipelinesOverviewProps) {
  const [savedQueries, setSavedQueries] = useState<any[]>([])
  const [syncLogs, setSyncLogs] = useState<any[]>([])
  const [healthItems, setHealthItems] = useState<HealthCheckResult[]>([])
  const [loadingHealth, setLoadingHealth] = useState(false)
  const [syncingCloud, setSyncingCloud] = useState(false)
  const [runningAll, setRunningAll] = useState(false)
  const [missingCredentials, setMissingCredentials] = useState(false)

  const loadLocalState = useCallback(async () => {
    try {
      const settings = await window.api?.getSettings?.()
      setSavedQueries(settings?.savedQueries || [])
      setSyncLogs(settings?.syncLogs || [])
      const hasSql = !!(settings?.sqlConfig?.server && settings?.sqlConfig?.database)
      const hasSb = !!(settings?.supabaseConfig?.url && settings?.supabaseConfig?.key)
      setMissingCredentials(!hasSql || !hasSb)
    } catch (err) {
      console.error('Failed to load settings:', err)
    }
  }, [])

  const lastHealthFetchRef = useRef<number>(0)

  const loadHealth = useCallback(async () => {
    setLoadingHealth(true)
    lastHealthFetchRef.current = Date.now()
    try {
      const res = await window.api?.getHealthCheck?.()
      if (res) setHealthItems(res)
    } catch (err) {
      console.error('Failed to load health check:', err)
    } finally {
      setLoadingHealth(false)
    }
  }, [])

  useEffect(() => {
    loadLocalState()
    loadHealth()
    // Pause health checks while app is minimized/hidden in system tray (eliminates 23k+ idle REST calls/day)
    const healthTimer = setInterval(() => {
      if (!document.hidden) {
        void loadHealth()
      }
    }, 5 * 60 * 1000)

    const onVisibility = () => {
      if (!document.hidden && Date.now() - lastHealthFetchRef.current >= 30_000) {
        void loadLocalState()
        void loadHealth()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      clearInterval(healthTimer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [loadLocalState, loadHealth])

  const handleSyncCloudQueries = async () => {
    setSyncingCloud(true)
    try {
      const res = await window.api?.syncCloudQueries?.()
      await loadLocalState()
      await loadHealth()
      toast.success(
        `Cloud-configuratie vernieuwd (${res?.savedQueries?.length ?? savedQueries.length} pipelines).`
      )
    } catch (err: any) {
      toast.error(`Kon cloud-queries niet ophalen: ${err.message}`)
    } finally {
      setSyncingCloud(false)
    }
  }

  const handleRunAll = async () => {
    setRunningAll(true)
    toast.info('Alle actieve pipelines worden nu gesynchroniseerd...')
    try {
      await window.api?.runAllSync?.()
      await loadLocalState()
      await loadHealth()
      toast.success('Volledige synchronisatieronde afgerond.')
    } catch (err: any) {
      toast.error(`Synchronisatie mislukt: ${err.message}`)
    } finally {
      setRunningAll(false)
    }
  }

  const handleTriggerFromHealth = async (queryNameOrId: string) => {
    const sq = savedQueries.find(
      (q) =>
        q.id === queryNameOrId ||
        q.name === queryNameOrId ||
        q.targetTable === queryNameOrId
    )
    if (!sq) {
      toast.error(`Geen gekoppelde pipeline gevonden voor "${queryNameOrId}".`)
      return
    }
    toast.info(`Synchronisatie gestart voor "${sq.name}"...`)
    const res = await window.api?.runSyncNow?.(sq.id)
    if (res?.success) {
      toast.success(
        `Synchronisatie voltooid: ${(res.rowsSynced || 0).toLocaleString('nl-NL')} rijen voor "${sq.name}".`
      )
      loadLocalState()
      loadHealth()
    } else if (res?.error) {
      toast.error(`Synchronisatie mislukt: ${res.error}`)
    }
  }

  // KPI metrics
  const activeScheduledCount = savedQueries.filter(
    (q) => q.autoSyncInterval > 0 && !q.isPaused
  ).length
  const totalCloudRows = healthItems.reduce((acc, item) => acc + (item.rowCount || 0), 0)
  const latestLog = syncLogs[0] || null
  const cutoff24h = Date.now() - 24 * 60 * 60 * 1000
  const logs24h = syncLogs.filter((l) => new Date(l.timestamp).getTime() >= cutoff24h)
  const success24h = logs24h.filter((l) => l.status === 'success').length
  const error24h = logs24h.filter((l) => l.status === 'error').length

  return (
    <div className="max-w-7xl w-full mx-auto space-y-6 pb-8">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#004B86]">
            <span>SOL Nederland</span>
            <span className="text-slate-300">•</span>
            <span>SQL Synchronisatiebeheer</span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mt-0.5">
            Overzicht &amp; Sync Pipelines
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Realtime status van MS SQL-extracties en gekoppelde Supabase-productietabellen.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Button
            variant="outline"
            onClick={handleSyncCloudQueries}
            disabled={syncingCloud}
            className="bg-white border-slate-200 text-slate-700 hover:bg-slate-50 gap-2"
          >
            <CloudDownload className={`w-4 h-4 text-[#004B86] ${syncingCloud ? 'animate-bounce' : ''}`} />
            Cloud-queries ophalen
          </Button>
          <Button
            variant="outline"
            onClick={onCreateNewInStudio}
            className="bg-white border-[#004B86]/25 text-[#004B86] hover:bg-[#eaf3fb] gap-2"
          >
            <Code2 className="w-4 h-4" />
            Query Studio openen
          </Button>
          <Button
            onClick={handleRunAll}
            disabled={runningAll || savedQueries.length === 0}
            className="bg-[#004B86] hover:bg-[#003B6D] text-white gap-2 shadow-xs"
          >
            <Play className="w-4 h-4 fill-current" />
            {runningAll ? 'Bezig met syncen...' : 'Alles nu synchroniseren'}
          </Button>
        </div>
      </div>

      {/* Onboarding / Credentials Banner if unconfigured */}
      {missingCredentials && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-semibold text-amber-900">
                Databaseverbinding nog niet volledig geconfigureerd
              </h4>
              <p className="text-xs text-amber-800/90 mt-0.5">
                Controleer de MS SQL Server- en Supabase-inloggegevens bij Instellingen zodat achtergrond-synchronisaties zonder onderbreking kunnen draaien.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            onClick={onOpenSettings}
            className="bg-amber-600 hover:bg-amber-700 text-white shrink-0 gap-1.5"
          >
            <Settings className="w-3.5 h-3.5" />
            Naar Instellingen
          </Button>
        </div>
      )}

      {/* SOL Executive KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200/90 border-t-4 border-t-[#004B86] p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Ingestelde Pipelines</span>
            <Layers className="w-4 h-4 text-[#004B86]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {savedQueries.length}
            </span>
            <span className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-medium">
              {activeScheduledCount} automatisch
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1.5">
            {savedQueries.length - activeScheduledCount} handmatig of gepauzeerd
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 border-t-4 border-t-[#62B5E5] p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Totaal Rijen in Cloud</span>
            <Database className="w-4 h-4 text-[#004B86]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-[#004B86] tabular-nums">
              {totalCloudRows.toLocaleString('nl-NL')}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1.5">
            Verdeeld over {healthItems.length} gekoppelde Supabase-tabellen
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 border-t-4 border-t-emerald-500 p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Laatste Synchronisatie</span>
            <Clock className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2">
            {latestLog ? (
              <>
                <div className="text-lg font-bold text-slate-900 truncate">
                  {new Date(latestLog.timestamp).toLocaleTimeString('nl-NL', {
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit'
                  })}
                </div>
                <p className="text-xs text-slate-500 mt-1 truncate" title={latestLog.name}>
                  {latestLog.name} ({(latestLog.rowsSynced || 0).toLocaleString('nl-NL')} rijen)
                </p>
              </>
            ) : (
              <>
                <div className="text-lg font-bold text-slate-400">Nog geen runs</div>
                <p className="text-xs text-slate-400 mt-1">Start een sync om historie op te bouwen</p>
              </>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200/90 border-t-4 border-t-[#F26B43] p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Activiteit (24 uur)</span>
            <ShieldCheck className="w-4 h-4 text-[#F26B43]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2.5">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">{success24h}</span>
            <span className="text-xs text-slate-500">geslaagd</span>
            {error24h > 0 && (
              <span className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-full">
                {error24h} fout{error24h === 1 ? '' : 'en'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenLogs}
            className="text-xs text-[#004B86] hover:text-[#F26B43] font-semibold inline-flex items-center gap-1 mt-1.5 cursor-pointer"
          >
            Bekijk logboek <ArrowRight className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Live Supabase Health */}
      <WebHealthWidget
        items={healthItems}
        loading={loadingHealth}
        onRefresh={loadHealth}
        onTriggerSync={handleTriggerFromHealth}
      />

      {/* Pipelines Grid */}
      <SyncJobsBar
        savedQueries={savedQueries}
        syncLogs={syncLogs}
        onLoadQuery={(id, openConfig) => onOpenInStudio(id, openConfig)}
        onCreateNew={onCreateNewInStudio}
        onQueriesUpdated={() => {
          loadLocalState()
          loadHealth()
        }}
      />
    </div>
  )
}
