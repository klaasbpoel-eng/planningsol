import { useCallback, useEffect, useMemo, useState } from "react";
import { PageLayout } from "@/components/layout/PageLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import type { AppRole } from "@/hooks/useUserPermissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileDown,
  Lock,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { WeeklyKickoffDialog } from "@/components/weekaftrap/WeeklyKickoffDialog";
import {
  exportBlankWeeklyKickoffPdf,
  exportWeeklyKickoffPdf,
} from "@/lib/pdf/weeklyKickoffPdf";
import {
  kickoffSummaryStats,
  locationLabel,
  type ProductionLocationCode,
  type WeeklyKickoff,
} from "@/lib/weeklyKickoff";

const WeeklyKickoffPage = () => (
  <ProtectedRoute>
    {({ user, role, isAdmin }) => (
      <WeeklyKickoffContent
        userId={user.id}
        userEmail={user.email}
        role={role}
        isAdmin={isAdmin}
      />
    )}
  </ProtectedRoute>
);

function formatNlDate(s: string): string {
  const parts = s.slice(0, 10).split("-");
  if (parts.length !== 3) return s;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function WeeklyKickoffContent({
  userId,
  userEmail,
  role,
  isAdmin,
}: {
  userId: string;
  userEmail?: string;
  role: AppRole;
  isAdmin: boolean;
}) {
  const canManage = isAdmin || role === "supervisor";
  const [kickoffs, setKickoffs] = useState<WeeklyKickoff[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);

  const [locationFilter, setLocationFilter] = useState<"all" | ProductionLocationCode>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "draft" | "finalized">("all");
  const [yearFilter, setYearFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<WeeklyKickoff | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WeeklyKickoff | null>(null);
  const [blankExporting, setBlankExporting] = useState(false);

  const fetchKickoffs = useCallback(async () => {
    try {
      setLoading(true);
      setTableMissing(false);
      const { data, error } = await supabase
        .from("weekly_kickoffs" as any)
        .select("*")
        .order("meeting_date", { ascending: false })
        .order("created_at", { ascending: false });

      if (error) {
        if (error.code === "PGRST205" || error.code === "42P01" || String(error.message).includes("weekly_kickoffs")) {
          setTableMissing(true);
          setKickoffs([]);
          return;
        }
        throw error;
      }
      setKickoffs((data as unknown as WeeklyKickoff[]) || []);
    } catch (err) {
      console.error("Error fetching weekly kickoffs:", err);
      toast.error("Kon weekaftrappen niet laden.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchKickoffs();
  }, [fetchKickoffs]);

  const years = useMemo(() => {
    const set = new Set<string>(kickoffs.map((k) => String(k.iso_year)));
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [kickoffs]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return kickoffs.filter((k) => {
      if (locationFilter !== "all" && k.location !== locationFilter) return false;
      if (statusFilter !== "all" && k.status !== statusFilter) return false;
      if (yearFilter !== "all" && String(k.iso_year) !== yearFilter) return false;
      if (!q) return true;
      const hay = [
        k.doc_code,
        k.chair_name,
        k.meeting_place ?? "",
        ...(k.topics ?? []).map((t) => `${t.title} ${t.notes}`),
        ...(k.toolboxes ?? []).map((t) => t.title),
        ...(k.actions ?? []).map((a) => `${a.description} ${a.owner_name}`),
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [kickoffs, locationFilter, statusFilter, yearFilter, searchQuery]);

  const stats = useMemo(() => kickoffSummaryStats(kickoffs), [kickoffs]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const { error } = await supabase
        .from("weekly_kickoffs" as any)
        .delete()
        .eq("id", deleteTarget.id);
      if (error) throw error;
      toast.success(`Concept ${deleteTarget.doc_code} verwijderd.`);
      setDeleteTarget(null);
      fetchKickoffs();
    } catch (err: any) {
      console.error("Delete error:", err);
      toast.error(err?.message || "Verwijderen mislukt.");
    }
  };

  const handleBlankPdf = async () => {
    try {
      setBlankExporting(true);
      await exportBlankWeeklyKickoffPdf(locationFilter === "sol_tilburg" ? "sol_tilburg" : "sol_emmen");
    } catch (err) {
      console.error("Blank PDF error:", err);
      toast.error("Blanco formulier kon niet worden aangemaakt.");
    } finally {
      setBlankExporting(false);
    }
  };

  return (
    <PageLayout
      userEmail={userEmail}
      role={role}
      isAdmin={isAdmin}
      title="Weekaftrap & Toolboxregistratie"
      description="Wekelijkse vastlegging van het productieoverleg conform ISO 9001, ISO 45001 en EU GMP (ALCOA+)."
      titleIcon={<ClipboardCheck />}
      actions={
        <>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={handleBlankPdf} disabled={blankExporting}>
            <FileDown className="h-4 w-4" />
            Blanco formulier PDF
          </Button>
          {canManage && (
            <Button
              size="sm"
              className="gap-1.5"
              disabled={tableMissing}
              onClick={() => {
                setEditing(null);
                setDialogOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Nieuwe weekaftrap
            </Button>
          )}
        </>
      }
    >
      {tableMissing && (
        <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-950 dark:text-amber-100 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <p className="font-semibold">Database-tabel `weekly_kickoffs` ontbreekt nog</p>
            <p className="text-xs leading-relaxed">
              Voer migratie <code className="font-mono bg-background/60 px-1 rounded">supabase/migrations/20261223000007_create_weekly_kickoffs.sql</code> eenmalig uit in de Supabase SQL Editor om weekaftrappen digitaal op te slaan. Het <strong>Blanco formulier PDF</strong> werkt direct al.
            </p>
          </div>
        </div>
      )}

      {/* KPI-rij */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <Card className="border-t-[2.5px] border-t-success">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#1c4a81]/80 dark:text-sol-sky uppercase tracking-[0.04em]">Vastgesteld</p>
              <p className="text-2xl font-bold font-display tabular-nums mt-1 text-foreground">{stats.finalized}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{stats.drafts} in concept</p>
            </div>
            <div className="h-10 w-10 rounded-[5px] border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-t-[2.5px] border-t-[#1c4a81] dark:border-t-sol-sky">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#1c4a81]/80 dark:text-sol-sky uppercase tracking-[0.04em]">Deze maand</p>
              <p className="text-2xl font-bold font-display tabular-nums mt-1 text-foreground">{stats.thisMonthCount}</p>
              <p className="text-xs text-muted-foreground mt-0.5">weekaftrappen</p>
            </div>
            <div className="h-10 w-10 rounded-[5px] border border-[#1c4a81]/18 bg-[#1c4a81]/10 text-[#1c4a81] dark:bg-sol-sky/15 dark:text-sol-sky flex items-center justify-center shrink-0">
              <Calendar className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-t-[2.5px] border-t-[#f2ca48]">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#1c4a81]/80 dark:text-sol-sky uppercase tracking-[0.04em]">Open acties</p>
              <p className="text-2xl font-bold font-display tabular-nums mt-1 text-foreground">{stats.openActions}</p>
              <p className="text-xs text-muted-foreground mt-0.5">uit laatste verslag/locatie</p>
            </div>
            <div className="h-10 w-10 rounded-[5px] border border-amber-500/25 bg-amber-500/12 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-t-[2.5px] border-t-[#8bb8e8]">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#1c4a81]/80 dark:text-sol-sky uppercase tracking-[0.04em]">Toolboxen</p>
              <p className="text-2xl font-bold font-display tabular-nums mt-1 text-foreground">{stats.toolboxesCount}</p>
              <p className="text-xs text-muted-foreground mt-0.5">gekoppeld aan verslagen</p>
            </div>
            <div className="h-10 w-10 rounded-[5px] border border-[#1c4a81]/18 bg-[#1c4a81]/10 text-[#1c4a81] dark:bg-sol-sky/15 dark:text-sol-sky flex items-center justify-center shrink-0">
              <BookOpen className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 mb-4 items-stretch sm:items-center">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Zoek op code, onderwerp, toolbox of actie..."
            className="pl-9 bg-card"
          />
        </div>
        <Select value={locationFilter} onValueChange={(v) => setLocationFilter(v as any)}>
          <SelectTrigger className="w-full sm:w-[155px] bg-card">
            <SelectValue placeholder="Vestiging" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Alle vestigingen</SelectItem>
            <SelectItem value="sol_emmen">SOL Emmen</SelectItem>
            <SelectItem value="sol_tilburg">SOL Tilburg</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
          <SelectTrigger className="w-full sm:w-[145px] bg-card">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Alle statussen</SelectItem>
            <SelectItem value="finalized">Vastgesteld</SelectItem>
            <SelectItem value="draft">Concept</SelectItem>
          </SelectContent>
        </Select>
        {years.length > 0 && (
          <Select value={yearFilter} onValueChange={setYearFilter}>
            <SelectTrigger className="w-full sm:w-[115px] bg-card">
              <SelectValue placeholder="Jaar" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle jaren</SelectItem>
              {years.map((y) => (
                <SelectItem key={y} value={y}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Overzichtstabel */}
      <Card>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Documentcode</TableHead>
                <TableHead>Datum / Week</TableHead>
                <TableHead>Vestiging</TableHead>
                <TableHead>Voorzitter</TableHead>
                <TableHead className="text-center">Toolboxen</TableHead>
                <TableHead className="text-center">Aanwezig</TableHead>
                <TableHead className="text-center">Open acties</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Acties</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-10 text-muted-foreground text-sm">
                    Weekaftrappen laden...
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-12 text-muted-foreground text-sm">
                    <ClipboardCheck className="h-8 w-8 mx-auto mb-2 opacity-35" />
                    <div>Nog geen weekaftrappen vastgelegd voor deze selectie.</div>
                    {canManage && !tableMissing && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-3 gap-1.5"
                        onClick={() => {
                          setEditing(null);
                          setDialogOpen(true);
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Eerste weekaftrap aanmaken
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((k) => {
                  const present = (k.attendees || []).filter((a) => a.present).length;
                  const openAct = (k.actions || []).filter((a) => a.status !== "done" && a.description.trim()).length;
                  return (
                    <TableRow key={k.id} className="hover:bg-muted/40">
                      <TableCell className="font-mono text-xs font-semibold whitespace-nowrap">
                        {k.doc_code}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="text-sm font-medium tabular-nums">{formatNlDate(k.meeting_date)}</div>
                        <div className="text-xs text-muted-foreground">Week {String(k.iso_week).padStart(2, "0")} · {k.iso_year}</div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            k.location === "sol_emmen"
                              ? "border-sol-coral/35 bg-sol-coral/10 text-orange-900 dark:text-orange-200 whitespace-nowrap"
                              : "border-sol-blue/30 bg-sol-blue/10 text-sol-blue dark:text-sol-sky whitespace-nowrap"
                          }
                        >
                          {locationLabel(k.location)}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm">{k.chair_name}</TableCell>
                      <TableCell className="text-center tabular-nums text-sm">
                        {k.toolboxes?.length || 0}
                      </TableCell>
                      <TableCell className="text-center tabular-nums text-sm">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5 text-muted-foreground" />
                          {present}/{k.attendees?.length || 0}
                        </span>
                      </TableCell>
                      <TableCell className="text-center tabular-nums">
                        {openAct > 0 ? (
                          <Badge variant="outline" className="border-sol-coral/40 bg-sol-coral/10 text-orange-900 dark:text-orange-200">
                            {openAct}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">0</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            k.status === "finalized"
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 gap-1 whitespace-nowrap"
                              : "border-sol-coral/40 bg-sol-coral/10 text-orange-900 dark:text-orange-200 whitespace-nowrap"
                          }
                        >
                          {k.status === "finalized" ? <><Lock className="h-3 w-3" /> Vastgesteld</> : "Concept"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-xs"
                            onClick={() => {
                              setEditing(k);
                              setDialogOpen(true);
                            }}
                          >
                            {k.status === "finalized" || !canManage ? "Openen" : <><Pencil className="h-3.5 w-3.5" /> Bewerken</>}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title="Download audit-PDF"
                            onClick={() => exportWeeklyKickoffPdf(k)}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                          {canManage && k.status === "draft" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-destructive"
                              title="Verwijder concept"
                              onClick={() => setDeleteTarget(k)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      <WeeklyKickoffDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        existing={editing}
        allKickoffs={kickoffs}
        defaultLocation={locationFilter === "sol_tilburg" ? "sol_tilburg" : "sol_emmen"}
        currentUserId={userId}
        currentUserEmail={userEmail}
        canManage={canManage}
        onSaved={fetchKickoffs}
      />

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Concept verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Weet je zeker dat je concept <strong>{deleteTarget?.doc_code}</strong> wilt verwijderen? Vastgestelde verslagen worden nooit verwijderd.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Verwijderen</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageLayout>
  );
}

export default WeeklyKickoffPage;
