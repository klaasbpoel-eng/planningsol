import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { columnOrderKey, parseColumnOrder } from "@/lib/columnOrderPreferences";
import { Navigate } from "react-router-dom";
import { ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronLeft, ChevronRight, FileSpreadsheet, Filter, GripVertical, ListChecks, Loader2, Pencil, RefreshCw, Search, Sparkles, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageLayout } from "@/components/layout/PageLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import type { AppRole } from "@/hooks/useUserPermissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import {
  applyColumnLabels,
  buildColumnLabelMap,
  columnLabelDrafts,
  columnLabelsKey,
  parseColumnLabels,
  type ColumnLabelMap,
} from "@/lib/columnLabels";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { format } from "date-fns";
import { knownListItems, planToRules, sampleValues, type AiRule } from "@/lib/aiFilters";
import { requestFilterPlan } from "@/lib/aiFilterClient";
import { getGasColor } from "@/constants/gasColors";
import {
  exportRamsesCorrectionsExcel,
  getRamsesColumnGroup,
  normalizeColumnToken,
  type RamsesColumnGroup,
} from "@/lib/ramsesCorrectionsExcel";
import { buildColumnFilters, buildSearchFilter, buildValueFilter, canPickValues, cleanDisplayText, collectDistinctValues, findCodeColumn, listItemsWithCodes, applyColumnOrder, moveColumnKey, type DistinctValue, deriveColumns, findTimestampColumn, formatColumnValue, formatDateOnlyValue, groupRowsByTimestamp, buildPeriodFilter, PERIOD_PRESETS, type PeriodPreset, parseListValue, quoteColumnName, type DataColumn, type DataRow, type TimestampGroup } from "@/lib/dataTable";

const TABLE_NAME = "RamsesCorrecties";
const PAGE_SIZES = [25, 50, 100];
const COLUMN_ORDER_KEY = "ramses-correcties-kolomvolgorde";
const EXPORT_BATCH = 1000;
// Rows read to build a tick list of values; enough for the whole table in normal use.
const VALUE_SCAN_LIMIT = 20000;
const EMPTY_FILTERS: Array<{ key: string; op: string; value: unknown }> = [];

/** "1 correctie" / "3 correcties" — the table shows corrections, not generic rows. */
const correctieWord = (count: number) => (count === 1 ? "correctie" : "correcties");

const COLUMN_GROUP_STYLES: Record<
  RamsesColumnGroup,
  { header: string; activeHeader: string; cell: string; dot: string }
> = {
  product: {
    header:
      "bg-slate-100 text-slate-900 border-t-[3px] border-t-sol-blue hover:bg-slate-200/75 dark:bg-slate-900 dark:text-slate-100 dark:border-t-sol-sky dark:hover:bg-slate-800",
    activeHeader:
      "bg-slate-200/90 text-slate-950 border-t-[3px] border-t-sol-blue dark:bg-slate-800 dark:text-white dark:border-t-sol-sky",
    cell: "",
    dot: "bg-sol-blue dark:bg-sol-sky",
  },
  afgeboekt: {
    header:
      "bg-slate-100 text-slate-900 border-t-[3px] border-t-sol-coral hover:bg-slate-200/75 dark:bg-slate-900 dark:text-slate-100 dark:border-t-sol-coral dark:hover:bg-slate-800",
    activeHeader:
      "bg-slate-200/90 text-slate-950 border-t-[3px] border-t-sol-coral dark:bg-slate-800 dark:text-white dark:border-t-sol-coral",
    cell: "bg-slate-50/80 dark:bg-slate-900/35",
    dot: "bg-sol-coral",
  },
  retour: {
    header:
      "bg-slate-100 text-slate-900 border-t-[3px] border-t-teal-700 hover:bg-slate-200/75 dark:bg-slate-900 dark:text-slate-100 dark:border-t-teal-400 dark:hover:bg-slate-800",
    activeHeader:
      "bg-slate-200/90 text-slate-950 border-t-[3px] border-t-teal-700 dark:bg-slate-800 dark:text-white dark:border-t-teal-400",
    cell: "",
    dot: "bg-teal-700 dark:bg-teal-400",
  },
  neutral: {
    header:
      "bg-slate-100 text-slate-900 border-t-[3px] border-t-slate-400 hover:bg-slate-200/75 dark:bg-slate-900 dark:text-slate-100 dark:border-t-slate-500 dark:hover:bg-slate-800",
    activeHeader:
      "bg-slate-200/90 text-slate-950 border-t-[3px] border-t-sol-blue dark:bg-slate-800 dark:text-white dark:border-t-sol-sky",
    cell: "",
    dot: "bg-slate-400 dark:bg-slate-500",
  },
};

function getCylinderIndicatorColor(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes("droogijs")) return "#62B5E5";
  if (lower.includes("crate") || lower.includes("krat") || lower.includes("pallet")) return "#64748B";
  return getGasColor(text, "#004B86");
}

export default function RamsesCorrectionsPage() {
  return (
    <ProtectedRoute allowedRoles={["admin"]}>
      {({ user, role, isAdmin }) =>
        isAdmin ? <RamsesCorrectionsContent userId={user.id} userEmail={user.email} role={role} /> : <Navigate to="/" replace />
      }
    </ProtectedRoute>
  );
}

