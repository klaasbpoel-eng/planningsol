import { useEffect, useState, useMemo, useCallback } from 'react'
import {
  Activity,
  Trash2,
  CheckCircle2,
  XCircle,
  Info,
  Search,
  RefreshCw,
  Copy,
  Clock,
  Check
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

export function LogsView() {
  const [logs, setLogs] = useState<any[]>([])
  const [filterStatus, setFilterStatus] = useState<string>('all')
  const [filterTrigger, setFilterTrigger] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedLog, setSelectedLog] = useState<any | null>(null)
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const fetchLogs = useCallback(async () => {
    try {
      const settings = await window.api?.getSettings()
      setLogs(settings?.syncLogs || [])
    } catch (error) {
      console.error('Failed to fetch logs:', error)
    }
  }, [])

  useEffect(() => {
    fetchLogs()
    const timer = setInterval(() => {
      if (!document.hidden) void fetchLogs()
    }, 30_000)
    const onVisibility = () => {
      if (!document.hidden) void fetchLogs()
    }
    document.addEventListener('visibilitychange', onVisibility)
    const unsub = window.api?.onSyncStatus?.(() => {
      fetchLogs()
    })
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisibility)
      if (unsub) unsub()
    }
  }, [fetchLogs])

  const handleClearLogs = async () => {
    try {
      await window.api?.clearLogs?.()
      setLogs([])
      setConfirmClearOpen(false)
      toast.success('Synchronisatielogboek is gewist.')
    } catch {
      toast.error('Kon logboek niet wissen.')
    }
  }

  const handleCopyMessage = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      toast.success('Melding gekopieerd naar klembord')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Kopiëren mislukt')
    }
  }

  const formatTime = (isoString: string) => {
    return new Date(isoString).toLocaleString('nl-NL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    })
  }

  const formatDuration = (ms?: number) => {
    if (ms === undefined || ms === null) return '—'
    if (ms < 1000) return `${ms} ms`
    return `${(ms / 1000).toFixed(1).replace('.', ',')} s`
  }

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return logs.filter((log) => {
      if (filterStatus !== 'all' && log.status !== filterStatus) return false
      if (filterTrigger !== 'all' && (log.trigger || 'scheduled') !== filterTrigger) return false
      if (q) {
        const hay = `${log.name || ''} ${log.targetTable || ''} ${log.message || ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [logs, filterStatus, filterTrigger, searchQuery])

  const { successCount, errorCount, totalSyncedRows } = useMemo(() => {
    let success = 0
    let errors = 0
    let totalRows = 0
    for (const l of logs) {
      if (l.status === 'success') success++
      else if (l.status === 'error') errors++
      totalRows += l.rowsSynced || 0
    }
    return { successCount: success, errorCount: errors, totalSyncedRows: totalRows }
  }, [logs])

  return (
    <div className="max-w-7xl w-full mx-auto h-full flex flex-col gap-4 min-h-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shrink-0">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#1c4a81]">
            <span>SOL Nederland</span>
            <span className="text-slate-300">•</span>
            <span>Activiteiten &amp; Diagnose</span>
          </div>
          <h2 className="text-2xl font-bold text-slate-900 mt-0.5">Synchronisatielogs</h2>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchLogs}
            className="h-9 bg-white border-slate-200 text-slate-700 hover:bg-slate-50 gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#1c4a81]" />
            Vernieuwen
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setConfirmClearOpen(true)}
            disabled={logs.length === 0}
            className="h-9 bg-white border-rose-200 text-rose-600 hover:bg-rose-50 gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Logboek wissen
          </Button>
        </div>
      </div>

      {/* Summary Strip + Filters */}
      <div className="bg-white border border-slate-200/90 rounded-xl p-3.5 shadow-2xs flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 flex-wrap text-xs">
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 font-semibold">
            Totaal: {logs.length}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
            Geslaagd: {successCount}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 border border-rose-200 font-semibold">
            Fouten: {errorCount}
          </span>
          <span className="px-2.5 py-1 rounded-full bg-[#eaf3fb] text-[#1c4a81] font-semibold tabular-nums">
            Verwerkte rijen: {totalSyncedRows.toLocaleString('nl-NL')}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative w-60">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Zoek op pipeline, tabel of tekst..."
              className="h-9 pl-8 text-xs bg-slate-50 border-slate-200"
            />
          </div>

          <Select value={filterStatus} onValueChange={setFilterStatus}>
            <SelectTrigger className="w-[145px] h-9 bg-slate-50 border-slate-200 text-slate-700 text-xs">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent className="bg-white border-slate-200 text-slate-800">
              <SelectItem value="all">Alle statussen</SelectItem>
              <SelectItem value="success">Alleen geslaagd</SelectItem>
              <SelectItem value="error">Alleen fouten</SelectItem>
            </SelectContent>
          </Select>

          <Select value={filterTrigger} onValueChange={setFilterTrigger}>
            <SelectTrigger className="w-[145px] h-9 bg-slate-50 border-slate-200 text-slate-700 text-xs">
              <SelectValue placeholder="Trigger" />
            </SelectTrigger>
            <SelectContent className="bg-white border-slate-200 text-slate-800">
              <SelectItem value="all">Alle triggers</SelectItem>
              <SelectItem value="scheduled">Automatisch</SelectItem>
              <SelectItem value="manual">Handmatig</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table Container */}
      <div className="flex-1 bg-white border border-slate-200/90 rounded-xl shadow-2xs overflow-hidden flex flex-col min-h-0">
        {filteredLogs.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 gap-2 p-8">
            <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
              <Activity className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-600">
              {logs.length === 0
                ? 'Nog geen synchronisatie-activiteit geregistreerd'
                : 'Geen logregels gevonden voor het huidige filter'}
            </p>
            <p className="text-xs text-slate-400">
              Zodra geplande of handmatige pipelines draaien verschijnen de resultaten hier direct.
            </p>
          </div>
        ) : (
          <ScrollArea className="flex-1 min-h-0">
            <Table>
              <TableHeader className="bg-slate-50 sticky top-0 z-10 shadow-[0_1px_0_0_#e2e8f0]">
                <TableRow className="border-slate-200 hover:bg-transparent">
                  <TableHead className="w-14 text-center text-xs font-semibold text-slate-600">
                    Status
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600">Tijdstip</TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600">Pipeline</TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600">Doeltabel</TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600">Trigger</TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600 text-right">
                    Duur
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600 text-right">
                    Rijen
                  </TableHead>
                  <TableHead className="text-xs font-semibold text-slate-600 w-[34%]">
                    Melding
                  </TableHead>
                  <TableHead className="w-10 text-center"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredLogs.map((log) => (
                  <TableRow
                    key={log.id}
                    className="border-slate-100 cursor-pointer hover:bg-[#f4f9fe] transition-colors"
                    onClick={() => setSelectedLog(log)}
                  >
                    <TableCell className="text-center py-2.5">
                      {log.status === 'success' ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 mx-auto" />
                      ) : (
                        <XCircle className="w-4 h-4 text-rose-600 mx-auto" />
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-slate-500 tabular-nums py-2.5">
                      {formatTime(log.timestamp)}
                    </TableCell>
                    <TableCell className="font-semibold text-xs text-slate-800 py-2.5">
                      {log.name || 'Handmatige Sync'}
                    </TableCell>
                    <TableCell className="py-2.5">
                      <span className="bg-[#eaf3fb] text-[#1c4a81] px-2 py-0.5 rounded text-xs font-mono font-medium">
                        {log.targetTable || 'Onbekend'}
                      </span>
                    </TableCell>
                    <TableCell className="py-2.5">
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                          log.trigger === 'manual'
                            ? 'bg-amber-50 border-amber-200 text-amber-800'
                            : 'bg-slate-100 border-slate-200 text-slate-600'
                        }`}
                      >
                        {log.trigger === 'manual' ? 'Handmatig' : 'Gepland'}
                      </span>
                    </TableCell>
                    <TableCell className="text-right text-xs text-slate-500 font-mono tabular-nums py-2.5">
                      {formatDuration(log.durationMs)}
                    </TableCell>
                    <TableCell className="text-right text-xs font-semibold text-slate-800 tabular-nums py-2.5">
                      {(log.rowsSynced || 0).toLocaleString('nl-NL')}
                    </TableCell>
                    <TableCell className="max-w-md truncate text-xs py-2.5" title={log.message || ''}>
                      <span className={log.status === 'error' ? 'text-rose-600 font-medium' : 'text-slate-500'}>
                        {log.message ||
                          (log.status === 'success' ? 'Succesvol afgerond' : 'Mislukt')}
                      </span>
                    </TableCell>
                    <TableCell className="text-center py-2.5">
                      <Info className="w-4 h-4 text-slate-400 mx-auto" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ScrollArea>
        )}
      </div>

      {/* Log Detail Modal */}
      <Dialog open={!!selectedLog} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="sm:max-w-[600px] bg-white border-slate-200 text-slate-800">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              {selectedLog?.status === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-600" />
              )}
              Synchronisatiedetails
            </DialogTitle>
            <DialogDescription className="text-slate-500">
              Vastgelegd op {selectedLog && formatTime(selectedLog.timestamp)}
            </DialogDescription>
          </DialogHeader>

          {selectedLog && (
            <div className="space-y-4 py-2">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs">
                <div>
                  <span className="text-slate-400 font-medium block">Pipeline</span>
                  <span className="font-bold text-slate-900 mt-0.5 block">
                    {selectedLog.name || 'Handmatige Sync'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Supabase Doeltabel</span>
                  <span className="font-mono font-semibold text-[#1c4a81] mt-0.5 block">
                    {selectedLog.targetTable || 'Onbekend'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Status</span>
                  <span
                    className={`font-bold mt-0.5 block ${
                      selectedLog.status === 'success' ? 'text-emerald-600' : 'text-rose-600'
                    }`}
                  >
                    {selectedLog.status === 'success' ? 'GESLAAGD' : 'FOUT'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Gesynchroniseerde rijen</span>
                  <span className="font-bold text-slate-900 mt-0.5 block tabular-nums">
                    {(selectedLog.rowsSynced || 0).toLocaleString('nl-NL')}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Uitvoerduur</span>
                  <span className="font-mono text-slate-700 mt-0.5 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    {formatDuration(selectedLog.durationMs)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 font-medium block">Trigger</span>
                  <span className="text-slate-700 font-medium mt-0.5 block">
                    {selectedLog.trigger === 'manual' ? 'Handmatig gestart' : 'Achtergrond-planner'}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Volledige melding</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopyMessage(selectedLog.message || '')}
                    className="h-7 text-xs border-slate-200 gap-1.5"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Gekopieerd' : 'Kopieer melding'}
                  </Button>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-3.5 max-h-52 overflow-y-auto">
                  <pre
                    className={`text-xs whitespace-pre-wrap font-mono select-text ${
                      selectedLog.status === 'error' ? 'text-rose-300' : 'text-slate-200'
                    }`}
                  >
                    {selectedLog.message ||
                      (selectedLog.status === 'success'
                        ? 'Synchronisatie zonder waarschuwingen uitgevoerd.'
                        : 'Geen aanvullende foutmelding beschikbaar.')}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Clear Logs Confirmation Modal */}
      <Dialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <DialogContent className="sm:max-w-[420px] bg-white border-slate-200 text-slate-800">
          <DialogHeader>
            <DialogTitle className="text-slate-900">Synchronisatielogboek wissen?</DialogTitle>
            <DialogDescription className="text-slate-500">
              Alle {logs.length} geregistreerde logregels worden lokaal verwijderd. Actieve pipelines
              en gesynchroniseerde gegevens in Supabase blijven ongewijzigd.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmClearOpen(false)}
              className="border-slate-200 text-slate-700"
            >
              Annuleren
            </Button>
            <Button
              variant="destructive"
              onClick={handleClearLogs}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              Logboek wissen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
