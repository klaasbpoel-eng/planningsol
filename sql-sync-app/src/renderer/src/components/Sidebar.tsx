import { useState, useEffect, useCallback } from 'react'
import { LayoutDashboard, Code2, Activity, Settings, Play, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import solLogoWhite from '../assets/logo_white_100_anni.svg'

export type AppView = 'pipelines' | 'studio' | 'logs' | 'settings'

interface SidebarProps {
  onNavigate: (view: AppView) => void
  currentView: AppView
}

export function Sidebar({ onNavigate, currentView }: SidebarProps) {
  const [sqlConnected, setSqlConnected] = useState(false)
  const [sqlServerLabel, setSqlServerLabel] = useState<string>('')
  const [supabaseConfigured, setSupabaseConfigured] = useState(false)
  const [supabaseHost, setSupabaseHost] = useState<string>('')
  const [activePipelineCount, setActivePipelineCount] = useState(0)
  const [recentErrorCount, setRecentErrorCount] = useState(0)
  const [syncingAll, setSyncingAll] = useState(false)

  const refreshStatus = useCallback(async () => {
    try {
      const [dbStatus, settings] = await Promise.all([
        window.api?.getDbStatus?.(),
        window.api?.getSettings?.()
      ])
      setSqlConnected(!!dbStatus?.connected)

      const sqlCfg = settings?.sqlConfig
      if (sqlCfg?.server) {
        setSqlServerLabel(sqlCfg.database ? `${sqlCfg.server} · ${sqlCfg.database}` : sqlCfg.server)
      } else {
        setSqlServerLabel('')
      }

      const sbCfg = settings?.supabaseConfig
      const hasSb = !!(sbCfg?.url && sbCfg?.key)
      setSupabaseConfigured(hasSb)
      if (sbCfg?.url) {
        try {
          setSupabaseHost(new URL(sbCfg.url).host)
        } catch {
          setSupabaseHost(sbCfg.url)
        }
      } else {
        setSupabaseHost('')
      }

      const queries = settings?.savedQueries || []
      setActivePipelineCount(queries.filter((q: any) => !q.isPaused).length)

      const logs = settings?.syncLogs || []
      const cutoff = Date.now() - 24 * 60 * 60 * 1000
      const recentErrors = logs.filter(
        (l: any) => l.status === 'error' && new Date(l.timestamp).getTime() >= cutoff
      ).length
      setRecentErrorCount(recentErrors)
    } catch {
      // ignore transient status read errors
    }
  }, [])

  useEffect(() => {
    refreshStatus()
    // Event-driven via onSyncStatus; 30s fallback only when window is visible (no teardown on view switch)
    const interval = setInterval(() => {
      if (!document.hidden) void refreshStatus()
    }, 30_000)
    const onVisibility = () => {
      if (!document.hidden) void refreshStatus()
    }
    document.addEventListener('visibilitychange', onVisibility)
    const unsub = window.api?.onSyncStatus?.(() => {
      refreshStatus()
    })
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
      if (unsub) unsub()
    }
  }, [refreshStatus])

  const handleRunAll = async () => {
    setSyncingAll(true)
    toast.info('Alle actieve pipelines worden gesynchroniseerd...')
    try {
      await window.api?.runAllSync?.()
      await refreshStatus()
    } catch (err: any) {
      toast.error(`Synchronisatie mislukt: ${err.message}`)
    } finally {
      setSyncingAll(false)
    }
  }

  const navItems: {
    id: AppView
    label: string
    sublabel: string
    icon: typeof LayoutDashboard
    badge?: number
    badgeTone?: 'sky' | 'coral'
  }[] = [
    {
      id: 'pipelines',
      label: 'Overzicht & Pipelines',
      sublabel: 'Live status & schema',
      icon: LayoutDashboard,
      badge: activePipelineCount > 0 ? activePipelineCount : undefined,
      badgeTone: 'sky'
    },
    {
      id: 'studio',
      label: 'SQL Query Studio',
      sublabel: 'Editor, mapping & test',
      icon: Code2
    },
    {
      id: 'logs',
      label: 'Synchronisatielogs',
      sublabel: 'Historie & foutanalyse',
      icon: Activity,
      badge: recentErrorCount > 0 ? recentErrorCount : undefined,
      badgeTone: 'coral'
    },
    {
      id: 'settings',
      label: 'Instellingen',
      sublabel: 'MS SQL & Supabase',
      icon: Settings
    }
  ]

  return (
    <aside className="w-68 shrink-0 bg-gradient-to-b from-[#1c4a81] via-[#133866] to-[#0d2240] text-white flex flex-col h-full border-r border-[#0a1c35] shadow-lg select-none">
      {/* Official SOL Group 3-color crown bar (#1c4a81 -> #8bb8e8 -> #f2ca48) */}
      <div className="h-[3px] w-full flex shrink-0">
        <div className="w-[68%] bg-[#1c4a81]" />
        <div className="w-[18%] bg-[#8bb8e8]" />
        <div className="w-[14%] bg-[#f2ca48]" />
      </div>

      {/* Brand Header */}
      <div className="px-5 pt-5 pb-4 border-b border-white/12">
        <img src={solLogoWhite} alt="SOL Group — a breath of life" className="h-8 w-auto object-contain" />
        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xs font-bold uppercase tracking-[0.07em] text-white leading-tight truncate">
              SOL SQL Sync
            </h1>
            <p className="text-[11px] text-[#8bb8e8] font-medium truncate mt-0.5">
              SOL Nederland · Data Bridge
            </p>
          </div>
          <span className="block h-[2px] w-8 bg-[#f2ca48] shrink-0" aria-hidden="true" />
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8bb8e8]/80">
          Navigatie
        </div>
        {navItems.map((item) => {
          const Icon = item.icon
          const active = currentView === item.id
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-[5px] text-left transition-all cursor-pointer ${
                active
                  ? 'bg-white text-[#1c4a81] shadow-[0_2px_8px_rgba(0,0,0,0.18)] font-semibold'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-8 h-8 rounded-[4px] flex items-center justify-center shrink-0 transition-colors ${
                    active ? 'bg-[#1c4a81]/10 text-[#1c4a81]' : 'bg-white/8 text-[#8bb8e8]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] leading-tight truncate">{item.label}</div>
                  <div
                    className={`text-[11px] leading-tight truncate mt-0.5 ${
                      active ? 'text-slate-500 font-normal' : 'text-white/60'
                    }`}
                  >
                    {item.sublabel}
                  </div>
                </div>
              </div>

              {item.badge !== undefined && (
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                    item.badgeTone === 'coral'
                      ? 'bg-[#95124b] text-white'
                      : active
                      ? 'bg-[#1c4a81] text-white'
                      : 'bg-[#8bb8e8]/25 text-[#d7e9fb]'
                  }`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          )
        })}
      </nav>

      {/* Connection Status & Quick Sync Footer */}
      <div className="p-3.5 border-t border-white/10 bg-[#09182e]/70 space-y-3">
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-white/70 font-medium">MS SQL Bron</span>
            <span className="inline-flex items-center gap-1.5 font-medium truncate max-w-[140px]">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  sqlConnected
                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]'
                    : sqlServerLabel
                    ? 'bg-amber-400'
                    : 'bg-rose-400'
                }`}
              />
              <span className="truncate text-[11px] text-white/90" title={sqlServerLabel}>
                {sqlConnected ? 'Verbonden' : sqlServerLabel ? 'Stand-by' : 'Niet ingesteld'}
              </span>
            </span>
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-white/70 font-medium">Supabase Cloud</span>
            <span className="inline-flex items-center gap-1.5 font-medium truncate max-w-[140px]">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  supabaseConfigured
                    ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]'
                    : 'bg-rose-400'
                }`}
              />
              <span className="truncate text-[11px] text-white/90" title={supabaseHost}>
                {supabaseConfigured ? 'Geconfigureerd' : 'Niet ingesteld'}
              </span>
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={syncingAll || activePipelineCount === 0}
          onClick={handleRunAll}
          className="w-full h-9 rounded-[4px] bg-[#f2ca48] hover:bg-[#e5bc35] disabled:opacity-50 disabled:cursor-not-allowed text-[#0d2240] text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
        >
          {syncingAll ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              Bezig met syncen...
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              Alles nu synchroniseren
            </>
          )}
        </button>
      </div>
    </aside>
  )
}
