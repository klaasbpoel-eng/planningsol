import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Box,
  ClipboardList,
  Cylinder,
  Download,
  Loader2,
  MapPin,
  Minus,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageLayout } from "@/components/layout/PageLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import type { AppRole } from "@/hooks/useUserPermissions";
import { downloadExcel } from "@/lib/admin/exportExcel";
import { cn } from "@/lib/utils";
import { StickerSheet } from "@/components/inventory/StickerSheet";
import {
  CATEGORY_LABELS,
  INVENTORY_CATEGORIES,
  INVENTORY_CONDITIONS,
  INVENTORY_LOCATION,
  INVENTORY_LOCATION_LABEL,
  INVENTORY_OWNERS,
  INVENTORY_REASONS,
  INVENTORY_STATUSES,
  INVENTORY_TABLE,
  REASON_LABELS,
  STATUS_LABELS,
  availableYears,
  buildInventoryExcelRows,
  buildInventoryPayload,
  createEmptyInventoryForm,
  defaultCountDate,
  defaultCountYear,
  filterInventoryItems,
  findDuplicateMatch,
  isCylinderCategory,
  isDryIcePackagingCategory,
  isDuplicateInventoryError,
  isMissingInventoryTableError,
  isOpenInventoryStatus,
  itemToFormValues,
  loadLastZone,
  nextSuggestedTempLabel,
  nextSuggestedTempLabelNumber,
  saveLastZone,
  summarizeInventoryItems,
  validateInventoryForm,
  type InventoryCategory,
  type InventoryCondition,
  type InventoryCountItem,
  type InventoryFormValues,
  type InventoryOwnerType,
  type InventoryReason,
  type InventoryStatus,
} from "@/lib/inventoryCount";

const STATUS_BADGE_CLASSES: Record<InventoryStatus, string> = {
  nieuw: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-200",
  in_onderzoek: "border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-200",
  verwerkt_in_erp: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-200",
  vreemd_retour: "border-violet-300 bg-violet-50 text-violet-900 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-200",
  afvoeren: "border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200",
};

const QUICK_QUANTITIES = [1, 5, 10, 20] as const;

type InventoryTab = "invoer" | "overzicht" | "labels";

export default function InventoryCountPage() {
  return (
    <ProtectedRoute allowedRoles={["admin", "supervisor"]}>
      {({ user, role, isAdmin }) =>
        isAdmin || role === "supervisor" ? (
          <InventoryCountContent userId={user.id} userEmail={user.email} role={role} isAdmin={isAdmin} />
        ) : (
          <Navigate to="/" replace />
        )
      }
    </ProtectedRoute>
  );
}

