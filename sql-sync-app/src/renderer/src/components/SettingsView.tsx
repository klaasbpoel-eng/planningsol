import { useState, useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Checkbox } from '@/components/ui/checkbox'
import { toast } from 'sonner'
import {
  Save,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  Server,
  Cloud,
  Eye,
  EyeOff,
  Database,
  MonitorCog
} from 'lucide-react'

export function SettingsView() {
  const [config, setConfig] = useState({
    sqlConfig: {
      server: '',
      port: 1433,
      user: '',
      password: '',
      database: '',
      options: {
        encrypt: true,
        trustServerCertificate: true,
        instanceName: ''
      }
    },
    supabaseConfig: {
      url: '',
      key: '',
      defaultTable: '',
      connectionString: ''
    }
  })
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const [testingSb, setTestingSb] = useState(false)
  const [fetchingDBs, setFetchingDBs] = useState(false)
  const [availableDBs, setAvailableDBs] = useState<string[]>([])
  const [availableTables, setAvailableTables] = useState<string[]>([])
  const [autoLaunch, setAutoLaunch] = useState(false)
  const [sqlConnected, setSqlConnected] = useState(false)

  // Visibility toggles for sensitive fields
  const [showSqlPassword, setShowSqlPassword] = useState(false)
  const [showSbKey, setShowSbKey] = useState(false)
  const [showConnString, setShowConnString] = useState(false)
  const [manualDbInput, setManualDbInput] = useState(false)
  const [manualTableInput, setManualTableInput] = useState(false)

  useEffect(() => {
    window.api?.getSettings().then((settings: any) => {
      if (settings) {
        setConfig((prev) => ({
          sqlConfig: {
            ...prev.sqlConfig,
            ...(settings.sqlConfig || {}),
            options: {
              ...prev.sqlConfig.options,
              ...(settings.sqlConfig?.options || {})
            }
          },
          supabaseConfig: {
            ...prev.supabaseConfig,
            ...(settings.supabaseConfig || {})
          }
        }))
      }
    })

    window.api?.getDbStatus?.().then((st) => {
      setSqlConnected(!!st?.connected)
    })

    window.api?.getAutoLaunch?.().then((enabled: boolean) => {
      setAutoLaunch(!!enabled)
    })

    window.api?.fetchSupabaseTables?.().then((tables: string[]) => {
      if (tables && tables.length > 0) {
        setAvailableTables(tables)
      }
    })
  }, [])

  const handleSave = async () => {
    setSaving(true)
    try {
      // Save only connection settings so concurrent background sync logs & watermarks are never overwritten
      await window.api?.saveConnectionSettings({
        sqlConfig: config.sqlConfig,
        supabaseConfig: config.supabaseConfig
      })
      await window.api?.setAutoLaunch?.(autoLaunch)
      toast.success('Verbindingsinstellingen veilig opgeslagen.')
    } catch {
      toast.error('Instellingen konden niet worden opgeslagen.')
    } finally {
      setSaving(false)
    }
  }

  const handleFetchDatabases = async () => {
    setFetchingDBs(true)
    try {
      const response = await window.api?.fetchDatabases(config.sqlConfig)
      if (response?.success && response.databases) {
        setAvailableDBs(response.databases)
        setManualDbInput(false)
        toast.success(`${response.databases.length} databases gevonden op MS SQL Server.`)
      } else {
        toast.error(`Databases ophalen mislukt: ${response?.error}`)
      }
    } catch (error: any) {
      toast.error(`Fout: ${error.message}`)
    } finally {
      setFetchingDBs(false)
    }
  }

  const handleTestConnection = async () => {
    setTesting(true)
    try {
      const response = await window.api?.connectDb(config.sqlConfig)
      if (response?.success) {
        setSqlConnected(true)
        toast.success('Verbinding met MS SQL Server geslaagd!')
        handleFetchDatabases()
      } else {
        setSqlConnected(false)
        toast.error(`MS SQL verbinding mislukt: ${response?.error}`)
      }
    } catch (error: any) {
      setSqlConnected(false)
      toast.error(`Verbindingsfout: ${error.message}`)
    } finally {
      setTesting(false)
    }
  }

  const handleTestSupabase = async () => {
    if (!config.supabaseConfig.url || !config.supabaseConfig.key) {
      toast.error('Vul eerst de Supabase Project URL en API-sleutel in.')
      return
    }

    setTestingSb(true)
    try {
      // Persist current Supabase inputs first so main process uses the latest URL/key
      await window.api?.saveConnectionSettings({
        supabaseConfig: config.supabaseConfig
      })
      const tables = await window.api?.fetchSupabaseTables()
      if (tables && tables.length > 0) {
        setAvailableTables(tables)
        setManualTableInput(false)
        toast.success(`Verbonden met Supabase! ${tables.length} tabellen beschikbaar.`)
      } else {
        toast.warning(
          'Verbinding gemaakt, maar geen publieke tabellen gevonden of controleer de API-sleutel.'
        )
      }
    } catch (error: any) {
      toast.error(`Supabase verbinding mislukt: ${error.message}`)
    } finally {
      setTestingSb(false)
    }
  }

  return (
    <div className="max-w-5xl w-full mx-auto space-y-6 pb-10">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#004B86]">
            <span>SOL Nederland</span>
            <span className="text-slate-300">•</span>
            <span>Systeemconfiguratie</span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mt-0.5">
            Verbindingen &amp; Instellingen
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Configureer de lokale MS SQL Server-bron, Supabase Cloud-bestemming en Windows-opstartopties.
          </p>
        </div>

        <Button
          onClick={handleSave}
          disabled={saving}
          className="bg-[#004B86] hover:bg-[#003B6D] text-white gap-2 px-5 shadow-xs shrink-0"
        >
          {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          Instellingen opslaan
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* MS SQL Server Card */}
        <div className="bg-white border border-slate-200/90 border-t-4 border-t-[#004B86] rounded-xl p-6 shadow-2xs space-y-5">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#004B86]/10 text-[#004B86] flex items-center justify-center shrink-0">
                <Server className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">MS SQL Server (Bron)</h3>
                  {sqlConnected && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Verbonden
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">Interne SQL-database / Ramses ERP</p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleTestConnection}
              disabled={testing}
              className="border-[#004B86]/25 text-[#004B86] hover:bg-[#eaf3fb] shrink-0"
            >
              {testing ? (
                <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Database className="w-3.5 h-3.5 mr-1.5" />
              )}
              Test verbinding
            </Button>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1.5">
                <Label htmlFor="server" className="text-xs font-semibold text-slate-700">
                  Server IP / Hostnaam
                </Label>
                <Input
                  id="server"
                  value={config.sqlConfig.server}
                  placeholder="bijv. 10.0.0.5 of sql.sol.local"
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      sqlConfig: { ...config.sqlConfig, server: e.target.value }
                    })
                  }
                  className="bg-slate-50/60 border-slate-200 text-slate-800"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="port" className="text-xs font-semibold text-slate-700">
                  Poort
                </Label>
                <Input
                  id="port"
                  type="number"
                  value={config.sqlConfig.port}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      sqlConfig: { ...config.sqlConfig, port: parseInt(e.target.value) || 1433 }
                    })
                  }
                  className="bg-slate-50/60 border-slate-200 text-slate-800 font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="instance" className="text-xs font-semibold text-slate-700">
                Named Instance <span className="text-slate-400 font-normal">(optioneel)</span>
              </Label>
              <Input
                id="instance"
                placeholder="bijv. SQLEXPRESS (laat leeg bij standaard poort)"
                value={config.sqlConfig.options.instanceName || ''}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    sqlConfig: {
                      ...config.sqlConfig,
                      options: { ...config.sqlConfig.options, instanceName: e.target.value }
                    }
                  })
                }
                className="bg-slate-50/60 border-slate-200 text-slate-800 font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="database" className="text-xs font-semibold text-slate-700">
                  Databasenaam
                </Label>
                <div className="flex items-center gap-2">
                  {fetchingDBs ? (
                    <span className="text-xs text-[#004B86] flex items-center gap-1">
                      <RefreshCw className="w-3 h-3 animate-spin" /> Ophalen...
                    </span>
                  ) : availableDBs.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setManualDbInput(!manualDbInput)}
                      className="text-[11px] text-[#004B86] hover:underline font-medium cursor-pointer"
                    >
                      {manualDbInput ? 'Kies uit lijst' : 'Handmatig typen'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleFetchDatabases}
                      className="text-[11px] text-[#004B86] hover:underline font-medium cursor-pointer"
                    >
                      Lijst ophalen
                    </button>
                  )}
                </div>
              </div>

              {availableDBs.length > 0 && !manualDbInput ? (
                <select
                  id="database"
                  value={config.sqlConfig.database}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      sqlConfig: { ...config.sqlConfig, database: e.target.value }
                    })
                  }
                  className="w-full h-9 px-3 rounded-md bg-slate-50/60 border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#62B5E5]"
                >
                  <option value="">-- Selecteer een database --</option>
                  {availableDBs.map((db) => (
                    <option key={db} value={db}>
                      {db}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id="database"
                  value={config.sqlConfig.database}
                  placeholder="bijv. Ramses of ProductionDB"
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      sqlConfig: { ...config.sqlConfig, database: e.target.value }
                    })
                  }
                  className="bg-slate-50/60 border-slate-200 text-slate-800"
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="user" className="text-xs font-semibold text-slate-700">
                  Gebruikersnaam
                </Label>
                <Input
                  id="user"
                  value={config.sqlConfig.user}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      sqlConfig: { ...config.sqlConfig, user: e.target.value }
                    })
                  }
                  className="bg-slate-50/60 border-slate-200 text-slate-800"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-xs font-semibold text-slate-700">
                  Wachtwoord
                </Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showSqlPassword ? 'text' : 'password'}
                    value={config.sqlConfig.password}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        sqlConfig: { ...config.sqlConfig, password: e.target.value }
                      })
                    }
                    className="bg-slate-50/60 border-slate-200 text-slate-800 pr-9"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSqlPassword(!showSqlPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title={showSqlPassword ? 'Verberg wachtwoord' : 'Toon wachtwoord'}
                  >
                    {showSqlPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center space-x-2.5">
                <Checkbox
                  id="encrypt"
                  checked={config.sqlConfig.options.encrypt}
                  onCheckedChange={(checked) =>
                    setConfig({
                      ...config,
                      sqlConfig: {
                        ...config.sqlConfig,
                        options: { ...config.sqlConfig.options, encrypt: !!checked }
                      }
                    })
                  }
                />
                <Label htmlFor="encrypt" className="text-xs text-slate-700 cursor-pointer">
                  Versleutelde verbinding (TLS / Encrypt Connection)
                </Label>
              </div>
              <div className="flex items-center space-x-2.5">
                <Checkbox
                  id="trustCert"
                  checked={config.sqlConfig.options.trustServerCertificate}
                  onCheckedChange={(checked) =>
                    setConfig({
                      ...config,
                      sqlConfig: {
                        ...config.sqlConfig,
                        options: { ...config.sqlConfig.options, trustServerCertificate: !!checked }
                      }
                    })
                  }
                />
                <Label htmlFor="trustCert" className="text-xs text-slate-700 cursor-pointer">
                  Vertrouw intern servercertificaat (Aanbevolen voor VPN / intern netwerk)
                </Label>
              </div>
            </div>
          </div>
        </div>

        {/* Supabase Cloud Card */}
        <div className="bg-white border border-slate-200/90 border-t-4 border-t-[#62B5E5] rounded-xl p-6 shadow-2xs space-y-5">
          <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#62B5E5]/15 text-[#004B86] flex items-center justify-center shrink-0">
                <Cloud className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-bold text-slate-900">Supabase Cloud (Doel)</h3>
                  {availableTables.length > 0 && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> {availableTables.length} tabellen
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">SOL Planning &amp; Rapportage Cloud Database</p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleTestSupabase}
              disabled={testingSb}
              className="border-[#004B86]/25 text-[#004B86] hover:bg-[#eaf3fb] shrink-0"
            >
              {testingSb ? (
                <RefreshCw className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 mr-1.5 text-emerald-600" />
              )}
              Test Supabase
            </Button>
          </div>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="sb-url" className="text-xs font-semibold text-slate-700">
                Supabase Project URL
              </Label>
              <Input
                id="sb-url"
                placeholder="https://uw-project.supabase.co"
                value={config.supabaseConfig.url}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    supabaseConfig: { ...config.supabaseConfig, url: e.target.value }
                  })
                }
                className="bg-slate-50/60 border-slate-200 text-slate-800 font-mono text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sb-key" className="text-xs font-semibold text-slate-700">
                Service Role Key / API Key
              </Label>
              <div className="relative">
                <Input
                  id="sb-key"
                  type={showSbKey ? 'text' : 'password'}
                  value={config.supabaseConfig.key}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      supabaseConfig: { ...config.supabaseConfig, key: e.target.value }
                    })
                  }
                  className="bg-slate-50/60 border-slate-200 text-slate-800 font-mono text-xs pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowSbKey(!showSbKey)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  title={showSbKey ? 'Verberg API-sleutel' : 'Toon API-sleutel'}
                >
                  {showSbKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="sb-table" className="text-xs font-semibold text-slate-700">
                  Standaard doeltabel
                </Label>
                {availableTables.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setManualTableInput(!manualTableInput)}
                    className="text-[11px] text-[#004B86] hover:underline font-medium cursor-pointer"
                  >
                    {manualTableInput ? 'Kies uit bestaande tabellen' : 'Handmatig typen'}
                  </button>
                )}
              </div>

              {availableTables.length > 0 && !manualTableInput ? (
                <select
                  id="sb-table-select"
                  value={config.supabaseConfig.defaultTable || ''}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      supabaseConfig: { ...config.supabaseConfig, defaultTable: e.target.value }
                    })
                  }
                  className="w-full h-9 px-3 rounded-md bg-slate-50/60 border border-slate-200 text-sm text-slate-800 font-mono focus:outline-none focus:ring-2 focus:ring-[#62B5E5]"
                >
                  <option value="">-- Kies standaard doeltabel --</option>
                  {availableTables.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id="sb-table"
                  placeholder="bijv. Productie of Voorraad"
                  value={config.supabaseConfig.defaultTable || ''}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      supabaseConfig: { ...config.supabaseConfig, defaultTable: e.target.value }
                    })
                  }
                  className="bg-slate-50/60 border-slate-200 text-slate-800 font-mono text-xs"
                />
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-1.5">
              <Label htmlFor="sb-conn-string" className="text-xs font-semibold text-slate-700">
                PostgreSQL Connection String{' '}
                <span className="text-slate-400 font-normal">(voor automatische tabel-aanmaak)</span>
              </Label>
              <p className="text-[11px] text-slate-500">
                Optioneel: hiermee kan de app ontbrekende tabellen en kolommen automatisch in Supabase
                aanmaken (te vinden onder Supabase Settings ➔ Database).
              </p>
              <div className="relative">
                <Input
                  id="sb-conn-string"
                  type={showConnString ? 'text' : 'password'}
                  placeholder="postgresql://postgres.[project]:[wachtwoord]@aws-0-eu-central-1.pooler.supabase.com:6543/postgres"
                  value={config.supabaseConfig.connectionString || ''}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      supabaseConfig: { ...config.supabaseConfig, connectionString: e.target.value }
                    })
                  }
                  className="bg-slate-50/60 border-slate-200 text-slate-800 font-mono text-xs pr-9"
                />
                <button
                  type="button"
                  onClick={() => setShowConnString(!showConnString)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  title={showConnString ? 'Verberg connection string' : 'Toon connection string'}
                >
                  {showConnString ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Background Service & Windows Startup Card */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-lg bg-[#F26B43]/10 text-[#F26B43] flex items-center justify-center shrink-0">
            <MonitorCog className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Achtergrondservice &amp; Systeemvak (System Tray)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Bij het sluiten van het venster blijft SOL SQL Sync actief in het Windows-systeemvak zodat
              geplande synchronisaties voor Voorraad en Productie ononderbroken doorgaan.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2.5 bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-lg shrink-0">
          <Checkbox
            id="autolaunch"
            checked={autoLaunch}
            onCheckedChange={(checked) => setAutoLaunch(!!checked)}
          />
          <Label
            htmlFor="autolaunch"
            className="text-xs font-semibold text-slate-800 cursor-pointer"
          >
            Automatisch starten met Windows
          </Label>
        </div>
      </div>
    </div>
  )
}
