import { useState, useEffect, useMemo, useCallback } from "react";
import { api } from "@/lib/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Plus, Snowflake, Calendar, Package, Trash2, Box, Repeat, Edit2, AlertTriangle, Filter, X, ArrowUp, ArrowDown, ArrowUpDown, FileSpreadsheet, CheckCircle2 } from "lucide-react";
import { FloatingActionButton } from "@/components/ui/floating-action-button";
import { FadeIn } from "@/components/ui/fade-in";
import { TableSkeleton } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { toast } from "sonner";
import { cn, formatNumber } from "@/lib/utils";

import { DryIceOrderDialog } from "@/components/calendar/DryIceOrderDialog";
import { DryIceExcelImportDialog } from "./DryIceExcelImportDialog";
import { CreateDryIceOrderDialog } from "./CreateDryIceOrderDialog";
import { DryIceQuickEntryBar } from "./DryIceQuickEntryBar";
import { InlineDryIceKgEditor } from "./InlineDryIceKgEditor";
import { FilterToolbar } from "@/components/ui/filter-toolbar";
import { extractQuickCustomers } from "@/lib/dryIceQuickEntry";
import { useAuth } from "@/components/auth/AuthProvider";
import { useUserPermissions } from "@/hooks/useUserPermissions";
import { useIsMobile } from "@/hooks/use-mobile";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { MobileOrderCard, OrderDetail } from "./MobileOrderCard";
import { Alert, AlertDescription } from "@/components/ui/alert";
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

type StatusFilter = "all" | "pending" | "in_progress" | "completed" | "cancelled";
type SortColumn = "order_number" | "customer_name" | "product_type" | "quantity_kg" | "scheduled_date" | "status";
type SortDirection = "asc" | "desc";

interface ProductType {
  id: string;
  name: string;
}

interface Packaging {
  id: string;
  name: string;
  capacity_kg?: number | string | null;
}

interface DryIceOrder {
  id: string;
  order_number: string;
  customer_name: string;
  quantity_kg: number;
  product_type: string;
  product_type_id: string | null;
  packaging_id: string | null;
  scheduled_date: string;
  status: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  is_recurring: boolean | null;
  recurrence_end_date: string | null;
  container_has_wheels: boolean | null;
  box_count: number | null;
  assigned_to: string | null;
  created_by: string;
  customer_id: string | null;
  parent_order_id: string | null;
  location: "sol_emmen" | "sol_tilburg";
}

type ProductionLocation = "sol_emmen" | "sol_tilburg" | "all";

const DRY_ICE_META_TTL_MS = 5 * 60 * 1000;
let dryIceMetaCache: {
  productTypes: ProductType[];
  packagingOptions: Packaging[];
  dailyCapacity: number;
  ts: number;
} | null = null;

interface DryIcePlanningProps {
  onDataChanged?: () => void;
  location?: ProductionLocation;
}