function InventoryCountContent({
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
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const scanInputRef = useRef<HTMLInputElement>(null);

  const tabParam = searchParams.get("tab");
  const activeTab: InventoryTab = tabParam === "overzicht" || tabParam === "labels" ? tabParam : "invoer";

  const currentYear = defaultCountYear();
  const parsedYearParam = Number.parseInt(searchParams.get("jaar") ?? "", 10);
  const selectedYear = Number.isInteger(parsedYearParam) && parsedYearParam >= 2020 ? parsedYearParam : currentYear;

  const categoryFilter = (searchParams.get("categorie") as InventoryCategory | "alle" | null) ?? "alle";
  const statusFilter = (searchParams.get("status") as InventoryStatus | "alle" | null) ?? "alle";
  const reasonFilter = (searchParams.get("oorzaak") as InventoryReason | "alle" | null) ?? "alle";
  const searchFilter = searchParams.get("zoek") ?? "";

  const updateParams = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value === null || value === "" || value === "alle") next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };

  // Haal alle getelde onbekende items op voor Emmen
  const itemsQuery = useQuery({
    queryKey: ["inventory-count-items", INVENTORY_LOCATION],
    queryFn: async () => {
      const rows: InventoryCountItem[] = [];
      const batchSize = 1000;
      for (let from = 0; ; from += batchSize) {
        const { data, error } = await (supabase as any)
          .from(INVENTORY_TABLE)
          .select("*")
          .eq("location", INVENTORY_LOCATION)
          .order("created_at", { ascending: false })
          .range(from, from + batchSize - 1);
        if (error) throw error;
        const batch = (data ?? []) as InventoryCountItem[];
        rows.push(...batch);
        if (batch.length < batchSize) break;
      }
      return rows;
    },
  });

  // Optionele suggesties uit bestaande Emmen-opslagplekken (mislukken mag de telling niet blokkeren)
  const storagePlacesQuery = useQuery({
    queryKey: ["inventory-count-storage-places", INVENTORY_LOCATION],
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("storage_places")
        .select("name,code")
        .eq("location", INVENTORY_LOCATION)
        .eq("is_active", true)
        .order("name");
      if (error) return [];
      return (data ?? []) as { name: string; code: string | null }[];
    },
  });

  // Optionele suggesties uit bestaande droogijsverpakkingen
  const packagingQuery = useQuery({
    queryKey: ["inventory-count-packaging"],
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("dry_ice_packaging")
        .select("name")
        .order("sort_order");
      if (error) return [];
      return ((data ?? []) as { name: string }[]).map((p) => p.name).filter(Boolean);
    },
  });

  const allItems = itemsQuery.data ?? [];
  const years = useMemo(() => availableYears(allItems, currentYear), [allItems, currentYear]);
  const yearItems = useMemo(
    () => allItems.filter((item) => item.count_year === selectedYear),
    [allItems, selectedYear],
  );
  const summary = useMemo(() => summarizeInventoryItems(yearItems), [yearItems]);
  const filteredItems = useMemo(
    () =>
      filterInventoryItems(yearItems, {
        year: selectedYear,
        category: categoryFilter,
        status: statusFilter,
        reason: reasonFilter,
        search: searchFilter,
      }),
    [yearItems, selectedYear, categoryFilter, statusFilter, reasonFilter, searchFilter],
  );
  const suggestedNextLabel = useMemo(
    () => nextSuggestedTempLabel(allItems, selectedYear, "ONB"),
    [allItems, selectedYear],
  );
  const suggestedNextNumber = useMemo(
    () => nextSuggestedTempLabelNumber(allItems, selectedYear, "ONB"),
    [allItems, selectedYear],
  );

  // Snelle invoer state (zone, categorie en oorzaak blijven staan voor de volgende scan)
  const [form, setForm] = useState<InventoryFormValues>(() =>
    createEmptyInventoryForm(selectedYear, { zone: loadLastZone() }),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [editingItem, setEditingItem] = useState<InventoryCountItem | null>(null);
  const [editForm, setEditForm] = useState<InventoryFormValues | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [itemToDelete, setItemToDelete] = useState<InventoryCountItem | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setForm((prev) => ({
      ...prev,
      count_year: selectedYear,
      count_date: defaultCountDate(selectedYear),
    }));
  }, [selectedYear]);

  useEffect(() => {
    if (activeTab === "invoer") {
      scanInputRef.current?.focus();
    }
  }, [activeTab]);

  const duplicateInEntry = useMemo(
    () =>
      findDuplicateMatch(allItems, {
        scanCode: form.scan_code,
        tempLabel: form.temp_label,
        year: selectedYear,
      }),
    [allItems, form.scan_code, form.temp_label, selectedYear],
  );

  const duplicateInEdit = useMemo(() => {
    if (!editingItem || !editForm) return null;
    return findDuplicateMatch(allItems, {
      scanCode: editForm.scan_code,
      tempLabel: editForm.temp_label,
      year: editForm.count_year,
      excludeId: editingItem.id,
    });
  }, [allItems, editingItem, editForm]);

  const createMutation = useMutation({
    mutationFn: async (values: InventoryFormValues) => {
      const payload = buildInventoryPayload(values, {
        countedBy: userId,
        countedByEmail: userEmail ?? null,
      });
      const { data, error } = await (supabase as any)
        .from(INVENTORY_TABLE)
        .insert(payload)
        .select("*")
        .single();
      if (error) throw error;
      return data as InventoryCountItem;
    },
    onSuccess: (created) => {
      queryClient.setQueryData<InventoryCountItem[]>(["inventory-count-items", INVENTORY_LOCATION], (prev) => [
        created,
        ...(prev ?? []),
      ]);
      saveLastZone(form.zone);
      const identifier = created.scan_code || created.temp_label || created.serial_number || CATEGORY_LABELS[created.category];
      toast({
        title: "Opgeslagen",
        description: `${created.quantity}× ${CATEGORY_LABELS[created.category]} (${identifier}) geregistreerd.`,
      });
      setFormError(null);
      setForm((prev) =>
        createEmptyInventoryForm(selectedYear, {
          category: prev.category,
          reason: prev.reason,
          zone: prev.zone,
          owner_type: prev.owner_type,
        }),
      );
      setTimeout(() => scanInputRef.current?.focus(), 0);
    },
    onError: (err) => {
      const message = isDuplicateInventoryError(err)
        ? "Deze scan-code of dit tijdelijke label is dit teljaar al geregistreerd."
        : isMissingInventoryTableError(err)
          ? "De tabel inventory_count_items bestaat nog niet in de database. Voer eerst de SQL-migratie uit."
          : err instanceof Error
            ? err.message
            : "Opslaan mislukt.";
      setFormError(message);
      toast({ title: "Opslaan mislukt", description: message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, values }: { id: string; values: InventoryFormValues }) => {
      const payload = buildInventoryPayload(values, {
        resolvedBy: userId,
        isUpdate: true,
      });
      const { data, error } = await (supabase as any)
        .from(INVENTORY_TABLE)
        .update(payload)
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw error;
      return data as InventoryCountItem;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<InventoryCountItem[]>(["inventory-count-items", INVENTORY_LOCATION], (prev) =>
        (prev ?? []).map((item) => (item.id === updated.id ? updated : item)),
      );
      setEditingItem(null);
      setEditForm(null);
      setEditError(null);
      toast({ title: "Bijgewerkt", description: `Regel bijgewerkt (${STATUS_LABELS[updated.status]}).` });
    },
    onError: (err) => {
      const message = isDuplicateInventoryError(err)
        ? "Deze scan-code of dit tijdelijke label bestaat al in dit teljaar."
        : err instanceof Error
          ? err.message
          : "Bijwerken mislukt.";
      setEditError(message);
      toast({ title: "Bijwerken mislukt", description: message, variant: "destructive" });
    },
  });

  const quickStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: InventoryStatus }) => {
      const resolved = !isOpenInventoryStatus(status);
      const { data, error } = await (supabase as any)
        .from(INVENTORY_TABLE)
        .update({
          status,
          resolved_by: resolved ? userId : null,
          resolved_at: resolved ? new Date().toISOString() : null,
        })
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw error;
      return data as InventoryCountItem;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData<InventoryCountItem[]>(["inventory-count-items", INVENTORY_LOCATION], (prev) =>
        (prev ?? []).map((item) => (item.id === updated.id ? updated : item)),
      );
      toast({ title: "Status bijgewerkt", description: STATUS_LABELS[updated.status] });
    },
    onError: (err) => {
      toast({
        title: "Status bijwerken mislukt",
        description: err instanceof Error ? err.message : "Onbekende fout.",
        variant: "destructive",
      });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from(INVENTORY_TABLE).delete().eq("id", id);
      if (error) throw error;
      return id;
    },
    onSuccess: (deletedId) => {
      queryClient.setQueryData<InventoryCountItem[]>(["inventory-count-items", INVENTORY_LOCATION], (prev) =>
        (prev ?? []).filter((item) => item.id !== deletedId),
      );
      setItemToDelete(null);
      toast({ title: "Verwijderd", description: "De telregel is verwijderd." });
    },
    onError: (err) => {
      toast({
        title: "Verwijderen mislukt",
        description: err instanceof Error ? err.message : "Onbekende fout.",
        variant: "destructive",
      });
    },
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateInventoryForm(form);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    if (duplicateInEntry) {
      const fieldLabel = duplicateInEntry.field === "scan_code" ? "Scan-code" : "Tijdelijk label";
      setFormError(`${fieldLabel} "${duplicateInEntry.value}" staat dit teljaar al geregistreerd.`);
      return;
    }
    setFormError(null);
    createMutation.mutate(form);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || !editForm) return;
    const validationError = validateInventoryForm(editForm);
    if (validationError) {
      setEditError(validationError);
      return;
    }
    if (duplicateInEdit) {
      const fieldLabel = duplicateInEdit.field === "scan_code" ? "Scan-code" : "Tijdelijk label";
      setEditError(`${fieldLabel} "${duplicateInEdit.value}" bestaat al in dit teljaar.`);
      return;
    }
    setEditError(null);
    updateMutation.mutate({ id: editingItem.id, values: editForm });
  };

  const handleExportExcel = async () => {
    if (filteredItems.length === 0) {
      toast({ title: "Niets om te exporteren", description: "Er zijn geen regels voor de huidige filters." });
      return;
    }
    setExporting(true);
    try {
      const rows = buildInventoryExcelRows(filteredItems);
      await downloadExcel(`jaartelling-emmen-${selectedYear}.xlsx`, `Jaartelling ${selectedYear}`, rows);
      toast({ title: "Excel gedownload", description: `${filteredItems.length} regels geëxporteerd.` });
    } catch (err) {
      toast({
        title: "Export mislukt",
        description: err instanceof Error ? err.message : "Onbekende fout.",
        variant: "destructive",
      });
    } finally {
      setExporting(false);
    }
  };

  const openEditDialog = (item: InventoryCountItem) => {
    setEditingItem(item);
    setEditForm(itemToFormValues(item));
    setEditError(null);
  };

  const missingTable = itemsQuery.isError && isMissingInventoryTableError(itemsQuery.error);
  const recentItems = yearItems.slice(0, 5);
  const hasFilters = categoryFilter !== "alle" || statusFilter !== "alle" || reasonFilter !== "alle" || searchFilter.trim() !== "";
  const zoneSuggestions = storagePlacesQuery.data ?? [];
  const packagingSuggestions = packagingQuery.data ?? [];

  return (
    <PageLayout
      userEmail={userEmail}
      role={role}
      isAdmin={isAdmin}
      title="Jaartelling onbekende emballage"
      description="Registreer onbekende cilinders, bundels, EPS-dozen en droogijscontainers voor de telling in Emmen."
      titleIcon={<ClipboardList className="h-7 w-7 text-primary" />}
      headerActions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="gap-1.5 border-primary/30 bg-primary/5 px-2.5 py-1 text-primary">
            <MapPin className="h-3.5 w-3.5" />
            {INVENTORY_LOCATION_LABEL}
          </Badge>
          <Select value={String(selectedYear)} onValueChange={(v) => updateParams({ jaar: v })}>
            <SelectTrigger className="h-9 w-[110px]" aria-label="Teljaar">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((year) => (
                <SelectItem key={year} value={String(year)}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="sm"
            onClick={() => itemsQuery.refetch()}
            disabled={itemsQuery.isFetching}
            className="gap-1.5"
          >
            <RefreshCw className={cn("h-4 w-4", itemsQuery.isFetching && "animate-spin")} />
            Verversen
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            disabled={exporting || filteredItems.length === 0}
            className="gap-1.5"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Excel
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {missingTable && (
          <Card className="border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30">
            <CardContent className="flex items-start gap-3 pt-5 text-sm">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="space-y-1">
                <p className="font-medium text-amber-950 dark:text-amber-100">
                  De databasetabel <code className="font-mono">inventory_count_items</code> bestaat nog niet.
                </p>
                <p className="text-amber-900/90 dark:text-amber-200/90">
                  Voer eerst de migratie{" "}
                  <code className="font-mono">supabase/migrations/20261223000001_create_inventory_count_items.sql</code>{" "}
                  uit op de database. Daarna kun je direct beginnen met tellen.
                </p>
              </div>
            </CardContent>
          </Card>
        )}

        {itemsQuery.isError && !missingTable && (
          <Card className="border-destructive/40 bg-destructive/5">
            <CardContent className="flex items-center justify-between gap-3 pt-5 text-sm">
              <p className="text-destructive">
                Fout bij laden van de telling:{" "}
                {itemsQuery.error instanceof Error ? itemsQuery.error.message : "Onbekende fout."}
              </p>
              <Button variant="outline" size="sm" onClick={() => itemsQuery.refetch()}>
                Opnieuw proberen
              </Button>
            </CardContent>
          </Card>
        )}

        {/* KPI-samenvatting */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:hidden">
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Totaal geteld ({selectedYear})</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{summary.totalUnits}</p>
              <p className="text-xs text-muted-foreground">
                {summary.rows} {summary.rows === 1 ? "regel" : "regels"}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Openstaand</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
                {summary.openUnits}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.openRows} {summary.openRows === 1 ? "regel" : "regels"} nog af te handelen
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">Cilinders & bundels</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {summary.byCategory.cilinder + summary.byCategory.bundel}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.byCategory.cilinder} cilinders · {summary.byCategory.bundel} bundels
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs font-medium text-muted-foreground">EPS & containers</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">
                {summary.byCategory.eps_doos + summary.byCategory.droogijscontainer}
              </p>
              <p className="text-xs text-muted-foreground">
                {summary.byCategory.eps_doos} EPS · {summary.byCategory.droogijscontainer} containers
              </p>
            </CardContent>
          </Card>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(value) => updateParams({ tab: value === "invoer" ? null : value })}
        >
          <TabsList className="print:hidden">
            <TabsTrigger value="invoer" className="gap-1.5">
              <ScanBarcode className="h-4 w-4" />
              Snelle invoer
            </TabsTrigger>
            <TabsTrigger value="overzicht" className="gap-1.5">
              <ClipboardList className="h-4 w-4" />
              Overzicht ({yearItems.length})
            </TabsTrigger>
            <TabsTrigger value="labels" className="gap-1.5">
              <Sparkles className="h-4 w-4" />
              Tijdelijke stickers
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: SNELLE INVOER */}
          <TabsContent value="invoer" className="space-y-4">
            <Card>
              <CardHeader className="pb-4">
                <CardTitle className="text-lg">Onbekend item registreren</CardTitle>
                <CardDescription>
                  Los van het ERP-systeem en de Ramses-synchronisatie. Gebruik een handscanner of typ de code in.
                  Categorie, oorzaak en zone blijven onthouden voor het volgende item.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateSubmit} className="space-y-5">
                  {/* Categorie knoppen */}
                  <div className="space-y-2">
                    <Label>Categorie</Label>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                      {INVENTORY_CATEGORIES.map((cat) => {
                        const selected = form.category === cat.value;
                        const Icon =
                          cat.value === "cilinder" || cat.value === "bundel"
                            ? Cylinder
                            : cat.value === "eps_doos"
                              ? Box
                              : Package;
                        return (
                          <button
                            key={cat.value}
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, category: cat.value }))}
                            className={cn(
                              "flex items-center justify-center gap-2 rounded-lg border px-3 py-3 text-sm font-medium transition-colors",
                              selected
                                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                                : "border-border bg-card text-foreground hover:bg-muted/70",
                            )}
                            aria-pressed={selected}
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span>{cat.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Oorzaak */}
                  <div className="space-y-2">
                    <Label>Uitzonderingsoorzaak</Label>
                    <div className="flex flex-wrap gap-2">
                      {INVENTORY_REASONS.map((reason) => {
                        const selected = form.reason === reason.value;
                        return (
                          <button
                            key={reason.value}
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, reason: reason.value }))}
                            className={cn(
                              "rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                              selected
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground",
                            )}
                            aria-pressed={selected}
                          >
                            {reason.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Barcode, tijdelijk label, aantal, zone */}
                  <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="inv-scan-code">Scan-code / Barcode</Label>
                      <Input
                        ref={scanInputRef}
                        id="inv-scan-code"
                        value={form.scan_code}
                        onChange={(e) => setForm((prev) => ({ ...prev, scan_code: e.target.value }))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !form.scan_code.trim()) {
                            e.preventDefault();
                          }
                        }}
                        placeholder="Scan of typ barcode..."
                        className="font-mono uppercase"
                        autoComplete="off"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="inv-temp-label">Tijdelijk stickerlabel</Label>
                        <button
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, temp_label: suggestedNextLabel }))}
                          className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                        >
                          <Sparkles className="h-3 w-3" />
                          {suggestedNextLabel}
                        </button>
                      </div>
                      <Input
                        id="inv-temp-label"
                        value={form.temp_label}
                        onChange={(e) => setForm((prev) => ({ ...prev, temp_label: e.target.value }))}
                        placeholder="bv. ONB001"
                        className="font-mono uppercase"
                        autoComplete="off"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="inv-quantity">Aantal</Label>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={() => setForm((prev) => ({ ...prev, quantity: Math.max(1, prev.quantity - 1) }))}
                          aria-label="Aantal verlagen"
                        >
                          <Minus className="h-4 w-4" />
                        </Button>
                        <Input
                          id="inv-quantity"
                          type="number"
                          min={1}
                          max={100000}
                          value={form.quantity}
                          onChange={(e) =>
                            setForm((prev) => ({
                              ...prev,
                              quantity: Math.max(1, Number.parseInt(e.target.value, 10) || 1),
                            }))
                          }
                          className="text-center font-semibold tabular-nums"
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          onClick={() => setForm((prev) => ({ ...prev, quantity: prev.quantity + 1 }))}
                          aria-label="Aantal verhogen"
                        >
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {QUICK_QUANTITIES.map((qty) => (
                          <button
                            key={qty}
                            type="button"
                            onClick={() => setForm((prev) => ({ ...prev, quantity: qty }))}
                            className={cn(
                              "rounded border px-2 py-0.5 text-xs tabular-nums transition-colors",
                              form.quantity === qty
                                ? "border-primary bg-primary/10 font-medium text-primary"
                                : "border-border text-muted-foreground hover:bg-muted",
                            )}
                          >
                            {qty}×
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="inv-zone">Zone / opslagplek (Emmen)</Label>
                      <Input
                        id="inv-zone"
                        list="emmen-zone-suggestions"
                        value={form.zone}
                        onChange={(e) => setForm((prev) => ({ ...prev, zone: e.target.value }))}
                        placeholder="bv. Hal 2, Buitenrek"
                      />
                      {zoneSuggestions.length > 0 && (
                        <datalist id="emmen-zone-suggestions">
                          {zoneSuggestions.map((place) => (
                            <option key={place.name} value={place.code ? `${place.code} - ${place.name}` : place.name} />
                          ))}
                        </datalist>
                      )}
                    </div>
                  </div>

                  {/* Dubbele-codewaarschuwing */}
                  {duplicateInEntry && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      <div>
                        <span className="font-medium">Al geteld in {selectedYear}:</span>{" "}
                        {duplicateInEntry.field === "scan_code" ? "scan-code" : "tijdelijk label"}{" "}
                        <span className="font-mono font-semibold">{duplicateInEntry.value}</span> staat al bij{" "}
                        {duplicateInEntry.item.quantity}× {CATEGORY_LABELS[duplicateInEntry.item.category]}
                        {duplicateInEntry.item.zone ? ` (${duplicateInEntry.item.zone})` : ""}.
                      </div>
                    </div>
                  )}

                  {/* Categorie-specifieke velden */}
                  {isCylinderCategory(form.category) && (
                    <div className="grid gap-4 rounded-lg border bg-muted/25 p-4 md:grid-cols-2 lg:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-serial">Serienummer / inslag</Label>
                        <Input
                          id="inv-serial"
                          value={form.serial_number}
                          onChange={(e) => setForm((prev) => ({ ...prev, serial_number: e.target.value }))}
                          placeholder="bv. 12345678"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-owner">Eigenaar</Label>
                        <Select
                          value={form.owner_type || "onbekend"}
                          onValueChange={(v) => setForm((prev) => ({ ...prev, owner_type: v as InventoryOwnerType }))}
                        >
                          <SelectTrigger id="inv-owner">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {INVENTORY_OWNERS.map((owner) => (
                              <SelectItem key={owner.value} value={owner.value}>
                                {owner.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-gas">Vermoedelijke gassoort / inhoud</Label>
                        <Input
                          id="inv-gas"
                          value={form.gas_description}
                          onChange={(e) => setForm((prev) => ({ ...prev, gas_description: e.target.value }))}
                          placeholder="bv. Argon, Zuurstof, CO2"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-capacity">Inhoud / druk</Label>
                        <Input
                          id="inv-capacity"
                          value={form.capacity_label}
                          onChange={(e) => setForm((prev) => ({ ...prev, capacity_label: e.target.value }))}
                          placeholder="bv. 50L 200 bar"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-inspection">Keurdatum</Label>
                        <Input
                          id="inv-inspection"
                          value={form.inspection_date}
                          onChange={(e) => setForm((prev) => ({ ...prev, inspection_date: e.target.value }))}
                          placeholder="bv. 2027 of 05-2026"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-condition-cyl">Staat</Label>
                        <Select
                          value={form.condition || "onbekend"}
                          onValueChange={(v) => setForm((prev) => ({ ...prev, condition: v as InventoryCondition }))}
                        >
                          <SelectTrigger id="inv-condition-cyl">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {INVENTORY_CONDITIONS.map((cond) => (
                              <SelectItem key={cond.value} value={cond.value}>
                                {cond.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  {isDryIcePackagingCategory(form.category) && (
                    <div className="grid gap-4 rounded-lg border bg-muted/25 p-4 md:grid-cols-2 lg:grid-cols-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-packaging">Type verpakking</Label>
                        <Input
                          id="inv-packaging"
                          list="dry-ice-packaging-suggestions"
                          value={form.packaging_type}
                          onChange={(e) => setForm((prev) => ({ ...prev, packaging_type: e.target.value }))}
                          placeholder={form.category === "eps_doos" ? "bv. EPS 30L" : "bv. Kunststof 120L"}
                        />
                        {packagingSuggestions.length > 0 && (
                          <datalist id="dry-ice-packaging-suggestions">
                            {packagingSuggestions.map((name) => (
                              <option key={name} value={name} />
                            ))}
                          </datalist>
                        )}
                      </div>
                      {form.category === "droogijscontainer" && (
                        <div className="space-y-1.5">
                          <Label htmlFor="inv-wheels">Wielen</Label>
                          <Select
                            value={form.has_wheels}
                            onValueChange={(v) =>
                              setForm((prev) => ({ ...prev, has_wheels: v as "onbekend" | "ja" | "nee" }))
                            }
                          >
                            <SelectTrigger id="inv-wheels">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="onbekend">Onbekend</SelectItem>
                              <SelectItem value="ja">Met wielen</SelectItem>
                              <SelectItem value="nee">Zonder wielen</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-condition-pkg">Staat</Label>
                        <Select
                          value={form.condition || "onbekend"}
                          onValueChange={(v) => setForm((prev) => ({ ...prev, condition: v as InventoryCondition }))}
                        >
                          <SelectTrigger id="inv-condition-pkg">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {INVENTORY_CONDITIONS.map((cond) => (
                              <SelectItem key={cond.value} value={cond.value}>
                                {cond.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-imprint">Klantopdruk / kenmerk</Label>
                        <Input
                          id="inv-imprint"
                          value={form.customer_imprint}
                          onChange={(e) => setForm((prev) => ({ ...prev, customer_imprint: e.target.value }))}
                          placeholder="bv. logo, kleur deksel"
                        />
                      </div>
                    </div>
                  )}

                  {form.category === "overig" && (
                    <div className="grid gap-4 rounded-lg border bg-muted/25 p-4 md:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-imprint-other">Kenmerk / omschrijving</Label>
                        <Input
                          id="inv-imprint-other"
                          value={form.customer_imprint}
                          onChange={(e) => setForm((prev) => ({ ...prev, customer_imprint: e.target.value }))}
                          placeholder="Wat is het precies?"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="inv-condition-other">Staat</Label>
                        <Select
                          value={form.condition || "onbekend"}
                          onValueChange={(v) => setForm((prev) => ({ ...prev, condition: v as InventoryCondition }))}
                        >
                          <SelectTrigger id="inv-condition-other">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {INVENTORY_CONDITIONS.map((cond) => (
                              <SelectItem key={cond.value} value={cond.value}>
                                {cond.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="inv-notes">Opmerking</Label>
                    <Textarea
                      id="inv-notes"
                      rows={2}
                      value={form.notes}
                      onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                      placeholder="Extra details voor de afhandeling in het ERP..."
                    />
                  </div>

                  {formError && <p className="text-sm font-medium text-destructive">{formError}</p>}

                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="submit" disabled={createMutation.isPending || missingTable} className="gap-2">
                      {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                      Opslaan &amp; volgende
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setFormError(null);
                        setForm((prev) =>
                          createEmptyInventoryForm(selectedYear, {
                            category: prev.category,
                            reason: prev.reason,
                            zone: prev.zone,
                          }),
                        );
                        scanInputRef.current?.focus();
                      }}
                    >
                      Velden leegmaken
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Laatst geregistreerd */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Laatst geregistreerd ({selectedYear})</CardTitle>
              </CardHeader>
              <CardContent>
                {itemsQuery.isLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ) : recentItems.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nog geen onbekende items geregistreerd in {selectedYear}.</p>
                ) : (
                  <ul className="divide-y">
                    {recentItems.map((item) => (
                      <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="secondary" className="tabular-nums">
                            {item.quantity}×
                          </Badge>
                          <span className="font-medium">{CATEGORY_LABELS[item.category]}</span>
                          {(item.scan_code || item.temp_label) && (
                            <span className="font-mono text-xs text-muted-foreground">
                              {[item.scan_code, item.temp_label].filter(Boolean).join(" · ")}
                            </span>
                          )}
                          {item.zone && <span className="text-xs text-muted-foreground">@ {item.zone}</span>}
                          <Badge variant="outline" className={cn("text-xs", STATUS_BADGE_CLASSES[item.status])}>
                            {STATUS_LABELS[item.status]}
                          </Badge>
                        </div>
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => openEditDialog(item)}
                            aria-label="Bewerken"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive"
                            onClick={() => setItemToDelete(item)}
                            aria-label="Verwijderen"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 2: OVERZICHT & AFHANDELING */}
          <TabsContent value="overzicht" className="space-y-4">
            <Card>
              <CardContent className="space-y-4 pt-5">
                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-5">
                  <div className="relative lg:col-span-2">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      value={searchFilter}
                      onChange={(e) => updateParams({ zoek: e.target.value })}
                      placeholder="Zoek op code, label, serienummer, zone, opmerking..."
                      className="pl-9"
                      aria-label="Zoeken"
                    />
                  </div>
                  <Select
                    value={categoryFilter}
                    onValueChange={(v) => updateParams({ categorie: v })}
                  >
                    <SelectTrigger aria-label="Filter categorie">
                      <SelectValue placeholder="Categorie" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="alle">Alle categorieën</SelectItem>
                      {INVENTORY_CATEGORIES.map((cat) => (
                        <SelectItem key={cat.value} value={cat.value}>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={statusFilter}
                    onValueChange={(v) => updateParams({ status: v })}
                  >
                    <SelectTrigger aria-label="Filter status">
                      <SelectValue placeholder="Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="alle">Alle statussen</SelectItem>
                      {INVENTORY_STATUSES.map((st) => (
                        <SelectItem key={st.value} value={st.value}>
                          {st.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={reasonFilter}
                    onValueChange={(v) => updateParams({ oorzaak: v })}
                  >
                    <SelectTrigger aria-label="Filter oorzaak">
                      <SelectValue placeholder="Oorzaak" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="alle">Alle oorzaken</SelectItem>
                      {INVENTORY_REASONS.map((reason) => (
                        <SelectItem key={reason.value} value={reason.value}>
                          {reason.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {filteredItems.length} van {yearItems.length} {yearItems.length === 1 ? "regel" : "regels"} ·{" "}
                    {filteredItems.reduce((sum, item) => sum + item.quantity, 0)} stuks
                  </span>
                  {hasFilters && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1 text-xs"
                      onClick={() => updateParams({ categorie: null, status: null, oorzaak: null, zoek: null })}
                    >
                      <X className="h-3.5 w-3.5" />
                      Filters wissen
                    </Button>
                  )}
                </div>

                {itemsQuery.isLoading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                ) : filteredItems.length === 0 ? (
                  <div className="rounded-md border border-dashed py-10 text-center text-sm text-muted-foreground">
                    Geen geregistreerde items gevonden voor de huidige selectie.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Categorie</TableHead>
                          <TableHead className="text-right">Aantal</TableHead>
                          <TableHead>Scan-code / Label</TableHead>
                          <TableHead>Details</TableHead>
                          <TableHead>Zone</TableHead>
                          <TableHead>Oorzaak</TableHead>
                          <TableHead className="w-[175px]">Status</TableHead>
                          <TableHead className="w-[90px] text-right">Acties</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredItems.map((item) => {
                          const detailParts = isCylinderCategory(item.category)
                            ? [item.serial_number, item.gas_description, item.capacity_label, item.inspection_date]
                            : [
                                item.packaging_type,
                                item.has_wheels === true ? "Met wielen" : item.has_wheels === false ? "Zonder wielen" : null,
                                item.customer_imprint,
                              ];
                          const details = detailParts.filter(Boolean).join(" · ");

                          return (
                            <TableRow key={item.id}>
                              <TableCell className="whitespace-nowrap font-medium">
                                {CATEGORY_LABELS[item.category]}
                              </TableCell>
                              <TableCell className="text-right font-semibold tabular-nums">
                                {item.quantity}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {item.scan_code && <div>{item.scan_code}</div>}
                                {item.temp_label && <div className="text-muted-foreground">{item.temp_label}</div>}
                                {!item.scan_code && !item.temp_label && <span className="text-muted-foreground">—</span>}
                              </TableCell>
                              <TableCell className="max-w-[260px] text-xs">
                                {details && <div className="truncate font-medium text-foreground">{details}</div>}
                                {item.notes && <div className="truncate text-muted-foreground">{item.notes}</div>}
                                {item.erp_reference && (
                                  <div className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                                    ERP: {item.erp_reference}
                                  </div>
                                )}
                                {!details && !item.notes && !item.erp_reference && (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                                {item.zone || "—"}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-xs">
                                {REASON_LABELS[item.reason]}
                              </TableCell>
                              <TableCell>
                                <Select
                                  value={item.status}
                                  onValueChange={(value) =>
                                    quickStatusMutation.mutate({ id: item.id, status: value as InventoryStatus })
                                  }
                                >
                                  <SelectTrigger
                                    className={cn("h-8 text-xs font-medium", STATUS_BADGE_CLASSES[item.status])}
                                    aria-label={`Status voor ${item.scan_code || item.temp_label || item.id}`}
                                  >
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {INVENTORY_STATUSES.map((st) => (
                                      <SelectItem key={st.value} value={st.value}>
                                        {st.label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8"
                                    onClick={() => openEditDialog(item)}
                                    aria-label="Regel bewerken"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-destructive hover:text-destructive"
                                    onClick={() => setItemToDelete(item)}
                                    aria-label="Regel verwijderen"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* TAB 3: TIJDELIJKE STICKERS */}
          <TabsContent value="labels">
            <StickerSheet year={selectedYear} suggestedStart={suggestedNextNumber} />
          </TabsContent>
        </Tabs>
      </div>

      {/* Bewerk-dialoog */}
      <Dialog open={Boolean(editingItem && editForm)} onOpenChange={(open) => !open && setEditingItem(null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Telregel bewerken</DialogTitle>
            <DialogDescription>
              Pas gegevens aan of vul de ERP-referentie in nadat het item is verwerkt.
            </DialogDescription>
          </DialogHeader>
          {editForm && (
            <form onSubmit={handleEditSubmit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-category">Categorie</Label>
                  <Select
                    value={editForm.category}
                    onValueChange={(v) => setEditForm((prev) => (prev ? { ...prev, category: v as InventoryCategory } : prev))}
                  >
                    <SelectTrigger id="edit-category">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {INVENTORY_CATEGORIES.map((cat) => (
                        <SelectItem key={cat.value} value={cat.value}>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-reason">Oorzaak</Label>
                  <Select
                    value={editForm.reason}
                    onValueChange={(v) => setEditForm((prev) => (prev ? { ...prev, reason: v as InventoryReason } : prev))}
                  >
                    <SelectTrigger id="edit-reason">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {INVENTORY_REASONS.map((reason) => (
                        <SelectItem key={reason.value} value={reason.value}>
                          {reason.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-status">Status</Label>
                  <Select
                    value={editForm.status}
                    onValueChange={(v) => setEditForm((prev) => (prev ? { ...prev, status: v as InventoryStatus } : prev))}
                  >
                    <SelectTrigger id="edit-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {INVENTORY_STATUSES.map((st) => (
                        <SelectItem key={st.value} value={st.value}>
                          {st.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-quantity">Aantal</Label>
                  <Input
                    id="edit-quantity"
                    type="number"
                    min={1}
                    max={100000}
                    value={editForm.quantity}
                    onChange={(e) =>
                      setEditForm((prev) =>
                        prev ? { ...prev, quantity: Math.max(1, Number.parseInt(e.target.value, 10) || 1) } : prev,
                      )
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-scan">Scan-code</Label>
                  <Input
                    id="edit-scan"
                    value={editForm.scan_code}
                    onChange={(e) => setEditForm((prev) => (prev ? { ...prev, scan_code: e.target.value } : prev))}
                    className="font-mono uppercase"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-temp">Tijdelijk label</Label>
                  <Input
                    id="edit-temp"
                    value={editForm.temp_label}
                    onChange={(e) => setEditForm((prev) => (prev ? { ...prev, temp_label: e.target.value } : prev))}
                    className="font-mono uppercase"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-zone">Zone</Label>
                  <Input
                    id="edit-zone"
                    value={editForm.zone}
                    onChange={(e) => setEditForm((prev) => (prev ? { ...prev, zone: e.target.value } : prev))}
                  />
                </div>
              </div>

              {isCylinderCategory(editForm.category) && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-serial">Serienummer</Label>
                    <Input
                      id="edit-serial"
                      value={editForm.serial_number}
                      onChange={(e) => setEditForm((prev) => (prev ? { ...prev, serial_number: e.target.value } : prev))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-gas">Gassoort</Label>
                    <Input
                      id="edit-gas"
                      value={editForm.gas_description}
                      onChange={(e) => setEditForm((prev) => (prev ? { ...prev, gas_description: e.target.value } : prev))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-cap">Inhoud / druk</Label>
                    <Input
                      id="edit-cap"
                      value={editForm.capacity_label}
                      onChange={(e) => setEditForm((prev) => (prev ? { ...prev, capacity_label: e.target.value } : prev))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-inspection">Keurdatum</Label>
                    <Input
                      id="edit-inspection"
                      value={editForm.inspection_date}
                      onChange={(e) => setEditForm((prev) => (prev ? { ...prev, inspection_date: e.target.value } : prev))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-owner">Eigenaar</Label>
                    <Select
                      value={editForm.owner_type || "onbekend"}
                      onValueChange={(v) =>
                        setEditForm((prev) => (prev ? { ...prev, owner_type: v as InventoryOwnerType } : prev))
                      }
                    >
                      <SelectTrigger id="edit-owner">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {INVENTORY_OWNERS.map((owner) => (
                          <SelectItem key={owner.value} value={owner.value}>
                            {owner.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-cond">Staat</Label>
                    <Select
                      value={editForm.condition || "onbekend"}
                      onValueChange={(v) =>
                        setEditForm((prev) => (prev ? { ...prev, condition: v as InventoryCondition } : prev))
                      }
                    >
                      <SelectTrigger id="edit-cond">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {INVENTORY_CONDITIONS.map((cond) => (
                          <SelectItem key={cond.value} value={cond.value}>
                            {cond.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}

              {isDryIcePackagingCategory(editForm.category) && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-pkg">Type verpakking</Label>
                    <Input
                      id="edit-pkg"
                      value={editForm.packaging_type}
                      onChange={(e) => setEditForm((prev) => (prev ? { ...prev, packaging_type: e.target.value } : prev))}
                    />
                  </div>
                  {editForm.category === "droogijscontainer" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="edit-wheels">Wielen</Label>
                      <Select
                        value={editForm.has_wheels}
                        onValueChange={(v) =>
                          setEditForm((prev) => (prev ? { ...prev, has_wheels: v as "onbekend" | "ja" | "nee" } : prev))
                        }
                      >
                        <SelectTrigger id="edit-wheels">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="onbekend">Onbekend</SelectItem>
                          <SelectItem value="ja">Met wielen</SelectItem>
                          <SelectItem value="nee">Zonder wielen</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <Label htmlFor="edit-imprint">Klantopdruk / kenmerk</Label>
                    <Input
                      id="edit-imprint"
                      value={editForm.customer_imprint}
                      onChange={(e) =>
                        setEditForm((prev) => (prev ? { ...prev, customer_imprint: e.target.value } : prev))
                      }
                    />
                  </div>
                </div>
              )}

              {editForm.category === "overig" && (
                <div className="space-y-1.5">
                  <Label htmlFor="edit-imprint-other">Kenmerk / omschrijving</Label>
                  <Input
                    id="edit-imprint-other"
                    value={editForm.customer_imprint}
                    onChange={(e) => setEditForm((prev) => (prev ? { ...prev, customer_imprint: e.target.value } : prev))}
                  />
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="edit-erp">ERP-referentie</Label>
                  <Input
                    id="edit-erp"
                    value={editForm.erp_reference}
                    onChange={(e) => setEditForm((prev) => (prev ? { ...prev, erp_reference: e.target.value } : prev))}
                    placeholder="bv. artikel-/documentnummer in ERP"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="edit-notes">Opmerking</Label>
                  <Textarea
                    id="edit-notes"
                    rows={2}
                    value={editForm.notes}
                    onChange={(e) => setEditForm((prev) => (prev ? { ...prev, notes: e.target.value } : prev))}
                  />
                </div>
              </div>

              {(duplicateInEdit || editError) && (
                <p className="text-sm font-medium text-destructive">
                  {editError ||
                    `Let op: ${duplicateInEdit?.field === "scan_code" ? "scan-code" : "tijdelijk label"} "${duplicateInEdit?.value}" bestaat al in dit teljaar.`}
                </p>
              )}

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setEditingItem(null)}>
                  Annuleren
                </Button>
                <Button type="submit" disabled={updateMutation.isPending} className="gap-2">
                  {updateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Opslaan
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Verwijderbevestiging */}
      <AlertDialog open={Boolean(itemToDelete)} onOpenChange={(open) => !open && setItemToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Telregel verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              {itemToDelete
                ? `Weet je zeker dat je ${itemToDelete.quantity}× ${CATEGORY_LABELS[itemToDelete.category]}${itemToDelete.scan_code || itemToDelete.temp_label ? ` (${itemToDelete.scan_code || itemToDelete.temp_label})` : ""} wilt verwijderen?`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => itemToDelete && deleteMutation.mutate(itemToDelete.id)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageLayout>
  );
}
