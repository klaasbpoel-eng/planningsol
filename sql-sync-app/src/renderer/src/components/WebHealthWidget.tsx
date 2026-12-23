import { useState, useEffect, useCallback } from 'react'
import { Button } from '@/components/ui/button'
import {
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Cloud,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Database
} from 'lucide-react'

export interface HealthCheckResult {
  tableName: string
  queryId?: string
  queryName: string
  rowCount: number | null
  latestDate: string | null
  lastSyncAt?: string | null
  status: 'ok' | 'warning' | 'error'
  message: string
}

interface WebHealthWidgetProps {
  items?: HealthCheckResult[]
  loading?: boolean
  onRefresh?: () => void
  onTriggerSync?: (queryNameOrId: string) => void
}

export function WebHealthWidget({
  items: externalItems,
  loading: externalLoading,
  onRefresh,
  onTriggerSync
}: WebHealthWidgetProps) {
  const [internalItems, setInternalItems] = useState<HealthCheckResult[]>([])
  const [internalLoading, setInternalLoading] = useState(false)
  const [collapsed, setCollapsed] = useState(false)

  const isControlled = externalItems !== undefined
  const healthItems = isControlled ? externalItems : internalItems
  const loading = isControlled ? !!externalLoading : internalLoading

  const fetchHealth = useCallback(async () => {
    if (onRefresh) {
      onRefresh()
      return
    }
    setInternalLoading(true)
    try {
      const results = await window.api?.getHealthCheck?.()
      if (results) {
        setInternalItems(results)
      }
    } catch (err) {
      console.error('Failed to fetch Supabase health check:', err)
    } finally {
      setInternalLoading(false)
    }
  }, [onRefresh])

  useEffect(() => {
    if (isControlled) return
    fetchHealth()
    const interval = setInterval(fetchHealth, 60000)
    return () => clearInterval(interval)
  }, [isControlled, fetchHealth])

  if (healthItems.length === 0 && !loading) {
    return null
  }

  return (
    <section className="bg-white border border-slate-200/90 rounded-xl shadow-xs overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/60">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#004B86]/10 text-[#004B86] flex items-center justify-center shrink-0">
            <Cloud className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-800 leading-tight">
              Supabase Doeltabellen — Live Status
            </h3>
            <p className="text-xs text-slate-500 truncate">
              Actuele rij-aantallen en versheid van de gekoppelde webapplicatie-tabellen
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchHealth}
            disabled={loading}
            className="h-8 px-2.5 text-xs border-slate-200 text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin text-[#004B86]' : ''}`} />
            Vernieuwen
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setCollapsed(!collapsed)}
            className="h-8 px-2 text-xs text-slate-500 hover:text-slate-800"
          >
            {collapsed ? (
              <>
                Uitklappen <ChevronDown className="w-3.5 h-3.5 ml-1" />
              </>
            ) : (
              <>
                Inklappen <ChevronUp className="w-3.5 h-3.5 ml-1" />
              </>
            )}
          </Button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {healthItems.map((item) => {
            const isOk = item.status === 'ok'
            const isWarning = item.status === 'warning'

            return (
              <div
                key={item.tableName}
                className={`rounded-xl border p-4 flex flex-col justify-between transition-shadow hover:shadow-xs ${
                  isOk
                    ? 'bg-white border-slate-200 border-l-4 border-l-emerald-500'
                    : isWarning
                    ? 'bg-amber-50/40 border-amber-200 border-l-4 border-l-amber-500'
                    : 'bg-rose-50/40 border-rose-200 border-l-4 border-l-rose-500'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Database className="w-3.5 h-3.5 text-[#004B86] shrink-0" />
                      <span className="font-bold text-slate-900 text-sm font-mono truncate">
                        {item.tableName}
                      </span>
                      {item.queryName && item.queryName !== item.tableName && (
                        <span className="text-[11px] text-slate-500 truncate">
                          ({item.queryName})
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex items-baseline gap-1.5">
                      {item.rowCount !== null ? (
                        <>
                          <span className="text-xl font-bold text-[#004B86] tabular-nums">
                            {item.rowCount.toLocaleString('nl-NL')}
                          </span>
                          <span className="text-xs text-slate-500 font-medium">rijen in cloud</span>
                        </>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Rij-aantal niet beschikbaar</span>
                      )}
                    </div>
                  </div>

                  {isOk ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full shrink-0">
                      <CheckCircle2 className="w-3 h-3" /> Actueel
                    </span>
                  ) : isWarning ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-100/70 border border-amber-200 px-2 py-0.5 rounded-full shrink-0">
                      <AlertTriangle className="w-3 h-3" /> Controleer
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-100/70 border border-rose-200 px-2 py-0.5 rounded-full shrink-0">
                      <XCircle className="w-3 h-3" /> Fout
                    </span>
                  )}
                </div>

                <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500 truncate" title={item.message}>
                    {item.message}
                  </span>

                  {onTriggerSync && (
                    <button
                      type="button"
                      onClick={() => onTriggerSync(item.queryId || item.queryName)}
                      className="text-[#004B86] hover:text-[#F26B43] font-semibold inline-flex items-center gap-0.5 shrink-0 transition-colors cursor-pointer"
                    >
                      Nu syncen <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