export function DryIcePlanning({ onDataChanged, location = "all" }: DryIcePlanningProps) {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const [orders, setOrders] = useState<DryIceOrder[]>([]);
  const [productTypes, setProductTypes] = useState<ProductType[]>(() => dryIceMetaCache?.productTypes ?? []);
  const [packagingOptions, setPackagingOptions] = useState<Packaging[]>(() => dryIceMetaCache?.packagingOptions ?? []);
  const [loading, setLoading] = useState(true);

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<DryIceOrder | null>(null);
  const userId = user?.id;
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [orderToDelete, setOrderToDelete] = useState<DryIceOrder | null>(null);
  const [dailyCapacity, setDailyCapacity] = useState<number>(() => dryIceMetaCache?.dailyCapacity ?? 500);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);

  // Filter states
  const [yearFilter, setYearFilter] = useState<number>(new Date().getFullYear());
  const [customerFilter, setCustomerFilter] = useState<string>("all");
  const [productTypeFilter, setProductTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortColumn, setSortColumn] = useState<SortColumn>("scheduled_date");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");

  const { permissions, isAdmin } = useUserPermissions(userId);
  const { isOnline } = useOnlineStatus();
  const canEditOrders = isAdmin || permissions.canEditOrders;
  const canDeleteOrders = isAdmin || permissions.canDeleteOrders;
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleteSeriesScope, setDeleteSeriesScope] = useState<"single" | "series">("single");

  // Unique customers from orders for filtering
  const uniqueCustomers = useMemo(
    () => [...new Set(orders.map(o => o.customer_name))].sort(),
    [orders],
  );

  // Generate available years (2022 to current year + 1)
  const availableYears = Array.from(
    { length: new Date().getFullYear() - 2021 + 1 },
    (_, i) => 2022 + i
  );

  const handleSort = (column: SortColumn) => {
    if (sortColumn === column) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortColumn(column);
      setSortDirection("asc");
    }
  };

  const SortIcon = ({ column }: { column: SortColumn }) => {
    if (sortColumn !== column) {
      return <ArrowUpDown className="h-4 w-4 ml-1 opacity-50" />;
    }
    return sortDirection === "asc"
      ? <ArrowUp className="h-4 w-4 ml-1" />
      : <ArrowDown className="h-4 w-4 ml-1" />;
  };

  const handleEditOrder = (order: DryIceOrder) => {
    setSelectedOrder(order);
    setEditDialogOpen(true);
  };

  const handleEditDialogClose = (open: boolean) => {
    setEditDialogOpen(open);
    if (!open) {
      setSelectedOrder(null);
    }
  };

  const handleOrderUpdated = () => {
    fetchOrders();
    setEditDialogOpen(false);
    setSelectedOrder(null);
    onDataChanged?.();
  };



  // Fetch static lookup metadata once (cached 5 min across tab switches & year changes)
  useEffect(() => {
    if (
      import.meta.env.MODE !== "test" &&
      dryIceMetaCache &&
      Date.now() - dryIceMetaCache.ts < DRY_ICE_META_TTL_MS
    ) {
      setProductTypes(dryIceMetaCache.productTypes);
      setPackagingOptions(dryIceMetaCache.packagingOptions);
      setDailyCapacity(dryIceMetaCache.dailyCapacity);
      return;
    }
    let cancelled = false;
    Promise.all([
      api.dryIceProductTypes.getAll().catch(() => null),
      api.dryIcePackaging.getAll().catch(() => null),
      api.appSettings.getByKey("dry_ice_daily_capacity_kg").catch(() => null),
    ]).then(([pts, pkgs, capData]) => {
      if (cancelled) return;
      const nextPts = pts || [];
      const nextPkgs = pkgs || [];
      const nextCap = capData?.value ? Number(capData.value) : 500;
      setProductTypes(nextPts);
      setPackagingOptions(nextPkgs);
      setDailyCapacity(nextCap);
      if (import.meta.env.MODE !== "test") {
        dryIceMetaCache = {
          productTypes: nextPts,
          packagingOptions: nextPkgs,
          dailyCapacity: nextCap,
          ts: Date.now(),
        };
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const fetchOrders = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const startDate = `${yearFilter}-01-01`;
    const endDate = `${yearFilter}-12-31`;

    try {
      const data = await api.dryIceOrders.getAll(startDate, endDate);
      setOrders((data as DryIceOrder[]) || []);
    } catch (error) {
      console.error("Error fetching orders:", error);
      setLoadError("De droogijsorders konden niet worden opgehaald. Controleer je verbinding en probeer het opnieuw.");
      toast.error("Fout bij ophalen orders");
    }
    setLoading(false);
  }, [yearFilter]);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  const handleDeleteClick = (order: DryIceOrder) => {
    setOrderToDelete(order);
    setDeleteSeriesScope("single");
    setDeleteDialogOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!orderToDelete) return;
    if (!isOnline) {
      toast.error("Geen internetverbinding — order kan nu niet worden verwijderd.");
      return;
    }

    const isRecurringTarget = Boolean(orderToDelete.is_recurring || orderToDelete.parent_order_id);
    try {
      if (isRecurringTarget && deleteSeriesScope === "series") {
        const seriesId = orderToDelete.parent_order_id || orderToDelete.id;
        await api.dryIceOrders.deleteSeries(seriesId);
        toast.success(`Volledige reeks voor ${orderToDelete.customer_name} verwijderd`);
      } else {
        await api.dryIceOrders.delete(orderToDelete.id);
        toast.success(`Order voor ${orderToDelete.customer_name} (${formatNumber(orderToDelete.quantity_kg, 0)} kg) verwijderd`);
      }
      fetchOrders();
      onDataChanged?.();
    } catch (error) {
      console.error("Error deleting order:", error);
      toast.error("Verwijderen is mislukt. Probeer het opnieuw.");
    }
    setDeleteDialogOpen(false);
    setOrderToDelete(null);
  };

  const handleStatusChange = async (id: string, newStatus: string) => {
    if (!isOnline) {
      toast.error("Geen internetverbinding — statuswijziging niet opgeslagen.");
      return;
    }
    // Optimistic update
    setOrders(prev => prev.map(order =>
      order.id === id ? { ...order, status: newStatus } : order
    ));

    try {
      await api.dryIceOrders.update(id, { status: newStatus });
      toast.success("Status bijgewerkt");
      onDataChanged?.();
    } catch (error) {
      console.error("Error updating status:", error);
      toast.error("Status bijwerken mislukt. Wijziging is teruggedraaid.");
      fetchOrders(); // Revert on error
    }
  };

  const handleQuantityChange = async (id: string, nextKg: number) => {
    if (!isOnline) {
      toast.error("Geen internetverbinding — volume niet opgeslagen.");
      return;
    }
    setOrders(prev => prev.map(order =>
      order.id === id ? { ...order, quantity_kg: nextKg } : order
    ));

    try {
      await api.dryIceOrders.update(id, { quantity_kg: nextKg });
      toast.success(`Volume bijgewerkt naar ${formatNumber(nextKg, 0)} kg`);
      onDataChanged?.();
    } catch (error) {
      console.error("Error updating dry ice quantity:", error);
      toast.error("Volume bijwerken mislukt. Oorspronkelijke waarde hersteld.");
      fetchOrders();
    }
  };

  const statusLabels: Record<string, string> = {
    pending: "Gepland",
    in_progress: "Bezig",
    completed: "Voltooid",
    cancelled: "Geannuleerd",
  };

  const statusStyles: Record<string, { trigger: string; dot: string }> = {
    pending: {
      trigger: "bg-sky-50 text-sky-900 border-sky-200 dark:bg-sky-950/40 dark:text-sky-200 dark:border-sky-800/60",
      dot: "bg-sky-500",
    },
    in_progress: {
      trigger: "bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-800/60",
      dot: "bg-amber-500",
    },
    completed: {
      trigger: "bg-emerald-50 text-emerald-900 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-800/60",
      dot: "bg-emerald-500",
    },
    cancelled: {
      trigger: "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-800/60",
      dot: "bg-rose-500",
    },
  };

  const getStatusBadge = (status: string) => {
    const label = statusLabels[status] || status;
    const style = statusStyles[status];
    return (
      <Badge variant="outline" className={cn("font-medium gap-1.5", style?.trigger)}>
        <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", style?.dot || "bg-muted-foreground")} />
        {label}
      </Badge>
    );
  };

  const productTypeMap = useMemo(
    () => new Map(productTypes.map((p) => [p.id, p.name])),
    [productTypes],
  );
  const packagingMap = useMemo(
    () => new Map(packagingOptions.map((p) => [p.id, p.name])),
    [packagingOptions],
  );

  const getProductTypeLabel = useCallback(
    (order: DryIceOrder) => {
      if (order.product_type_id) {
        const pt = productTypeMap.get(order.product_type_id);
        if (pt) return pt;
      }
      const labels: Record<string, string> = {
        blocks: "Blokken",
        pellets: "Pellets",
        sticks: "Sticks",
      };
      return labels[order.product_type] || order.product_type;
    },
    [productTypeMap],
  );

  const getPackagingLabel = useCallback(
    (order: DryIceOrder) => {
      if (order.packaging_id) {
        const pkg = packagingMap.get(order.packaging_id);
        if (pkg) return pkg;
      }
      return "-";
    },
    [packagingMap],
  );

  // Filtering logic (including location)
  const filteredOrders = useMemo(
    () =>
      orders.filter((o) => {
        const matchesLocation = location === "all" || o.location === location;
        const matchesCustomer = customerFilter === "all" || o.customer_name === customerFilter;
        const matchesProductType = productTypeFilter === "all" || o.product_type_id === productTypeFilter;
        const matchesStatus = statusFilter === "all" || o.status === statusFilter;
        return matchesLocation && matchesCustomer && matchesProductType && matchesStatus;
      }),
    [orders, location, customerFilter, productTypeFilter, statusFilter],
  );

  // Sorting logic (direct ISO string compare avoids allocating 2 Date objects per comparison)
  const sortedOrders = useMemo(
    () =>
      [...filteredOrders].sort((a, b) => {
        let comparison = 0;
        switch (sortColumn) {
          case "order_number":
          case "customer_name":
          case "product_type":
          case "status":
            comparison = (a[sortColumn] || "").localeCompare(b[sortColumn] || "");
            break;
          case "quantity_kg":
            comparison = Number(a.quantity_kg) - Number(b.quantity_kg);
            break;
          case "scheduled_date":
            comparison = (a.scheduled_date || "").localeCompare(b.scheduled_date || "");
            break;
        }
        return sortDirection === "asc" ? comparison : -comparison;
      }),
    [filteredOrders, sortColumn, sortDirection],
  );

  const sortedTotalKg = useMemo(
    () => sortedOrders.reduce((s, o) => s + Number(o.quantity_kg), 0),
    [sortedOrders],
  );

  const quickCustomers = useMemo(() => extractQuickCustomers(orders, 5), [orders]);

  const todayTotal = useMemo(() => {
    const todayStr = format(new Date(), "yyyy-MM-dd");
    return filteredOrders
      .filter((o) => o.scheduled_date === todayStr && o.status !== "cancelled")
      .reduce((sum, o) => sum + Number(o.quantity_kg), 0);
  }, [filteredOrders]);

  const hasActiveFilters = customerFilter !== "all" || productTypeFilter !== "all" || statusFilter !== "all" || yearFilter !== new Date().getFullYear();

  const clearFilters = () => {
    setCustomerFilter("all");
    setProductTypeFilter("all");
    setStatusFilter("all");
    setYearFilter(new Date().getFullYear());
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Snowflake className="h-5 w-5 text-dryice" aria-hidden="true" />
            Droogijs Productie
          </h2>
          <p className="text-sm text-muted-foreground">
            Beheer productieorders voor droogijs
          </p>
        </div>
        <div className="flex gap-2">
          {permissions.canCreateOrders && (
            <Button onClick={() => setCreateDialogOpen(true)}>
              <Plus className="h-4 w-4 mr-2" />
              Nieuwe order
            </Button>
          )}
          {isAdmin && (
            <Button variant="outline" onClick={() => setImportDialogOpen(true)}>
              <FileSpreadsheet className="h-4 w-4 mr-2" />
              Excel import
            </Button>
          )}

        </div>
      </div>

      {permissions.canCreateOrders && (
        <DryIceQuickEntryBar
          productTypes={productTypes}
          packagingOptions={packagingOptions}
          orders={orders}
          selectedLocationFilter={location}
          onCreated={() => {
            fetchOrders();
            onDataChanged?.();
          }}
          onOpenFullDialog={() => setCreateDialogOpen(true)}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Production queue */}
        <div className="lg:col-span-2">
          <Card className="glass-card">
            <CardHeader className="space-y-3 pb-4">
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                <div>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Calendar className="h-5 w-5 text-primary" />
                    Productiewachtrij
                  </CardTitle>
                  <CardDescription>
                    Geplande en uitgevoerde productieorders voor droogijs
                  </CardDescription>
                </div>
                <span className="sol-telemetry rounded-md border border-border/80 bg-muted/40 px-2.5 py-1 text-muted-foreground">
                  {sortedOrders.length} {sortedOrders.length === 1 ? "order" : "orders"} · {formatNumber(sortedTotalKg, 0)} kg
                </span>
              </div>

              <FilterToolbar
                hasActiveFilters={hasActiveFilters}
                onClear={clearFilters}
              >
                <Select value={customerFilter} onValueChange={(v) => setCustomerFilter(v)}>
                  <SelectTrigger className="h-8 w-[170px] text-xs bg-background">
                    <SelectValue placeholder="Alle klanten" />
                  </SelectTrigger>
                  <SelectContent className="bg-background border shadow-lg z-50 max-h-[300px]">
                    <SelectItem value="all">Alle klanten</SelectItem>
                    {uniqueCustomers.map((customer) => (
                      <SelectItem key={customer} value={customer}>{customer}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={productTypeFilter} onValueChange={(v) => setProductTypeFilter(v)}>
                  <SelectTrigger className="h-8 w-[140px] text-xs bg-background">
                    <SelectValue placeholder="Alle types" />
                  </SelectTrigger>
                  <SelectContent className="bg-background border shadow-lg z-50">
                    <SelectItem value="all">Alle types</SelectItem>
                    {productTypes.map((pt) => (
                      <SelectItem key={pt.id} value={pt.id}>{pt.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
                  <SelectTrigger className="h-8 w-[130px] text-xs bg-background">
                    <SelectValue placeholder="Alle statussen" />
                  </SelectTrigger>
                  <SelectContent className="bg-background border shadow-lg z-50">
                    <SelectItem value="all">Alle statussen</SelectItem>
                    {Object.entries(statusLabels).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={yearFilter.toString()} onValueChange={(v) => setYearFilter(parseInt(v))}>
                  <SelectTrigger className="h-8 w-[92px] text-xs bg-background">
                    <SelectValue placeholder="Jaar" />
                  </SelectTrigger>
                  <SelectContent className="bg-background border shadow-lg z-50">
                    {availableYears.map((year) => (
                      <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterToolbar>
            </CardHeader>
            <CardContent>
              {loadError && (
                <Alert variant="destructive" className="mb-4">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                    <span>{loadError}</span>
                    <Button variant="outline" size="sm" onClick={fetchOrders}>
                      Opnieuw proberen
                    </Button>
                  </AlertDescription>
                </Alert>
              )}
              {loading ? (
                <div className="rounded-md border">
                  <div className="border-b bg-muted/30 p-3">
                    <div className="flex gap-4">
                      {Array.from({ length: 6 }).map((_, i) => (
                        <div key={i} className="h-4 w-20 rounded bg-muted animate-pulse" />
                      ))}
                    </div>
                  </div>
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="flex items-center gap-4 p-3 border-b last:border-0">
                      {Array.from({ length: 6 }).map((_, j) => (
                        <div key={j} className="h-4 w-20 rounded bg-muted animate-pulse" />
                      ))}
                    </div>
                  ))}
                </div>
              ) : filteredOrders.length === 0 ? (
                <EmptyState
                  variant={hasActiveFilters ? "search" : "dryice"}
                  title={hasActiveFilters ? "Geen orders gevonden" : "Geen productieorders gepland"}
                  description={hasActiveFilters
                    ? "Pas de filters aan of voeg een nieuwe order toe."
                    : "Voeg een nieuwe productieorder toe om te beginnen."}
                  size="md"
                />
              ) : isMobile ? (
                /* Mobile Card Layout (render only on mobile to halve DOM nodes) */
                <div className="space-y-3">
                  {sortedOrders.map((order) => (
                    <MobileOrderCard
                      key={order.id}
                      id={order.id}
                      customerName={order.customer_name}
                      scheduledDate={order.scheduled_date}
                      status={order.status}
                      onStatusChange={canEditOrders ? handleStatusChange : undefined}
                      onQuickComplete={canEditOrders ? () => handleStatusChange(order.id, "completed") : undefined}
                      onEdit={() => handleEditOrder(order)}
                      onDelete={() => handleDeleteClick(order)}
                      canEdit={canEditOrders}
                      canDelete={canDeleteOrders}
                      isRecurring={order.is_recurring ?? false}
                      quickActions={
                        canEditOrders ? (
                          <InlineDryIceKgEditor
                            orderId={order.id}
                            quantityKg={order.quantity_kg}
                            canEdit={canEditOrders}
                            onSaveQuantity={handleQuantityChange}
                            compact={false}
                          />
                        ) : undefined
                      }
                    >
                      <OrderDetail label="Type" value={getProductTypeLabel(order)} />
                      <OrderDetail label="Hoeveelheid" value={`${formatNumber(order.quantity_kg, 0)} kg`} />
                      <OrderDetail label="Verpakking" value={getPackagingLabel(order)} />
                      {order.box_count && (
                        <OrderDetail label="Dozen" value={order.box_count} />
                      )}
                    </MobileOrderCard>
                  ))}
                </div>
              ) : (
                /* Desktop Table Layout */
                <div className="rounded-lg border border-border/80 overflow-hidden">
                    <Table>
                      <TableHeader className="bg-muted/45">
                        <TableRow className="hover:bg-transparent">
                          <TableHead aria-sort={sortColumn === "customer_name" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                            <button type="button" className="flex items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" onClick={() => handleSort("customer_name")}>
                              Klant<SortIcon column="customer_name" />
                            </button>
                          </TableHead>
                          <TableHead aria-sort={sortColumn === "product_type" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                            <button type="button" className="flex items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" onClick={() => handleSort("product_type")}>
                              Type<SortIcon column="product_type" />
                            </button>
                          </TableHead>
                          <TableHead className="text-right" aria-sort={sortColumn === "quantity_kg" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                            <button type="button" className="inline-flex items-center justify-end hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" onClick={() => handleSort("quantity_kg")}>
                              Hoeveelheid<SortIcon column="quantity_kg" />
                            </button>
                          </TableHead>
                          <TableHead aria-sort={sortColumn === "scheduled_date" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                            <button type="button" className="flex items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" onClick={() => handleSort("scheduled_date")}>
                              Datum<SortIcon column="scheduled_date" />
                            </button>
                          </TableHead>
                          <TableHead aria-sort={sortColumn === "status" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}>
                            <button type="button" className="flex items-center hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded" onClick={() => handleSort("status")}>
                              Status<SortIcon column="status" />
                            </button>
                          </TableHead>
                          {(canEditOrders || canDeleteOrders) && <TableHead className="w-[108px] text-right">Acties</TableHead>}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sortedOrders.map((order) => (
                          <TableRow key={order.id} className="table-row-hover">
                            <TableCell className="font-medium">
                              <div className="flex items-center gap-2">
                                {order.customer_name}
                                {order.is_recurring && (
                                  <span title="Onderdeel van herhalende reeks" className="text-dryice">
                                    <Repeat className="h-3.5 w-3.5" aria-hidden="true" />
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell>
                              <span className="sol-telemetry rounded bg-muted/60 px-2 py-0.5 text-foreground/90">
                                {getProductTypeLabel(order)}
                              </span>
                            </TableCell>
                            <TableCell className="text-right tabular-nums">
                              <InlineDryIceKgEditor
                                orderId={order.id}
                                quantityKg={order.quantity_kg}
                                canEdit={canEditOrders}
                                onSaveQuantity={handleQuantityChange}
                              />
                            </TableCell>
                            <TableCell className="tabular-nums text-muted-foreground">
                              {format(new Date(order.scheduled_date), "d MMM yyyy", { locale: nl })}
                            </TableCell>
                            <TableCell>
                              {canEditOrders ? (
                                <Select
                                  value={order.status}
                                  onValueChange={(newStatus) => handleStatusChange(order.id, newStatus)}
                                >
                                  <SelectTrigger
                                    aria-label={`Status voor ${order.customer_name}`}
                                    className={cn(
                                      "h-8 w-[132px] text-xs font-medium",
                                      statusStyles[order.status]?.trigger || "bg-background"
                                    )}
                                  >
                                    <span className="inline-flex items-center gap-1.5 truncate">
                                      <span className={cn("h-1.5 w-1.5 rounded-full shrink-0", statusStyles[order.status]?.dot || "bg-muted-foreground")} />
                                      <SelectValue />
                                    </span>
                                  </SelectTrigger>
                                  <SelectContent className="bg-background border shadow-lg z-50">
                                    {Object.entries(statusLabels).map(([value, label]) => (
                                      <SelectItem key={value} value={value}>{label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              ) : (
                                getStatusBadge(order.status)
                              )}
                            </TableCell>
                            {(canEditOrders || canDeleteOrders) && (
                              <TableCell>
                                <div className="flex items-center justify-end gap-1">
                                  {canEditOrders && order.status !== "completed" && order.status !== "cancelled" && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
                                      onClick={() => handleStatusChange(order.id, "completed")}
                                      title={`Markeer ${order.customer_name} als voltooid`}
                                      aria-label={`Markeer order voor ${order.customer_name} als voltooid`}
                                    >
                                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                                    </Button>
                                  )}
                                  {canEditOrders && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8"
                                      onClick={() => handleEditOrder(order)}
                                      title="Order bewerken"
                                      aria-label={`Order voor ${order.customer_name} bewerken`}
                                    >
                                      <Edit2 className="h-4 w-4" aria-hidden="true" />
                                    </Button>
                                  )}
                                  {canDeleteOrders && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="h-8 w-8 text-destructive hover:text-destructive"
                                      onClick={() => handleDeleteClick(order)}
                                      title="Order verwijderen"
                                      aria-label={`Order voor ${order.customer_name} verwijderen`}
                                    >
                                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </Button>
                                  )}
                                </div>
                              </TableCell>
                            )}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Quick info */}
        <div className="space-y-4">
          <Card className="glass-card">
            <CardHeader className="pb-2 flex flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">Productiecapaciteit</CardTitle>
              <span
                className={cn(
                  "sol-telemetry rounded-full px-2 py-0.5 font-semibold",
                  dailyCapacity > 0 && todayTotal / dailyCapacity > 1
                    ? "bg-destructive/15 text-destructive"
                    : dailyCapacity > 0 && todayTotal / dailyCapacity >= 0.85
                      ? "bg-sol-coral/15 text-[#C94822] dark:text-sol-coral"
                      : "bg-primary/10 text-primary"
                )}
              >
                {dailyCapacity > 0 ? Math.round((todayTotal / dailyCapacity) * 100) : 0}% benut
              </span>
            </CardHeader>
            <CardContent className="space-y-3">
              {/* Live capacity telemetry bar */}
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-300",
                    dailyCapacity > 0 && todayTotal / dailyCapacity > 1
                      ? "bg-destructive"
                      : dailyCapacity > 0 && todayTotal / dailyCapacity >= 0.85
                        ? "bg-sol-coral"
                        : "bg-sol-blue dark:bg-sol-sky"
                  )}
                  style={{ width: `${Math.min(100, dailyCapacity > 0 ? Math.round((todayTotal / dailyCapacity) * 100) : 0)}%` }}
                />
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Dagcapaciteit</span>
                  <span className="font-medium sol-telemetry">{formatNumber(dailyCapacity, 0)} kg</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Vandaag gepland</span>
                  <span className="font-medium sol-telemetry">{formatNumber(todayTotal, 0)} kg</span>
                </div>
                <div className="flex justify-between text-sm border-t border-border/60 pt-2">
                  <span className="text-muted-foreground font-medium">Beschikbaar</span>
                  <span
                    className={cn(
                      "font-semibold sol-telemetry",
                      dailyCapacity - todayTotal >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                    )}
                  >
                    {formatNumber(dailyCapacity - todayTotal, 0)} kg
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>



      <DryIceOrderDialog
        order={selectedOrder ? {
          ...selectedOrder,
          product_type: selectedOrder.product_type as "blocks" | "pellets" | "sticks",
          status: selectedOrder.status as "pending" | "in_progress" | "completed" | "cancelled",
          is_recurring: selectedOrder.is_recurring ?? false,
          product_type_info: productTypes.find(p => p.id === selectedOrder.product_type_id) ? {
            ...productTypes.find(p => p.id === selectedOrder.product_type_id)!,
            description: null,
            is_active: true,
            sort_order: 0,
            created_at: "",
            updated_at: ""
          } : null,
          packaging_info: packagingOptions.find(p => p.id === selectedOrder.packaging_id) ? {
            ...packagingOptions.find(p => p.id === selectedOrder.packaging_id)!,
            description: null,
            is_active: true,
            sort_order: 0,
            created_at: "",
            updated_at: "",
            capacity_kg: null
          } : null,
        } : null}
        open={editDialogOpen}
        onOpenChange={handleEditDialogClose}
        onUpdate={handleOrderUpdated}
        isAdmin={isAdmin}
        canEdit={canEditOrders}
        productTypes={productTypes.map(pt => ({ ...pt, description: null, is_active: true, sort_order: 0, created_at: "", updated_at: "" }))}
        packagingOptions={packagingOptions.map(pkg => ({ ...pkg, description: null, is_active: true, sort_order: 0, created_at: "", updated_at: "", capacity_kg: null }))}
      />

      <CreateDryIceOrderDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
        recentCustomers={quickCustomers}
        onCreated={() => {
          fetchOrders();
          onDataChanged?.();
        }}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Order verwijderen</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>
                  Weet je zeker dat je deze droogijsorder wilt verwijderen?
                </p>
                {orderToDelete && (
                  <div className="rounded-md border border-border bg-muted/40 p-3 text-foreground space-y-0.5">
                    <p className="font-semibold">{orderToDelete.customer_name}</p>
                    <p className="text-xs text-muted-foreground sol-telemetry">
                      {formatNumber(orderToDelete.quantity_kg, 0)} kg · {getProductTypeLabel(orderToDelete)} · {format(new Date(orderToDelete.scheduled_date), "d MMM yyyy", { locale: nl })}
                    </p>
                  </div>
                )}
                {(orderToDelete?.is_recurring || orderToDelete?.parent_order_id) && (
                  <div className="flex rounded-lg border border-border overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setDeleteSeriesScope("single")}
                      className={cn(
                        "flex-1 py-2 text-xs font-medium transition-colors",
                        deleteSeriesScope === "single"
                          ? "bg-primary text-primary-foreground"
                          : "bg-background text-foreground hover:bg-accent"
                      )}
                    >
                      Alleen deze dag
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteSeriesScope("series")}
                      className={cn(
                        "flex-1 py-2 text-xs font-medium border-l border-border transition-colors",
                        deleteSeriesScope === "series"
                          ? "bg-destructive text-destructive-foreground"
                          : "bg-background text-foreground hover:bg-accent"
                      )}
                    >
                      Hele herhalende reeks
                    </button>
                  </div>
                )}
                <p className="text-xs">Deze actie kan niet ongedaan worden gemaakt.</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {(orderToDelete?.is_recurring || orderToDelete?.parent_order_id) && deleteSeriesScope === "series"
                ? "Hele reeks verwijderen"
                : "Verwijderen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DryIceExcelImportDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onImported={() => {
          fetchOrders();
          onDataChanged?.();
        }}
      />

      {permissions.canCreateOrders && (
        <FloatingActionButton
          variant="dryice"
          onClick={() => setCreateDialogOpen(true)}
          label="Nieuwe droogijs order"
        />
      )}
    </div>
  );
}