function RamsesCorrectionsContent({ userId, userEmail, role }: { userId: string; userEmail?: string; role: AppRole }) {
  const { toast } = useToast();
  const [columns, setColumns] = useState<DataColumn[] | null>(null);
  const [rows, setRows] = useState<DataRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(50);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<{ key: string; ascending: boolean } | null>(null);
  const [exporting, setExporting] = useState(false);
  // Labels of the time groups the user has closed; open by default.
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
  // Column names picked by an admin, loaded from and saved to the backend.
  const [columnLabels, setColumnLabels] = useState<ColumnLabelMap>({});
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [labelDrafts, setLabelDrafts] = useState<ColumnLabelMap>({});
  const [savingLabels, setSavingLabels] = useState(false);
  // Filter on one column: the picked column and the value typed for it.
  const [filterColumn, setFilterColumn] = useState("none");
  const [filterInput, setFilterInput] = useState("");
  const [filterTerm, setFilterTerm] = useState("");
  // Values ticked in the list for the picked column, and the lists already read per column.
  const [pickedValues, setPickedValues] = useState<string[]>([]);
  // Filters on other columns stay active while a new column is picked.
  const [savedFilters, setSavedFilters] = useState<Record<string, { term: string; values: string[] }>>({});
  const [period, setPeriod] = useState<PeriodPreset | null>(null);
  const [valueLists, setValueLists] = useState<Record<string, { values: DistinctValue[]; partial: boolean }>>({});
  const [valuesOpen, setValuesOpen] = useState(false);
  const [valuesLoading, setValuesLoading] = useState(false);
  const [valuesError, setValuesError] = useState<string | null>(null);
  // Filters that Lovable AI made from a request in plain language.
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiRules, setAiRules] = useState<AiRule[]>([]);
  const [aiExplanation, setAiExplanation] = useState<string | null>(null);

  // Stored column names are optional: when they cannot be read, the automatic names stay in place.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = await api.appSettings.getByKey(columnLabelsKey(TABLE_NAME));
        if (!cancelled) setColumnLabels(parseColumnLabels(stored?.value));
      } catch {
        /* automatic names are fine */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Short pause while typing so we don't query on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput);
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  // Same short pause for the column filter, so typing does not query per keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      setFilterTerm(filterInput);
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [filterInput]);

  const columnsRef = useRef<DataColumn[] | null>(columns);
  columnsRef.current = columns;

  const activeFilterColumn = useMemo(() => (columns ?? []).find((col) => col.key === filterColumn), [columns, filterColumn]);
  const columnFilters = useMemo(() => {
    const result = [...buildColumnFilters(activeFilterColumn, filterTerm), ...buildValueFilter(activeFilterColumn, pickedValues)];
    for (const [key, saved] of Object.entries(savedFilters)) {
      const col = (columns ?? []).find((c) => c.key === key);
      result.push(...buildColumnFilters(col, saved.term), ...buildValueFilter(col, saved.values));
    }
    return result.length > 0 ? result : EMPTY_FILTERS;
  }, [activeFilterColumn, filterTerm, pickedValues, savedFilters, columns]);
  const periodFilters = useMemo(() => {
    if (!period) return EMPTY_FILTERS;
    const res = buildPeriodFilter(columns ? findTimestampColumn(columns) : null, period, new Date());
    return res.length > 0 ? res : EMPTY_FILTERS;
  }, [columns, period]);
  const valuesPickable = canPickValues(activeFilterColumn);
  const valueList = activeFilterColumn ? valueLists[activeFilterColumn.key] : undefined;

  // Reads the values of one column once via 10ms distinct RPC (with paginated fallback).
  const loadValues = useCallback(
    async (column: DataColumn) => {
      if (valueLists[column.key]) return;
      setValuesLoading(true);
      setValuesError(null);
      try {
        // The codes belonging to this column are read along with it, so the tick list shows "206091 UMCG".
        const codeColumn = findCodeColumn(columns ?? [], column);
        if (typeof (supabase as any).rpc === "function") {
          try {
            const { data: rpcData, error: rpcError } = await (supabase as any).rpc(
              "get_ramses_correcties_distinct_values",
              {
                p_column: column.key,
                p_code_column: codeColumn?.key ?? null,
              },
            );
            if (!rpcError && Array.isArray(rpcData)) {
              setValueLists((current) => ({
                ...current,
                [column.key]: {
                  values: collectDistinctValues(rpcData as DataRow[], column, codeColumn),
                  partial: rpcData.length >= 2000,
                },
              }));
              return;
            }
          } catch {
            // fallback to paginated scan
          }
        }
        const select = [column.key, ...(codeColumn ? [codeColumn.key] : [])].map(quoteColumnName).join(",");
        const all: DataRow[] = [];
        let partial = false;
        for (let from = 0; ; from += EXPORT_BATCH) {
          if (from >= VALUE_SCAN_LIMIT) {
            partial = true;
            break;
          }
          const { data, error: queryError } = await (supabase as any)
            .from(TABLE_NAME)
            .select(select)
            .range(from, from + EXPORT_BATCH - 1);
          if (queryError) throw queryError;
          all.push(...((data ?? []) as DataRow[]));
          if (!data || data.length < EXPORT_BATCH) break;
        }
        setValueLists((current) => ({
          ...current,
          [column.key]: { values: collectDistinctValues(all, column, codeColumn), partial },
        }));
      } catch (e: any) {
        setValuesError(e.message ?? "Onbekende fout");
      } finally {
        setValuesLoading(false);
      }
    },
    [valueLists, columns],
  );

  const togglePickedValue = (value: string) => {
    setPickedValues((current) => (current.includes(value) ? current.filter((v) => v !== value) : [...current, value]));
    setPage(0);
  };

  const buildQuery = useCallback(
    (withCount: boolean) => {
      let query = (supabase as any).from(TABLE_NAME).select("*", withCount ? { count: "exact" } : undefined);
      const cols = columnsRef.current;
      const filter = cols ? buildSearchFilter(cols, search) : null;
      if (filter) query = query.or(filter);
      const apply = (f: { key: string; op: string; value: unknown }) => {
        query = f.op === "or" ? query.or(String(f.value)) : query.filter(quoteColumnName(f.key), f.op, f.value);
      };
      for (const rule of aiRules) for (const f of rule.filters) apply(f);
      for (const columnFilter of columnFilters) apply(columnFilter);
      for (const periodFilter of periodFilters) apply(periodFilter);
      if (sort) query = query.order(sort.key, { ascending: sort.ascending, nullsFirst: false });
      return query;
    },
    [search, sort, columnFilters, aiRules, periodFilters],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const from = page * pageSize;
    const { data, error: queryError, count } = await buildQuery(true).range(from, from + pageSize - 1);
    if (queryError) {
      setError(queryError.message);
      setRows([]);
      setTotal(0);
    } else {
      const result = (data ?? []) as DataRow[];
      setRows(result);
      setTotal(count ?? result.length);
      if (!columnsRef.current && result.length > 0) setColumns(deriveColumns(result, { hideEmpty: true }));
    }
    setLoading(false);
  }, [buildQuery, page, pageSize]);

  useEffect(() => {
    load();
  }, [load]);

  const baseColumns = useMemo(() => columns ?? deriveColumns(rows, { hideEmpty: true }), [columns, rows]);
  const visibleColumns = useMemo(() => applyColumnLabels(baseColumns, columnLabels), [baseColumns, columnLabels]);
  const timestampKey = useMemo(() => findTimestampColumn(visibleColumns), [visibleColumns]);
  // The column used for grouping is not repeated as a table column: its value is already in every group header.
  const [columnOrder, setColumnOrder] = useState<string[]>([]);
  const [columnOrderLoaded, setColumnOrderLoaded] = useState(false);
  const [savingColumnOrder, setSavingColumnOrder] = useState(false);
  const [dragKey, setDragKey] = useState<string | null>(null);

  // One setting per account: the database order wins on every browser and device.
  useEffect(() => {
    let cancelled = false;
    setColumnOrderLoaded(false);
    (async () => {
      try {
        const key = columnOrderKey(TABLE_NAME, userId);
        const stored = await api.appSettings.getByKey(key);
        const databaseOrder = parseColumnOrder(stored?.value);
        // Move an order made before database storage existed only when no setting exists yet.
        const legacyOrder = stored == null ? parseColumnOrder(localStorage.getItem(COLUMN_ORDER_KEY)) : [];
        const nextOrder = databaseOrder.length > 0 ? databaseOrder : legacyOrder;
        if (stored == null && legacyOrder.length > 0) {
          await api.appSettings.upsert(key, JSON.stringify(legacyOrder), `Persoonlijke kolomvolgorde voor ${TABLE_NAME}`);
        }
        if (!cancelled) setColumnOrder(nextOrder);
        localStorage.removeItem(COLUMN_ORDER_KEY);
      } catch {
        if (!cancelled) {
          toast({
            title: "Kolomvolgorde niet geladen",
            description: "De standaardvolgorde wordt gebruikt. Vernieuw de pagina om het opnieuw te proberen.",
            variant: "destructive",
          });
        }
      } finally {
        if (!cancelled) setColumnOrderLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, toast]);

  const tableColumns = useMemo(
    () =>
      applyColumnOrder(
        timestampKey ? visibleColumns.filter((col) => col.key !== timestampKey) : visibleColumns,
        columnOrder,
      ),
    [visibleColumns, timestampKey, columnOrder],
  );
  const saveColumnOrder = async (order: string[]) => {
    const previousOrder = columnOrder;
    setColumnOrder(order);
    setSavingColumnOrder(true);
    try {
      await api.appSettings.upsert(
        columnOrderKey(TABLE_NAME, userId),
        JSON.stringify(order),
        `Persoonlijke kolomvolgorde voor ${TABLE_NAME}`,
      );
      localStorage.removeItem(COLUMN_ORDER_KEY);
    } catch (e: any) {
      setColumnOrder(previousOrder);
      toast({
        title: "Kolomvolgorde niet opgeslagen",
        description: e.message ?? "Probeer het opnieuw.",
        variant: "destructive",
      });
    } finally {
      setSavingColumnOrder(false);
    }
  };
  const dropColumn = (target: string) => {
    if (dragKey && columnOrderLoaded && !savingColumnOrder) {
      void saveColumnOrder(moveColumnKey(tableColumns.map((c) => c.key), dragKey, target));
    }
    setDragKey(null);
  };
  // Codes shown in front of list items: the customer column reads "206091 UMCG" using the customer-number column.
  const codeColumns = useMemo(
    () => new Map(visibleColumns.map((col) => [col.key, findCodeColumn(visibleColumns, col)])),
    [visibleColumns],
  );
  const groups = useMemo(() => {
    if (!timestampKey) return null;
    const kind = visibleColumns.find((c) => c.key === timestampKey)?.kind ?? "text";
    // Group per day: rows on the same date share one header, and that header shows the date without a time.
    return groupRowsByTimestamp(rows, timestampKey, (value) => formatDateOnlyValue(value, kind));
  }, [rows, timestampKey, visibleColumns]);
  const collapsed = useMemo(() => new Set(collapsedGroups), [collapsedGroups]);
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const firstRow = total === 0 ? 0 : page * pageSize + 1;
  const lastRow = Math.min(total, (page + 1) * pageSize);

  const anyFilter =
    search.trim() !== "" || filterTerm.trim() !== "" || pickedValues.length > 0 || aiRules.length > 0 ||
    Object.keys(savedFilters).length > 0 || period !== null;
  // Every active column filter as a removable chip, the one being edited included.
  const filterChips = useMemo(() => {
    const entries: { key: string; term: string; values: string[] }[] = Object.entries(savedFilters).map(([key, f]) => ({ key, ...f }));
    if (filterColumn !== "none" && (filterTerm.trim() !== "" || pickedValues.length > 0))
      entries.push({ key: filterColumn, term: filterTerm.trim(), values: pickedValues });
    return entries.map((e) => {
      const label = visibleColumns.find((c) => c.key === e.key)?.label ?? e.key;
      // A ticked customer is shown the way the tick list showed it, so the chip keeps the number in front of the name.
      const shown = (value: string) => valueLists[e.key]?.values.find((v) => v.value === value)?.label ?? cleanDisplayText(value);
      const parts = [...(e.term ? [`"${e.term}"`] : []), ...e.values.map(shown)];
      const text = parts.length > 2 ? `${parts.slice(0, 2).join(", ")} +${parts.length - 2}` : parts.join(", ");
      return { key: e.key, label, text };
    });
  }, [savedFilters, filterColumn, filterTerm, pickedValues, visibleColumns, valueLists]);

  // Switching column keeps the current filter and opens the saved one of the new column for editing.
  const switchFilterColumn = (value: string) => {
    setSavedFilters((current) => {
      const next = { ...current };
      if (filterColumn !== "none" && (filterInput.trim() !== "" || pickedValues.length > 0))
        next[filterColumn] = { term: filterInput.trim(), values: pickedValues };
      const target = next[value];
      delete next[value];
      setFilterInput(target?.term ?? "");
      setFilterTerm(target?.term ?? "");
      setPickedValues(target?.values ?? []);
      return next;
    });
    setFilterColumn(value);
    setPage(0);
  };

  const removeFilterChip = (key: string) => {
    if (key === filterColumn) {
      setFilterInput("");
      setFilterTerm("");
      setPickedValues([]);
    } else {
      setSavedFilters((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
    setPage(0);
  };
  // What the value box expects depends on the kind of the picked column.
  const filterPlaceholder =
    activeFilterColumn?.kind === "number"
      ? "Bijv. 5 of >10"
      : activeFilterColumn?.kind === "date"
        ? "Bijv. 03-11-2026 of 11-2026"
        : activeFilterColumn?.kind === "boolean"
          ? "Ja of Nee"
          : "Waarde invoegen…";
  const filterInvalid =
    filterTerm.trim() !== "" && !!activeFilterColumn && activeFilterColumn.kind !== "text" && columnFilters.length === 0;
  const filterHint = activeFilterColumn ? `Gebruik voor "${activeFilterColumn.label}" ${filterPlaceholder}` : "";

  const toggleSort = (key: string) => {
    setPage(0);
    setSort((current) => {
      if (current?.key !== key) return { key, ascending: true };
      if (current.ascending) return { key, ascending: false };
      return null;
    });
  };

  // The grouping column has no header in the table, so sorting on it lives next to the group count.
  const toggleDateSort = () => {
    if (!timestampKey) return;
    setPage(0);
    setSort((current) =>
      current?.key === timestampKey && !current.ascending
        ? { key: timestampKey, ascending: true }
        : { key: timestampKey, ascending: false },
    );
  };
  const dateSortAscending = !!sort && sort.key === timestampKey && sort.ascending;

  const toggleGroup = (label: string) =>
    setCollapsedGroups((current) => (current.includes(label) ? current.filter((l) => l !== label) : [...current, label]));

  const clearFilter = () => {
    setFilterColumn("none");
    setFilterInput("");
    setFilterTerm("");
    setPickedValues([]);
    setSavedFilters({});
    setPeriod(null);
    setPage(0);
  };

  /** All list values straight from the table, so customers added after the page loaded are found too. */
  const loadAllListRows = async (): Promise<Record<string, unknown>[]> => {
    const listKeys = visibleColumns.filter((c) => c.list).map((c) => c.key);
    if (listKeys.length === 0) return [];
    const select = listKeys.map((k) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : `"${k}"`)).join(",");
    const { data, error: listError } = await (supabase as any).from(TABLE_NAME).select(select).limit(10000);
    return listError || !Array.isArray(data) ? [] : data;
  };

  const askAi = async () => {
    const question = aiQuestion.trim();
    if (!question || !columns) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const extra = Object.fromEntries(Object.entries(valueLists).map(([key, list]) => [key, list.values.map((v) => v.value)]));
      const plan = await requestFilterPlan({
        question,
        columns: visibleColumns,
        samples: sampleValues(visibleColumns, rows, extra),
        today: format(new Date(), "yyyy-MM-dd"),
      });
      const { rules, skipped } = planToRules(visibleColumns, plan, knownListItems(visibleColumns, [...rows, ...(await loadAllListRows())], extra));
      setAiRules(rules);
      setAiExplanation(
        rules.length === 0
          ? plan.explanation || "De AI kon hier geen filter van maken. Probeer het anders te omschrijven."
          : `${plan.explanation}${skipped > 0 ? ` (${skipped} onderdeel${skipped === 1 ? "" : "en"} kon niet worden toegepast.)` : ""}`,
      );
      setPage(0);
    } catch (e: any) {
      setAiError(e.message ?? "De AI kon je vraag nu niet verwerken.");
    } finally {
      setAiLoading(false);
    }
  };

  const removeAiRule = (id: string) => {
    setAiRules((current) => current.filter((rule) => rule.id !== id));
    setPage(0);
  };

  const clearAi = () => {
    setAiRules([]);
    setAiExplanation(null);
    setAiError(null);
    setPage(0);
  };

  const openLabels = () => {
    setLabelDrafts(columnLabelDrafts(visibleColumns));
    setLabelsOpen(true);
  };

  const saveLabels = async () => {
    setSavingLabels(true);
    try {
      const map = buildColumnLabelMap(baseColumns, labelDrafts);
      await api.appSettings.upsert(columnLabelsKey(TABLE_NAME), JSON.stringify(map), `Kolomnamen voor ${TABLE_NAME}`);
      setColumnLabels(map);
      setLabelsOpen(false);
      toast({
        title: "Kolomnamen opgeslagen",
        description: `${Object.keys(map).length} ${Object.keys(map).length === 1 ? "kolom" : "kolommen"} aangepast.`,
      });
    } catch (e: any) {
      toast({ title: "Opslaan mislukt", description: e.message, variant: "destructive" });
    } finally {
      setSavingLabels(false);
    }
  };

  const resetLabels = async () => {
    setSavingLabels(true);
    try {
      await api.appSettings.upsert(columnLabelsKey(TABLE_NAME), "{}", `Kolomnamen voor ${TABLE_NAME}`);
      setColumnLabels({});
      setLabelDrafts(columnLabelDrafts(baseColumns));
      toast({ title: "Kolomnamen hersteld", description: "De automatische namen zijn weer in gebruik." });
    } catch (e: any) {
      toast({ title: "Herstellen mislukt", description: e.message, variant: "destructive" });
    } finally {
      setSavingLabels(false);
    }
  };

  const renderCellValue = (col: DataColumn, row: DataRow) => {
    if (col.list && parseListValue(row[col.key])?.some(Boolean)) {
      return (
        <div className="flex flex-wrap gap-1">
          {listItemsWithCodes(row, col, codeColumns.get(col.key) ?? null)
            .filter(Boolean)
            .map((item, i) => (
              <span key={i} className="rounded-md border border-border bg-background/70 px-1.5 py-0.5 text-xs">
                {item}
              </span>
            ))}
        </div>
      );
    }

    const formatted =
      codeColumns.get(col.key) && row[col.key]
        ? listItemsWithCodes(row, col, codeColumns.get(col.key) ?? null)[0] || formatColumnValue(col, row[col.key])
        : formatColumnValue(col, row[col.key]);

    if (!formatted || formatted === "—") {
      return <span className="text-muted-foreground/70">{formatted}</span>;
    }

    const keyToken = normalizeColumnToken(col.key);
    const labelToken = normalizeColumnToken(col.label);

    if (keyToken === "typecilinder" || keyToken === "type" || labelToken === "typecilinder") {
      return (
        <span className="inline-flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-black/10 dark:ring-white/15"
            style={{ backgroundColor: getCylinderIndicatorColor(formatted) }}
            aria-hidden="true"
          />
          <span className="font-medium text-foreground">{formatted}</span>
        </span>
      );
    }

    if (keyToken === "capaciteit" || labelToken === "capaciteit") {
      return (
        <span className="inline-flex items-center rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-800 tabular-nums dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
          {formatted}
        </span>
      );
    }

    if (keyToken === "afgeboektop" || keyToken === "nrdnnum" || labelToken.startsWith("afgeboekt")) {
      return (
        <span className="inline-flex items-center rounded-md border border-orange-300/90 bg-orange-50 px-2 py-0.5 text-xs font-semibold text-orange-950 tabular-nums dark:border-orange-500/40 dark:bg-orange-950/60 dark:text-orange-100">
          {formatted}
        </span>
      );
    }

    if (keyToken === "retourvia" || keyToken === "othernrdnnum" || labelToken.startsWith("retour")) {
      return (
        <span className="inline-flex items-center rounded-md border border-teal-300/90 bg-teal-50 px-2 py-0.5 text-xs font-semibold text-teal-950 tabular-nums dark:border-teal-500/40 dark:bg-teal-950/60 dark:text-teal-100">
          {formatted}
        </span>
      );
    }

    if (keyToken.startsWith("debiteurnummer") || labelToken.startsWith("debiteurnummer")) {
      return <span className="text-sm font-medium text-slate-700 tabular-nums dark:text-slate-200">{formatted}</span>;
    }

    return <span className="text-foreground">{formatted}</span>;
  };

  const renderRow = (row: DataRow, index: number, stripeIndex = index) => (
    <TableRow
      key={String(row.id ?? index)}
      className={`${groups ? "bg-card" : stripeIndex % 2 === 0 ? "bg-card" : "bg-muted/25"} hover:bg-slate-100/70 dark:hover:bg-slate-800/50 ${loading ? "opacity-60" : ""}`}
    >
      {tableColumns.map((col, colIdx) => {
        const group = getRamsesColumnGroup(col);
        const prevGroup = colIdx > 0 ? getRamsesColumnGroup(tableColumns[colIdx - 1]) : group;
        const groupBoundary = colIdx > 0 && group !== prevGroup;
        return (
          <TableCell
            key={col.key}
            className={`whitespace-nowrap ${col.kind === "number" ? "text-right tabular-nums" : ""} ${COLUMN_GROUP_STYLES[group].cell} ${groupBoundary ? "border-l-2 border-l-slate-300 dark:border-l-slate-700" : ""}`}
          >
            {renderCellValue(col, row)}
          </TableCell>
        );
      })}
    </TableRow>
  );

  const renderGroupHeader = (group: TimestampGroup) => {
    const open = !collapsed.has(group.label);
    const count = group.indexes.length;
    return (
      <TableRow
        key={`groep-${group.label}-${group.indexes[0]}`}
        className="border-y border-slate-200 bg-slate-100/85 hover:bg-slate-200/60 dark:border-slate-700/80 dark:bg-slate-800/75 dark:hover:bg-slate-800"
      >
        <TableCell colSpan={Math.max(tableColumns.length, 1)} className="p-0">
          <button
            type="button"
            onClick={() => toggleGroup(group.label)}
            aria-expanded={open}
            aria-label={`${open ? "Klap" : "Open"} tijdgroep ${group.empty ? "zonder tijdstip" : group.label}`}
            className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-slate-600 transition-transform dark:text-slate-300 ${open ? "rotate-90" : ""}`} />
            <span className="whitespace-nowrap font-semibold text-slate-900 tabular-nums dark:text-slate-100">
              {group.empty ? "Zonder tijdstip" : group.label}
            </span>
            <span className="whitespace-nowrap rounded-full border border-slate-300/90 bg-background px-2 py-0.5 text-[11px] font-medium text-slate-700 tabular-nums dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200">
              {count.toLocaleString("nl-NL")} {correctieWord(count)}
            </span>
          </button>
        </TableCell>
      </TableRow>
    );
  };

  const fetchAllExportData = async () => {
    const all: DataRow[] = [];
    for (let from = 0; ; from += EXPORT_BATCH) {
      const { data, error: queryError } = await buildQuery(false).range(from, from + EXPORT_BATCH - 1);
      if (queryError) throw queryError;
      all.push(...((data ?? []) as DataRow[]));
      if (!data || data.length < EXPORT_BATCH) break;
    }
    const base = columns ?? deriveColumns(all, { hideEmpty: true });
    const ordered = applyColumnLabels(applyColumnOrder(base, columnOrder), columnLabels);
    return { all, exportCols: ordered };
  };

  const exportExcel = async () => {
    setExporting(true);
    try {
      const { all, exportCols } = await fetchAllExportData();
      await exportRamsesCorrectionsExcel(exportCols, all);
      toast({ title: "Excel-export klaar", description: `${all.length.toLocaleString("nl-NL")} ${correctieWord(all.length)} gedownload (.xlsx).` });
    } catch (e: any) {
      toast({ title: "Excel-export mislukt", description: e.message, variant: "destructive" });
    } finally {
      setExporting(false);
    }
  };

  return (
    <PageLayout
      userEmail={userEmail}
      role={role}
      isAdmin
      fullWidth
      title="Ramses-correcties"
      description="Overzicht van alle correcties uit Ramses."
      titleIcon={<FileSpreadsheet className="h-6 w-6 text-primary" />}
    >
      <Card className="overflow-hidden border-border bg-card shadow-sm">
        <CardHeader className="gap-4 md:flex-row md:items-end md:justify-between md:space-y-0">
          <div>
            <CardTitle>Correcties</CardTitle>
            <CardDescription>
              {loading ? "Laden…" : `${total.toLocaleString("nl-NL")} ${correctieWord(total)}${anyFilter ? " gevonden" : ""}`}
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative sm:w-72">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Zoeken…"
                className="pl-9"
                aria-label="Zoeken in correcties"
                disabled={!columns}
              />
            </div>
            <Button variant="outline" onClick={openLabels} disabled={!columns}>
              <Pencil className="mr-2 h-4 w-4" />
              Kolomnamen
            </Button>
            {columnOrder.length > 0 && (
              <Button variant="outline" onClick={() => void saveColumnOrder([])} disabled={savingColumnOrder}>
                {savingColumnOrder ? "Volgorde opslaan…" : "Volgorde herstellen"}
              </Button>
            )}
            <Button variant="outline" onClick={load} disabled={loading}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              Vernieuwen
            </Button>
            <Button variant="outline" onClick={exportExcel} disabled={exporting || total === 0}>
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              {exporting ? "Exporteren…" : "Exporteer Excel"}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="space-y-2 rounded-lg border border-border bg-muted/35 p-3 dark:bg-muted/20"
            onSubmit={(e) => {
              e.preventDefault();
              askAi();
            }}
          >
            <label htmlFor="ai-vraag" className="flex items-center gap-1.5 text-sm font-medium text-foreground">
              <Sparkles className="h-4 w-4 text-primary" />
              Zoeken in gewone taal
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="ai-vraag"
                value={aiQuestion}
                onChange={(e) => setAiQuestion(e.target.value)}
                placeholder="Bijv. alle correcties van Jansen in oktober, of zending 123 en 456"
                maxLength={500}
                disabled={!columns || aiLoading}
              />
              <Button
                type="submit"
                disabled={!columns || aiLoading || aiQuestion.trim() === ""}
                className="sm:w-auto"
              >
                {aiLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
                {aiLoading ? "Bezig…" : "Filters maken"}
              </Button>
            </div>
            {aiError && <p className="text-sm text-destructive">{aiError}</p>}
            {aiExplanation && <p className="text-sm text-muted-foreground">{aiExplanation}</p>}
            {aiRules.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {aiRules.map((rule) => (
                  <span
                    key={rule.id}
                    className="inline-flex items-center gap-1 rounded-full border border-primary/40 bg-primary/15 py-0.5 pl-3 pr-1 text-xs"
                  >
                    {rule.description}
                    <button
                      type="button"
                      onClick={() => removeAiRule(rule.id)}
                      className="rounded-full p-0.5 text-muted-foreground hover:bg-primary/20 hover:text-foreground"
                      aria-label={`Filter weghalen: ${rule.description}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
                <Button type="button" variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={clearAi}>
                  AI-filters wissen
                </Button>
              </div>
            )}
          </form>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <Filter className="h-3.5 w-3.5" />
              Filteren op kolom
            </span>
            <SearchableSelect
              options={[
                { value: "none", label: "Kies een kolom" },
                ...visibleColumns.map((col) => ({ value: col.key, label: col.label })),
              ]}
              value={filterColumn}
              onValueChange={switchFilterColumn}
              placeholder="Kies een kolom"
              searchPlaceholder="Zoek een kolom…"
              className="w-full sm:w-60"
              disabled={!columns}
              ariaLabel={`Kolom kiezen om op te filteren, nu: ${
                visibleColumns.find((col) => col.key === filterColumn)?.label ?? "geen"
              }`}
            />
            <Input
              value={filterInput}
              onChange={(e) => setFilterInput(e.target.value)}
              placeholder={filterPlaceholder}
              className="w-full sm:w-56"
              aria-label="Filterwaarde"
              disabled={!columns || filterColumn === "none"}
            />
            {valuesPickable && activeFilterColumn && (
              <Popover
                open={valuesOpen}
                onOpenChange={(open) => {
                  setValuesOpen(open);
                  if (open) loadValues(activeFilterColumn);
                }}
              >
                <PopoverTrigger asChild>
                  <Button variant={pickedValues.length > 0 ? "secondary" : "outline"} className="w-full sm:w-auto">
                    <ListChecks className="mr-2 h-4 w-4" />
                    {pickedValues.length === 0
                      ? "Waarden kiezen"
                      : `${pickedValues.length.toLocaleString("nl-NL")} ${pickedValues.length === 1 ? "waarde" : "waarden"} gekozen`}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-80 p-0" align="start">
                  <Command>
                    <CommandInput placeholder={`Zoek in ${activeFilterColumn.label}…`} />
                    <CommandList className="max-h-72">
                      {valuesLoading ? (
                        <p className="p-4 text-center text-sm text-muted-foreground">Waarden laden…</p>
                      ) : valuesError ? (
                        <p className="p-4 text-sm text-destructive">De waarden konden niet worden geladen: {valuesError}</p>
                      ) : (
                        <>
                          <CommandEmpty>Geen waarden gevonden.</CommandEmpty>
                          <CommandGroup>
                            {(valueList?.values ?? []).map((option) => {
                              const picked = pickedValues.includes(option.value);
                              return (
                                <CommandItem
                                  key={option.value}
                                  value={option.label}
                                  onSelect={() => togglePickedValue(option.value)}
                                  aria-selected={picked}
                                >
                                  <span
                                    className={`mr-2 flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-primary ${
                                      picked ? "bg-primary text-primary-foreground" : "opacity-60"
                                    }`}
                                    aria-hidden="true"
                                  >
                                    {picked && <Check className="h-3 w-3" />}
                                  </span>
                                  <span className="flex-1 truncate">{option.label}</span>
                                  <span className="ml-2 text-xs tabular-nums text-muted-foreground">
                                    {option.count.toLocaleString("nl-NL")}
                                  </span>
                                </CommandItem>
                              );
                            })}
                          </CommandGroup>
                        </>
                      )}
                    </CommandList>
                  </Command>
                  <div className="flex items-center justify-between gap-2 border-t p-2 text-xs text-muted-foreground">
                    <span>
                      {valueList?.partial
                        ? `Eerste ${VALUE_SCAN_LIMIT.toLocaleString("nl-NL")} correcties bekeken`
                        : `${(valueList?.values.length ?? 0).toLocaleString("nl-NL")} verschillende waarden`}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => {
                        setPickedValues([]);
                        setPage(0);
                      }}
                      disabled={pickedValues.length === 0}
                    >
                      Vinkjes wissen
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
            )}
            {(filterColumn !== "none" || filterInput !== "" || filterChips.length > 0 || period !== null) && (
              <Button variant="ghost" size="sm" onClick={clearFilter}>
                Filter wissen
              </Button>
            )}
            {filterInvalid && <p className="w-full text-xs text-muted-foreground">{filterHint}</p>}
          </div>
          {timestampKey && (
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Periode">
              <span className="text-sm text-muted-foreground">Periode</span>
              {PERIOD_PRESETS.map((preset) => (
                <Button
                  key={preset.id}
                  size="sm"
                  variant={period === preset.id ? "default" : "outline"}
                  aria-pressed={period === preset.id}
                  className="h-8 rounded-full"
                  onClick={() => {
                    setPeriod((current) => (current === preset.id ? null : preset.id));
                    setPage(0);
                  }}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          )}
          {filterChips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2" aria-label="Actieve filters">
              <span className="text-sm text-muted-foreground">Actieve filters</span>
              {filterChips.map((chip) => (
                <span
                  key={chip.key}
                  className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm ${
                    chip.key === filterColumn ? "border-primary bg-primary/10" : "bg-muted"
                  }`}
                >
                  <button type="button" className="hover:underline" onClick={() => chip.key !== filterColumn && switchFilterColumn(chip.key)}>
                    <span className="font-medium">{chip.label}:</span> {chip.text}
                  </button>
                  <button
                    type="button"
                    aria-label={`Filter op ${chip.label} verwijderen`}
                    className="rounded-full p-0.5 hover:bg-background"
                    onClick={() => removeFilterChip(chip.key)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          {error ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
              <p className="font-medium text-destructive">De correcties konden niet worden geladen.</p>
              <p className="mt-1 text-muted-foreground">{error}</p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
                <div className="flex flex-wrap items-center gap-3">
                  {groups && groups.length > 0 && (
                    <span>
                      {groups.length.toLocaleString("nl-NL")}{" "}
                      {groups.length === 1 ? "tijdgroep" : "tijdgroepen"} op deze pagina
                    </span>
                  )}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-background px-2.5 py-0.5 font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                      <span className="h-2 w-2 rounded-full bg-sol-blue dark:bg-sol-sky" aria-hidden="true" />
                      Cilinder & capaciteit
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-background px-2.5 py-0.5 font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                      <span className="h-2 w-2 rounded-full bg-sol-coral" aria-hidden="true" />
                      Afgeboekt op
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-background px-2.5 py-0.5 font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                      <span className="h-2 w-2 rounded-full bg-teal-700 dark:bg-teal-400" aria-hidden="true" />
                      Retour via
                    </span>
                  </div>
                </div>
                {groups && groups.length > 0 && (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={toggleDateSort}
                      aria-label="Sorteer op datum"
                    >
                      {dateSortAscending ? <ArrowUp className="mr-1 h-3.5 w-3.5" /> : <ArrowDown className="mr-1 h-3.5 w-3.5" />}
                      {dateSortAscending ? "Oudste eerst" : "Nieuwste eerst"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => setCollapsedGroups([])}
                      disabled={collapsedGroups.length === 0}
                    >
                      Alles openen
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={() => setCollapsedGroups(groups.map((g) => g.label))}
                      disabled={groups.every((g) => collapsed.has(g.label))}
                    >
                      Alles sluiten
                    </Button>
                  </div>
                )}
              </div>
              <Table wrapperClassName="max-h-[68vh] overflow-auto rounded-lg border border-border bg-card shadow-sm">
                <TableHeader className="sticky top-0 z-20 [&_tr]:border-b-2 [&_tr]:border-slate-300 dark:[&_tr]:border-slate-700 shadow-xs">
                  <TableRow className="hover:bg-transparent">
                    {tableColumns.map((col, colIdx) => {
                      const active = sort?.key === col.key;
                      const Icon = !active ? ArrowUpDown : sort.ascending ? ArrowUp : ArrowDown;
                      const group = getRamsesColumnGroup(col);
                      const prevGroup = colIdx > 0 ? getRamsesColumnGroup(tableColumns[colIdx - 1]) : group;
                      const groupBoundary = colIdx > 0 && group !== prevGroup;
                      const showGroupDot = (colIdx === 0 || groupBoundary) && group !== "neutral";
                      const styles = COLUMN_GROUP_STYLES[group];
                      return (
                        <TableHead
                          key={col.key}
                          draggable={columnOrderLoaded && !savingColumnOrder}
                          onDragStart={(e) => {
                            setDragKey(col.key);
                            e.dataTransfer.effectAllowed = "move";
                          }}
                          onDragOver={(e) => e.preventDefault()}
                          onDrop={(e) => {
                            e.preventDefault();
                            dropColumn(col.key);
                          }}
                          onDragEnd={() => setDragKey(null)}
                          title="Sleep om de kolom te verplaatsen"
                          className={`cursor-grab whitespace-nowrap transition-colors ${active ? styles.activeHeader : styles.header} ${groupBoundary ? "border-l-2 border-l-slate-300 dark:border-l-slate-700" : ""} ${col.kind === "number" ? "text-right" : ""} ${dragKey === col.key ? "opacity-50" : ""}`}
                        >
                          <GripVertical className="mr-1 inline h-3.5 w-3.5 text-slate-400 dark:text-slate-500" aria-hidden />
                          <button
                            type="button"
                            onClick={() => toggleSort(col.key)}
                            className="inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:text-slate-950 dark:text-slate-100 dark:hover:text-white"
                            aria-label={`Sorteer op ${col.label}`}
                          >
                            {showGroupDot && <span className={`h-2 w-2 shrink-0 rounded-full ${styles.dot}`} aria-hidden="true" />}
                            {col.label}
                            <Icon className={`h-3.5 w-3.5 ${active ? "text-slate-950 dark:text-white" : "text-slate-500 dark:text-slate-400"}`} />
                          </button>
                        </TableHead>
                      );
                    })}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading && rows.length === 0 ? (
                    Array.from({ length: 8 }).map((_, i) => (
                      <TableRow key={i}>
                        <TableCell colSpan={Math.max(tableColumns.length, 1)}>
                          <Skeleton className="h-5 w-full" />
                        </TableCell>
                      </TableRow>
                    ))
                  ) : rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={Math.max(tableColumns.length, 1)} className="h-24 text-center text-muted-foreground">
                        {anyFilter ? "Geen correcties gevonden voor deze filter." : "Er zijn (nog) geen correcties zichtbaar."}
                      </TableCell>
                    </TableRow>
                  ) : groups ? (
                    groups.map((group) => (
                      <Fragment key={`groep-${group.label}-${group.indexes[0]}`}>
                        {renderGroupHeader(group)}
                        {!collapsed.has(group.label) &&
                          group.indexes.map((rowIndex, pos) => renderRow(rows[rowIndex], rowIndex, pos))}
                      </Fragment>
                    ))
                  ) : (
                    rows.map((row, i) => renderRow(row, i, i))
                  )}
                </TableBody>
              </Table>
            </>
          )}

          <div className="flex flex-col items-center justify-between gap-3 text-sm text-muted-foreground sm:flex-row">
            <div className="flex items-center gap-2">
              <span>Correcties per pagina</span>
              <Select
                value={String(pageSize)}
                onValueChange={(v) => {
                  setPageSize(Number(v));
                  setPage(0);
                }}
              >
                <SelectTrigger className="h-8 w-20">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAGE_SIZES.map((size) => (
                    <SelectItem key={size} value={String(size)}>
                      {size}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-center gap-3">
              <span>
                {firstRow.toLocaleString("nl-NL")}–{lastRow.toLocaleString("nl-NL")} van {total.toLocaleString("nl-NL")}
              </span>
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setPage((p) => p - 1)} disabled={page === 0 || loading} aria-label="Vorige pagina">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setPage((p) => p + 1)} disabled={page + 1 >= pageCount || loading} aria-label="Volgende pagina">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={labelsOpen} onOpenChange={setLabelsOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Kolomnamen</DialogTitle>
            <DialogDescription>
              Geef elke kolom een eigen naam. De namen worden in de database opgeslagen en gelden voor iedereen.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {baseColumns.map((col) => (
              <div key={col.key} className="space-y-1">
                <label htmlFor={`kolomnaam-${col.key}`} className="text-xs text-muted-foreground">
                  Achter de schermen: {col.key}
                </label>
                <Input
                  id={`kolomnaam-${col.key}`}
                  value={labelDrafts[col.key] ?? ""}
                  onChange={(e) => setLabelDrafts((current) => ({ ...current, [col.key]: e.target.value }))}
                  placeholder={col.label}
                />
              </div>
            ))}
          </div>
          <DialogFooter className="flex-wrap gap-2 sm:justify-between">
            <Button
              variant="ghost"
              onClick={resetLabels}
              disabled={savingLabels || Object.keys(columnLabels).length === 0}
            >
              Automatische namen herstellen
            </Button>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setLabelsOpen(false)} disabled={savingLabels}>
                Sluiten
              </Button>
              <Button onClick={saveLabels} disabled={savingLabels}>
                {savingLabels ? "Opslaan…" : "Opslaan"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
