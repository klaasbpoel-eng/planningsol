import { useState, useEffect, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Plus,
  MoreHorizontal,
  Pencil,
  Trash2,
  Loader2,
  CheckCircle2,
  Clock,
  AlertCircle,
  ListTodo,
  Filter,
  Search,
  User,
  Download,
  UserPlus,
} from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { AdminLoadState } from "@/components/admin/layout/AdminLoadState";
import { TASK_VIEWS, matchesTaskView, taskViewCounts, type TaskView } from "@/lib/admin/tasks";
import { downloadExcel } from "@/lib/admin/exportExcel";
import { format, parseISO, isPast, isToday } from "date-fns";
import { nl } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { TaskFormDialog } from "./TaskFormDialog";
import type { Database } from "@/integrations/supabase/types";

type Task = Database["public"]["Tables"]["tasks"]["Row"];
type TaskType = Database["public"]["Tables"]["task_types"]["Row"];
type Profile = Database["public"]["Tables"]["profiles"]["Row"];

interface TaskWithRelations extends Task {
  profiles?: Profile | null;
  task_types?: TaskType | null;
}

export function TaskList() {
  const [tasks, setTasks] = useState<TaskWithRelations[]>([]);
  const [employees, setEmployees] = useState<Profile[]>([]);
  const [taskTypes, setTaskTypes] = useState<TaskType[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [params, setParams] = useSearchParams();
  const view = (TASK_VIEWS.find((v) => v.value === params.get("weergave"))?.value ?? "alle") as TaskView;
  const today = format(new Date(), "yyyy-MM-dd");
  const setView = (next: TaskView) => {
    setSelected(new Set());
    setParams(
      (prev) => {
        const updated = new URLSearchParams(prev);
        if (next === "alle") updated.delete("weergave");
        else updated.set("weergave", next);
        return updated;
      },
      { replace: true }
    );
  };
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [taskToDelete, setTaskToDelete] = useState<TaskWithRelations | null>(null);
  const [deleteSeriesMode, setDeleteSeriesMode] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteAllDialogOpen, setDeleteAllDialogOpen] = useState(false);
  const [deletingAll, setDeletingAll] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [employeeFilter, setEmployeeFilter] = useState<string>("all");
  const [taskTypeFilter, setTaskTypeFilter] = useState<string>("all");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    void fetchData();
  }, []);

  const fetchData = async () => {
    setLoadError(false);
    try {
      const [tasksRes, employeesRes, typesRes] = await Promise.all([
        supabase.from("tasks").select("*").order("due_date", { ascending: true }),
        supabase.from("profiles").select("*"),
        supabase.from("task_types").select("*").eq("is_active", true),
      ]);

      if (tasksRes.error) throw tasksRes.error;
      if (employeesRes.error) throw employeesRes.error;
      if (typesRes.error) throw typesRes.error;

      const employeesData = employeesRes.data || [];
      const typesData = typesRes.data || [];

      // tasks.assigned_to stores profile.id (fallback to user_id for legacy records)
      const tasksWithRelations: TaskWithRelations[] = (tasksRes.data || []).map((task) => {
        const profile = task.assigned_to
          ? employeesData.find(
              (e) =>
                e.id === task.assigned_to ||
                Boolean(e.user_id && e.user_id === task.assigned_to)
            ) || null
          : null;
        const taskType = typesData.find((t) => t.id === task.type_id) || null;
        return { ...task, profiles: profile, task_types: taskType };
      });

      setTasks(tasksWithRelations);
      setEmployees(employeesData);
      setTaskTypes(typesData);
    } catch (error) {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateTask = () => {
    setSelectedTask(null);
    setFormMode("create");
    setFormDialogOpen(true);
  };

  const handleEditTask = (task: Task) => {
    setSelectedTask(task);
    setFormMode("edit");
    setFormDialogOpen(true);
  };

  const handleDeleteClick = (task: TaskWithRelations) => {
    setTaskToDelete(task);
    setDeleteSeriesMode(false);
    setDeleteDialogOpen(true);
  };

  const handleDeleteConfirm = async () => {
    if (!taskToDelete) return;

    setDeleting(true);
    try {
      if (deleteSeriesMode && taskToDelete.series_id) {
        const { error } = await supabase
          .from("tasks")
          .delete()
          .eq("series_id", taskToDelete.series_id);
        if (error) throw error;
        toast.success("Gehele takenreeks verwijderd");
      } else {
        const { error } = await supabase.from("tasks").delete().eq("id", taskToDelete.id);
        if (error) throw error;
        toast.success("Taak verwijderd");
      }
      void fetchData();
    } catch (error) {
      toast.error("Fout bij verwijderen van taak");
    } finally {
      setDeleting(false);
      setDeleteDialogOpen(false);
      setTaskToDelete(null);
    }
  };

  const handleDeleteAllConfirm = async () => {
    setDeletingAll(true);
    try {
      const idsToDelete = [...selected];
      const { error } = await supabase.from("tasks").delete().in("id", idsToDelete);
      if (error) throw error;

      toast.success(idsToDelete.length === 1 ? "1 taak verwijderd" : `${idsToDelete.length} taken verwijderd`);
      setSelected(new Set());
      void fetchData();
    } catch (error) {
      toast.error("Fout bij verwijderen van taken");
    } finally {
      setDeletingAll(false);
      setDeleteAllDialogOpen(false);
    }
  };

  /** One update per task, the same write as changing a single task. */
  const bulkUpdate = async (changes: { status?: string; assigned_to?: string | null }, doneText: (n: number) => string) => {
    const ids = [...selected];
    if (ids.length === 0) return;
    setBulkBusy(true);
    const results = await Promise.all(ids.map((id) => supabase.from("tasks").update(changes).eq("id", id)));
    const failed = results.filter((r) => r.error).length;
    if (ids.length - failed > 0) toast.success(doneText(ids.length - failed));
    if (failed > 0) toast.error(`${failed} ${failed === 1 ? "taak kon" : "taken konden"} niet worden bijgewerkt. Probeer het opnieuw.`);
    setSelected(new Set());
    setBulkBusy(false);
    void fetchData();
  };

  const exportExcel = async () => {
    await downloadExcel(
      `taken-${today}`,
      "Taken",
      filteredTasks.map((t) => ({
        Taak: t.title?.trim() || t.task_types?.name || "Taak",
        Categorie: t.task_types?.name ?? "",
        Medewerker: getEmployeeName(t),
        Datum: t.due_date.slice(0, 10),
        Van: t.start_time?.slice(0, 5) ?? "",
        Tot: t.end_time?.slice(0, 5) ?? "",
        Status: getStatusLabel(t.status),
        Prioriteit: getPriorityLabel(t.priority),
      }))
    );
  };

  const handleStatusChange = async (task: Task, newStatus: string) => {
    try {
      const { error } = await supabase
        .from("tasks")
        .update({ status: newStatus })
        .eq("id", task.id);

      if (error) throw error;

      toast.success("Status bijgewerkt");
      void fetchData();
    } catch (error) {
      toast.error("Fout bij bijwerken van status");
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircle2 className="h-3.5 w-3.5 text-success" />;
      case "in_progress":
        return <Clock className="h-3.5 w-3.5 text-warning" />;
      default:
        return <ListTodo className="h-3.5 w-3.5 text-muted-foreground" />;
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case "completed":
        return "Voltooid";
      case "in_progress":
        return "In uitvoering";
      default:
        return "In afwachting";
    }
  };

  const getStatusStyle = (status: string) => {
    switch (status) {
      case "completed":
        return "bg-success/10 text-foreground border-success/40";
      case "in_progress":
        return "bg-warning/10 text-foreground border-warning/40";
      default:
        return "bg-muted text-muted-foreground border-border";
    }
  };

  const getPriorityStyle = (priority: string) => {
    switch (priority) {
      case "high":
        return "bg-destructive/10 text-destructive border-destructive/20";
      case "medium":
        return "bg-primary/10 text-primary border-primary/30";
      default:
        return "bg-muted text-muted-foreground border-border";
    }
  };

  const getPriorityLabel = (priority: string) => {
    switch (priority) {
      case "high":
        return "Hoog";
      case "medium":
        return "Gemiddeld";
      default:
        return "Laag";
    }
  };

  const getEmployeeName = (task: TaskWithRelations) => {
    if (!task.assigned_to) return "Algemeen (Iedereen)";
    return task.profiles?.full_name || task.profiles?.email?.split("@")[0] || "Onbekend";
  };

  const getDueDateStyle = (dueDate: string, status: string) => {
    if (status === "completed") return "text-muted-foreground";
    const date = parseISO(dueDate);
    if (isPast(date) && !isToday(date)) return "text-destructive font-semibold";
    if (isToday(date)) return "text-foreground font-semibold";
    return "text-muted-foreground";
  };

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (!matchesTaskView(t, view, today)) return false;
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (employeeFilter !== "all") {
        if (employeeFilter === "__everyone__") {
          if (t.assigned_to) return false;
        } else if (t.profiles?.id !== employeeFilter && t.assigned_to !== employeeFilter) {
          return false;
        }
      }
      if (taskTypeFilter !== "all" && t.type_id !== taskTypeFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (q) {
        const hay = `${t.title || ""} ${t.task_types?.name || ""} ${getEmployeeName(t)}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [tasks, statusFilter, employeeFilter, taskTypeFilter, priorityFilter, searchQuery, view, today]);

  const activeFilterCount =
    [statusFilter, employeeFilter, taskTypeFilter, priorityFilter].filter((f) => f !== "all").length +
    (searchQuery.trim() ? 1 : 0);

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
    setEmployeeFilter("all");
    setTaskTypeFilter("all");
    setPriorityFilter("all");
  };

  const viewCounts = useMemo(() => taskViewCounts(tasks, today), [tasks, today]);
  const allSelected = filteredTasks.length > 0 && filteredTasks.every((t) => selected.has(t.id));

  if (loading || loadError) {
    return <AdminLoadState loading={loading} error={loadError} onRetry={() => { setLoading(true); void fetchData(); }} what="de taken">{null}</AdminLoadState>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div role="tablist" aria-label="Weergave" className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-muted/40 p-1">
          {TASK_VIEWS.map((item) => (
            <button
              key={item.value}
              role="tab"
              type="button"
              aria-selected={view === item.value}
              onClick={() => setView(item.value)}
              className={cn(
                "flex items-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                view === item.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {item.label}
              <span
                className={cn(
                  "rounded-full px-1.5 text-xs tabular-nums",
                  item.value === "te-laat" && viewCounts["te-laat"] > 0 ? "bg-destructive text-destructive-foreground" : "bg-muted text-muted-foreground"
                )}
              >
                {viewCounts[item.value]}
              </span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant={showFilters ? "secondary" : "outline"} onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}>
            <Filter className="h-4 w-4 mr-1.5" />
            Filters
            {activeFilterCount > 0 && <Badge className="ml-1.5 h-5 min-w-5 px-1 flex items-center justify-center text-xs">{activeFilterCount}</Badge>}
          </Button>
          <Button variant="outline" onClick={() => void exportExcel()} disabled={filteredTasks.length === 0}>
            <Download className="h-4 w-4 mr-1.5" />
            Excel
          </Button>
          <Button onClick={handleCreateTask}>
            <Plus className="h-4 w-4 mr-1.5" />
            Nieuwe taak
          </Button>
        </div>
      </div>

      {/* Filter Bar */}
      {showFilters && (
        <div className="flex flex-wrap items-center gap-3 p-3 bg-card rounded-lg border border-border">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Zoek op omschrijving, categorie of medewerker..."
              className="h-9 pl-9 text-sm"
            />
          </div>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[155px] h-9 text-sm">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle statussen</SelectItem>
              <SelectItem value="pending">In afwachting</SelectItem>
              <SelectItem value="in_progress">In uitvoering</SelectItem>
              <SelectItem value="completed">Voltooid</SelectItem>
            </SelectContent>
          </Select>

          <Select value={employeeFilter} onValueChange={setEmployeeFilter}>
            <SelectTrigger className="w-[185px] h-9 text-sm">
              <SelectValue placeholder="Medewerker" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle medewerkers</SelectItem>
              <SelectItem value="__everyone__">Algemeen (Iedereen)</SelectItem>
              {employees
                .filter((e) => e.full_name || e.email)
                .sort((a, b) =>
                  (a.full_name || a.email || "").localeCompare(b.full_name || b.email || "")
                )
                .map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {e.full_name || e.email}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>

          <Select value={taskTypeFilter} onValueChange={setTaskTypeFilter}>
            <SelectTrigger className="w-[160px] h-9 text-sm">
              <SelectValue placeholder="Categorie" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle categorieën</SelectItem>
              {taskTypes.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="w-[150px] h-9 text-sm">
              <SelectValue placeholder="Prioriteit" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Alle prioriteiten</SelectItem>
              <SelectItem value="high">Hoog</SelectItem>
              <SelectItem value="medium">Gemiddeld</SelectItem>
              <SelectItem value="low">Laag</SelectItem>
            </SelectContent>
          </Select>

          {activeFilterCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="text-muted-foreground h-9"
            >
              Wissen
            </Button>
          )}
        </div>
      )}

      {filteredTasks.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-2.5">
          <Checkbox
            id="taken-alles"
            checked={allSelected}
            onCheckedChange={(on) => setSelected(on ? new Set(filteredTasks.map((t) => t.id)) : new Set())}
          />
          <label htmlFor="taken-alles" className="cursor-pointer text-sm">
            {selected.size > 0 ? `${selected.size} geselecteerd` : `Alles selecteren (${filteredTasks.length})`}
          </label>
          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              <Button size="sm" disabled={bulkBusy} onClick={() => void bulkUpdate({ status: "completed" }, (n) => (n === 1 ? "1 taak afgerond" : `${n} taken afgerond`))}>
                <CheckCircle2 className="h-4 w-4 mr-1.5" />
                Afronden
              </Button>
              <Select
                value=""
                onValueChange={(value) =>
                  void bulkUpdate({ assigned_to: value === "__everyone__" ? null : value }, (n) => (n === 1 ? "1 taak toegewezen" : `${n} taken toegewezen`))
                }
              >
                <SelectTrigger className="h-9 w-52" aria-label="Toewijzen aan" disabled={bulkBusy}>
                  <span className="flex items-center gap-1.5 whitespace-nowrap text-sm"><UserPlus className="h-4 w-4 shrink-0" /> Toewijzen aan…</span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__everyone__">Algemeen (iedereen)</SelectItem>
                  {employees
                    .filter((e) => e.full_name || e.email)
                    .sort((a, b) => (a.full_name || a.email || "").localeCompare(b.full_name || b.email || ""))
                    .map((e) => (
                      <SelectItem key={e.id} value={e.id}>{e.full_name || e.email}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Button size="sm" variant="outline" className="text-destructive" disabled={bulkBusy} onClick={() => setDeleteAllDialogOpen(true)}>
                <Trash2 className="h-4 w-4 mr-1.5" />
                Verwijderen
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Tasks Grid */}
      {filteredTasks.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <ListTodo className="h-12 w-12 text-muted-foreground/40 mb-3" />
            <h3 className="font-semibold text-base mb-1">Geen taken gevonden</h3>
            <p className="text-muted-foreground text-sm mb-4">
              {activeFilterCount > 0 || view !== "alle"
                ? "Geen taken in deze weergave. Kies een andere weergave of pas de filters aan."
                : "Maak een nieuwe taak aan om werkzaamheden in te plannen."}
            </p>
            {activeFilterCount > 0 || view !== "alle" ? (
              <Button onClick={() => { clearFilters(); setView("alle"); }} variant="outline" size="sm">
                Alle taken tonen
              </Button>
            ) : (
              <Button onClick={handleCreateTask} size="sm">
                <Plus className="h-4 w-4 mr-1.5" />
                Eerste taak aanmaken
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredTasks.map((task) => {
            const displayTitle = task.title?.trim() || task.task_types?.name || "Taak";
            const showCategoryPill = Boolean(task.task_types);
            const hasTime = Boolean(task.start_time || task.end_time);

            return (
              <Card
                key={task.id}
                className={cn(
                  "flex flex-col justify-between",
                  selected.has(task.id) && "border-primary",
                  task.status === "completed" && "bg-muted/40"
                )}
              >
                <CardHeader className="pb-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <Checkbox
                      className="mt-1"
                      checked={selected.has(task.id)}
                      onCheckedChange={(on) =>
                        setSelected((prev) => {
                          const next = new Set(prev);
                          if (on) next.add(task.id);
                          else next.delete(task.id);
                          return next;
                        })
                      }
                      aria-label={`Selecteer ${displayTitle}`}
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <CardTitle className="text-base font-semibold line-clamp-2 leading-snug">
                        {displayTitle}
                      </CardTitle>
                      {showCategoryPill && (
                        <div className="flex items-center gap-1.5">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: task.task_types!.color }}
                          />
                          <span className="text-xs text-muted-foreground truncate">
                            {task.task_types!.name}
                          </span>
                        </div>
                      )}
                    </div>

                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEditTask(task)}>
                          <Pencil className="h-4 w-4 mr-2" />
                          Bewerken
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleDeleteClick(task)}
                          className="text-destructive focus:text-destructive"
                        >
                          <Trash2 className="h-4 w-4 mr-2" />
                          Verwijderen
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3 pt-0">
                  <div className="flex flex-wrap gap-1.5">
                    <Badge variant="outline" className={cn("text-xs", getStatusStyle(task.status))}>
                      {getStatusIcon(task.status)}
                      <span className="ml-1">{getStatusLabel(task.status)}</span>
                    </Badge>
                    <Badge
                      variant="outline"
                      className={cn("text-xs", getPriorityStyle(task.priority))}
                    >
                      {task.priority === "high" && <AlertCircle className="h-3 w-3 mr-1" />}
                      {getPriorityLabel(task.priority)}
                    </Badge>
                    {hasTime && (
                      <Badge variant="outline" className="text-xs font-mono gap-1">
                        <Clock className="h-3 w-3 text-muted-foreground" />
                        {task.start_time?.slice(0, 5) || ""}
                        {task.end_time ? ` – ${task.end_time.slice(0, 5)}` : ""}
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t text-xs gap-2">
                    <span className="font-medium truncate inline-flex items-center gap-1.5 text-foreground">
                      <User className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="truncate">{getEmployeeName(task)}</span>
                    </span>
                    <span
                      className={cn(
                        "shrink-0 tabular-nums",
                        getDueDateStyle(task.due_date, task.status)
                      )}
                    >
                      {format(parseISO(task.due_date), "d MMM yyyy", { locale: nl })}
                    </span>
                  </div>

                  <Select
                    value={task.status}
                    onValueChange={(value) => handleStatusChange(task, value)}
                  >
                    <SelectTrigger className="h-8 text-xs bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">In afwachting</SelectItem>
                      <SelectItem value="in_progress">In uitvoering</SelectItem>
                      <SelectItem value="completed">Voltooid</SelectItem>
                    </SelectContent>
                  </Select>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Form Dialog */}
      <TaskFormDialog
        task={selectedTask}
        employees={employees}
        taskTypes={taskTypes}
        open={formDialogOpen}
        onOpenChange={setFormDialogOpen}
        onUpdate={fetchData}
        mode={formMode}
      />

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Taak verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteSeriesMode
                ? "Weet je zeker dat je de gehele reeks wilt verwijderen? Alle taken binnen deze herhaling worden gewist."
                : "Weet je zeker dat je deze taak wilt verwijderen? Deze actie kan niet ongedaan worden gemaakt."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {taskToDelete?.series_id && (
            <div className="flex items-center space-x-2.5 py-2">
              <Checkbox
                id="deleteSeriesCheckbox"
                checked={deleteSeriesMode}
                onCheckedChange={(checked) => setDeleteSeriesMode(checked === true)}
              />
              <label htmlFor="deleteSeriesCheckbox" className="text-sm cursor-pointer">
                Gehele herhalende reeks verwijderen
              </label>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {deleteSeriesMode ? "Reeks verwijderen" : "Verwijderen"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete All Confirmation Dialog */}
      <AlertDialog open={deleteAllDialogOpen} onOpenChange={setDeleteAllDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Geselecteerde taken verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              {selected.size === 1 ? "1 geselecteerde taak wordt" : `${selected.size} geselecteerde taken worden`} definitief verwijderd. Dit kan niet ongedaan worden gemaakt.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingAll}>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteAllConfirm}
              disabled={deletingAll}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingAll && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
