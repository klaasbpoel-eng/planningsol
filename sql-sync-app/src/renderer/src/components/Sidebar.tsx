import { useState, useEffect, useCallback } from 'react'
import { LayoutDashboard, Code2, Activity, Settings, Play, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import solLogo from '../assets/site_logo.png'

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
    <aside className="w-68 shrink-0 bg-gradient-to-b from-[#004B86] via-[#003B6D] to-[#002647] text-white flex flex-col h-full border-r border-[#00335C] shadow-lg select-none">
      {/* SOL Group 3-color signature top bar */}
      <div className="h-1.5 w-full flex shrink-0">
        <div className="flex-1 bg-[#004B86]" />
        <div className="w-20 bg-[#62B5E5]" />
        <div className="w-12 bg-[#F26B43]" />
      </div>

      {/* Brand Header */}
      <div className="px-5 pt-5 pb-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <div className="bg-white rounded-lg px-2 py-1.5 shadow-sm shrink-0 flex items-center justify-center">
            <img src={solLogo} alt="SOL Group" className="h-7 w-auto object-contain" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[15px] font-bold tracking-tight text-white leading-tight truncate">
              SOL SQL Sync
            </h1>
            <p className="text-[11px] text-[#9BD3F2] font-medium truncate mt-0.5">
              SOL Nederland · Data Bridge
            </p>
          </div>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        <div className="px-2.5 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#8CC8EB]/80">
          Navigatie
        </div>
        {navItems.map((item) => {
          const Icon = item.icon
          const active = currentView === item.id
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg text-left transition-all cursor-pointer ${
                active
                  ? 'bg-white text-[#004B86] shadow-sm font-semibold'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 transition-colors ${
                    active ? 'bg-[#004B86]/10 text-[#004B86]' : 'bg-white/8 text-[#62B5E5]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] leading-tight truncate">{item.label}</div>
                  <div
                    className={`text-[11px] leading-tight truncate mt-0.5 ${
                      active ? 'text-slate-500 font-normal' : 'text-white/55'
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
                      ? 'bg-[#F26B43] text-white'
                      : active
                      ? 'bg-[#004B86] text-white'
                      : 'bg-[#62B5E5]/25 text-[#BEE5FA]'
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
      <div className="p-3.5 border-t border-white/10 bg-[#001F3B]/60 space-y-3">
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
          className="w-full h-9 rounded-lg bg-[#F26B43] hover:bg-[#e05b33] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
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
