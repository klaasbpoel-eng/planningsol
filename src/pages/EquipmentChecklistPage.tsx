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
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  FileDown,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Trash2,
  XCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { EquipmentChecklistDialog } from "@/components/checklist/EquipmentChecklistDialog";
import {
  exportBlankEquipmentChecklistPdf,
  exportEquipmentChecklistPdf,
} from "@/lib/pdf/equipmentChecklistPdf";
import {
  fetchAllChecklistAttachments,
  type EquipmentChecklistAttachment,
} from "@/lib/equipmentChecklistAttachments";
import {
  CHECKLIST_DOC_CODE,
  CHECKLIST_TABLE,
  checklistSummaryStats,
  countNonConform,
  locationLabel,
  rowToChecklist,
  type ChecklistLocation,
  type EquipmentChecklist,
} from "@/lib/equipmentChecklist";

const EquipmentChecklistPage = () => (
  <ProtectedRoute>
    {({ user, role, isAdmin }) => (
      <EquipmentChecklistContent
        userId={user.id}
        userEmail={user.email}
        role={role}
        isAdmin={isAdmin}
      />
    )}
  </ProtectedRoute>
);

function formatNlDate(s: string): string {
  if (!s) return "—";
  const parts = s.slice(0, 10).split("-");
  if (parts.length !== 3) return s;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

function EquipmentChecklistContent({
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
  const canEdit = isAdmin || role === "supervisor";
  const canFinalize = isAdmin || role === "supervisor";

  const [items, setItems] = useState<EquipmentChecklist[]>([]);
  const [attachmentsByChecklist, setAttachmentsByChecklist] = useState<
    Record<string, EquipmentChecklistAttachment[]>
  >({});
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);

  const [locationFilter, setLocationFilter] = useState<"all" | ChecklistLocation>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "concept" | "vrijgegeven" | "afgekeurd">("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<EquipmentChecklist | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<EquipmentChecklist | null>(null);
  const [blankExporting, setBlankExporting] = useState(false);

  const fetchItems = useCallback(async () => {
    try {
      setLoading(true);
      setTableMissing(false);
      const { data, error } = await supabase
        .from(CHECKLIST_TABLE as any)
        .select("*")
        .order("received_date", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false });

      if (error) {
        if (
          error.code === "PGRST205" ||
          error.code === "42P01" ||
          String(error.message).includes(CHECKLIST_TABLE)
        ) {
          setTableMissing(true);
          setItems([]);
          return;
        }
        throw error;
      }
      setItems(((data as any[]) || []).map(rowToChecklist));
      try {
        const allAtts = await fetchAllChecklistAttachments();
        const grouped: Record<string, EquipmentChecklistAttachment[]> = {};
        for (const att of allAtts) {
          if (!grouped[att.checklist_id]) grouped[att.checklist_id] = [];
          grouped[att.checklist_id].push(att);
        }
        setAttachmentsByChecklist(grouped);
      } catch (attErr) {
        console.warn("Kon bijlagen niet laden:", attErr);
        setAttachmentsByChecklist({});
      }
    } catch (err) {
      console.error("Error fetching equipment checklists:", err);
      toast.error("Kon cilindercontroles niet laden.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (locationFilter !== "all" && item.location !== locationFilter) return false;
      if (statusFilter === "concept" && item.status !== "concept") return false;
      if (statusFilter === "vrijgegeven" && !(item.status === "afgerond" && item.qc_decision === "vrijgegeven")) {
        return false;
      }
      if (statusFilter === "afgekeurd" && !(item.status === "afgerond" && item.qc_decision === "afgekeurd")) {
        return false;
      }
      if (!q) return true;
      const hay = [
        item.order_number,
        item.supplier,
        item.owner,
        item.cylinder_serial_number,
        item.bundle_serial_number,
        item.valve_serial_number,
        item.inspector_name,
        item.qc_name,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, locationFilter, statusFilter, searchQuery]);

  const stats = useMemo(() => checklistSummaryStats(items), [items]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const { error } = await supabase
        .from(CHECKLIST_TABLE as any)
        .delete()
        .eq("id", deleteTarget.id);
      if (error) throw error;
      toast.success("Concept-controle verwijderd.");
      setDeleteTarget(null);
      fetchItems();
    } catch (err: any) {
      console.error("Delete error:", err);
      toast.error(err?.message || "Verwijderen mislukt.");
    }
  };

  const handleBlankPdf = async () => {
    try {
      setBlankExporting(true);
      await exportBlankEquipmentChecklistPdf();
    } catch (err) {
      console.error("Blank PDF error:", err);
      toast.error("Leeg formulier kon niet worden aangemaakt.");
    } finally {
      setBlankExporting(false);
    }
  };

  const renderStatusBadge = (item: EquipmentChecklist) => {
    if (item.status === "concept") {
      return (
        <Badge
          variant="outline"
          className="border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200 gap-1 whitespace-nowrap"
        >
          <Clock className="h-3 w-3" />
          Concept
        </Badge>
      );
    }
    if (item.qc_decision === "vrijgegeven") {
      return (
        <Badge
          variant="outline"
          className="border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 gap-1 whitespace-nowrap"
        >
          <Lock className="h-3 w-3" />
          Vrijgegeven
        </Badge>
      );
    }
    return (
      <Badge
        variant="outline"
        className="border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-200 gap-1 whitespace-nowrap"
      >
        <XCircle className="h-3 w-3" />
        Afgekeurd
      </Badge>
    );
  };

  return (
    <PageLayout
      userEmail={userEmail}
      role={role}
      isAdmin={isAdmin}
      title="Cilinder-, bundel- & afsluitercontrole"
      description={`Digitaal registreren en afdrukken als PDF conform ${CHECKLIST_DOC_CODE} (ALCOA+).`}
      titleIcon={<ClipboardCheck />}
      actions={
        <>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={handleBlankPdf}
            disabled={blankExporting}
          >
            <FileDown className="h-4 w-4" />
            Leeg formulier (PDF)
          </Button>
          {canEdit && (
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
              Nieuwe controle
            </Button>
          )}
        </>
      }
    >
      {tableMissing && (
        <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-950 dark:text-amber-100 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <p className="font-semibold">Database-tabel `{CHECKLIST_TABLE}` ontbreekt nog</p>
            <p className="text-xs leading-relaxed">
              Voer migratie <code className="font-mono bg-background/60 px-1 rounded">supabase/migrations/20261224000001_create_equipment_checklists.sql</code> uit in Supabase. Het <strong>Leeg formulier (PDF)</strong> werkt direct al.
            </p>
          </div>
        </div>
      )}

      {/* KPI-strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
        <Card className="border-t-[2.5px] border-t-[#1c4a81] dark:border-t-sol-sky">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#1c4a81]/80 dark:text-sol-sky uppercase tracking-[0.04em]">Totaal</p>
              <p className="text-2xl font-bold font-display tabular-nums mt-1 text-foreground">{stats.total}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{CHECKLIST_DOC_CODE}</p>
            </div>
            <div className="h-10 w-10 rounded-[5px] border border-[#1c4a81]/18 bg-[#1c4a81]/10 text-[#1c4a81] dark:bg-sol-sky/15 dark:text-sol-sky flex items-center justify-center shrink-0">
              <ClipboardCheck className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-t-[2.5px] border-t-[#f2ca48]">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#1c4a81]/80 dark:text-sol-sky uppercase tracking-[0.04em]">Concept</p>
              <p className="text-2xl font-bold font-display tabular-nums mt-1 text-foreground">{stats.draft}</p>
              <p className="text-xs text-muted-foreground mt-0.5">wacht op QC</p>
            </div>
            <div className="h-10 w-10 rounded-[5px] border border-amber-500/25 bg-amber-500/12 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-t-[2.5px] border-t-success">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#1c4a81]/80 dark:text-sol-sky uppercase tracking-[0.04em]">Vrijgegeven</p>
              <p className="text-2xl font-bold font-display tabular-nums mt-1 text-foreground">{stats.released}</p>
              <p className="text-xs text-muted-foreground mt-0.5">definitief afgerond</p>
            </div>
            <div className="h-10 w-10 rounded-[5px] border border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
        <Card className="border-t-[2.5px] border-t-destructive">
          <CardContent className="p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-[#1c4a81]/80 dark:text-sol-sky uppercase tracking-[0.04em]">Afgekeurd</p>
              <p className="text-2xl font-bold font-display tabular-nums mt-1 text-foreground">{stats.rejected}</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                {stats.withNonConform} met afwijking
              </p>
            </div>
            <div className="h-10 w-10 rounded-[5px] border border-destructive/20 bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
              <XCircle className="h-5 w-5" />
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
            placeholder="Zoek op ordernr., leverancier of serienummer..."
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
          <SelectTrigger className="w-full sm:w-[155px] bg-card">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Alle statussen</SelectItem>
            <SelectItem value="concept">Concept</SelectItem>
            <SelectItem value="vrijgegeven">Vrijgegeven</SelectItem>
            <SelectItem value="afgekeurd">Afgekeurd</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Mobiele kaarten */}
      <div className="space-y-3 md:hidden">
        {loading ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              Controles laden...
            </CardContent>
          </Card>
        ) : filtered.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground space-y-2">
              <ClipboardCheck className="h-8 w-8 mx-auto opacity-35" />
              <div>Nog geen controles gevonden.</div>
            </CardContent>
          </Card>
        ) : (
          filtered.map((item) => {
            const nc = countNonConform(item);
            const serial = item.cylinder_serial_number || item.bundle_serial_number || item.valve_serial_number;
            const atts = attachmentsByChecklist[item.id] ?? [];
            return (
              <Card key={item.id}>
                <CardContent className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate">
                        {item.order_number || item.supplier || serial || "Controle"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatNlDate(item.received_date)} · {locationLabel(item.location)}
                      </p>
                    </div>
                    {renderStatusBadge(item)}
                  </div>
                  <div className="text-xs text-muted-foreground space-y-0.5">
                    {item.supplier && <div>Leverancier: {item.supplier}</div>}
                    {serial && <div>Serienr.: {serial}</div>}
                    {item.quantity != null && <div>Aantal: {item.quantity} st.</div>}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {nc > 0 && (
                      <Badge
                        variant="outline"
                        className="border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-200 gap-1"
                      >
                        <AlertTriangle className="h-3 w-3" />
                        {nc} niet conform
                      </Badge>
                    )}
                    {atts.length > 0 && (
                      <Badge variant="outline" className="gap-1 text-muted-foreground">
                        <Paperclip className="h-3 w-3" />
                        {atts.length} PDF
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1 h-10 gap-1.5"
                      onClick={() => {
                        setEditing(item);
                        setDialogOpen(true);
                      }}
                    >
                      {item.status === "afgerond" || !canEdit ? "Bekijken" : <><Pencil className="h-3.5 w-3.5" /> Bewerken</>}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-10 gap-1.5"
                      onClick={() => exportEquipmentChecklistPdf(item, atts)}
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </Button>
                    {canEdit && item.status === "concept" && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-10 w-10 text-muted-foreground hover:text-destructive"
                        title="Verwijder concept"
                        onClick={() => setDeleteTarget(item)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })
        )}
      </div>

      {/* Desktop tabel */}
      <Card className="hidden md:block">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Ordernr. SOL NL</TableHead>
                <TableHead>Leverancier</TableHead>
                <TableHead>Ontvangst</TableHead>
                <TableHead>Vestiging</TableHead>
                <TableHead>Serienummer</TableHead>
                <TableHead className="text-center">Aantal</TableHead>
                <TableHead className="text-center">Afwijkingen</TableHead>
                <TableHead>Status / QC</TableHead>
                <TableHead className="text-right">Acties</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-10 text-muted-foreground text-sm">
                    Controles laden...
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center py-12 text-muted-foreground text-sm">
                    <ClipboardCheck className="h-8 w-8 mx-auto mb-2 opacity-35" />
                    <div>Nog geen controles vastgelegd voor deze selectie.</div>
                    {canEdit && !tableMissing && (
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
                        Eerste controle aanmaken
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((item) => {
                  const nc = countNonConform(item);
                  const atts = attachmentsByChecklist[item.id] ?? [];
                  const serial =
                    item.cylinder_serial_number ||
                    item.bundle_serial_number ||
                    item.valve_serial_number ||
                    "—";
                  return (
                    <TableRow key={item.id} className="hover:bg-muted/40">
                      <TableCell className="font-mono text-xs font-semibold whitespace-nowrap">
                        {item.order_number || "—"}
                      </TableCell>
                      <TableCell className="text-sm">{item.supplier || "—"}</TableCell>
                      <TableCell className="whitespace-nowrap text-sm tabular-nums">
                        {formatNlDate(item.received_date)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            item.location === "sol_emmen"
                              ? "border-sol-coral/35 bg-sol-coral/10 text-orange-900 dark:text-orange-200 whitespace-nowrap"
                              : "border-sol-blue/30 bg-sol-blue/10 text-sol-blue dark:text-sol-sky whitespace-nowrap"
                          }
                        >
                          {locationLabel(item.location)}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs max-w-[160px] truncate">
                        {serial}
                      </TableCell>
                      <TableCell className="text-center tabular-nums text-sm">
                        {item.quantity ?? "—"}
                      </TableCell>
                      <TableCell className="text-center tabular-nums">
                        {nc > 0 ? (
                          <Badge
                            variant="outline"
                            className="border-red-500/40 bg-red-500/10 text-red-800 dark:text-red-200"
                          >
                            {nc}
                          </Badge>
                        ) : (
                          <span className="text-xs text-muted-foreground">0</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="inline-flex items-center gap-1.5">
                          {renderStatusBadge(item)}
                          {atts.length > 0 && (
                            <Badge
                              variant="outline"
                              className="gap-1 px-1.5 text-[11px] text-muted-foreground"
                              title={atts.map((a) => a.file_name).join(", ")}
                            >
                              <Paperclip className="h-3 w-3" />
                              {atts.length}
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-xs"
                            onClick={() => {
                              setEditing(item);
                              setDialogOpen(true);
                            }}
                          >
                            {item.status === "afgerond" || !canEdit ? (
                              "Bekijken"
                            ) : (
                              <>
                                <Pencil className="h-3.5 w-3.5" /> Bewerken
                              </>
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title={
                              atts.length > 0
                                ? `Download ${CHECKLIST_DOC_CODE} + ${atts.length} bijlage(n) als PDF`
                                : `Download ${CHECKLIST_DOC_CODE} PDF`
                            }
                            onClick={() => exportEquipmentChecklistPdf(item, atts)}
                          >
                            <Download className="h-3.5 w-3.5" />
                          </Button>
                          {canEdit && item.status === "concept" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-muted-foreground hover:text-destructive"
                              title="Verwijder concept"
                              onClick={() => setDeleteTarget(item)}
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

      <EquipmentChecklistDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        existing={editing}
        defaultLocation={locationFilter === "sol_tilburg" ? "sol_tilburg" : "sol_emmen"}
        currentUserId={userId}
        currentUserEmail={userEmail}
        canEdit={canEdit}
        canFinalize={canFinalize}
        onSaved={fetchItems}
      />

      <AlertDialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Concept-controle verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Weet je zeker dat je dit concept ({deleteTarget?.order_number || deleteTarget?.supplier || "zonder ordernummer"}) wilt verwijderen? Definitief afgeronde checklists worden nooit verwijderd.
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

export default EquipmentChecklistPage;
