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
} from "lucide-react";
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
  const [showFilters, setShowFilters] = useState(true);

  useEffect(() => {
    void fetchData();
  }, []);

  const fetchData = async () => {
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
      console.error("Error fetching tasks:", error);
      toast.error("Fout bij het laden van taken");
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
      console.error("Error deleting task:", error);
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
      const idsToDelete = filteredTasks.map((t) => t.id);
      const { error } = await supabase.from("tasks").delete().in("id", idsToDelete);
      if (error) throw error;

      toast.success(`${idsToDelete.length} taken verwijderd`);
      void fetchData();
    } catch (error) {
      console.error("Error deleting all tasks:", error);
      toast.error("Fout bij verwijderen van taken");
    } finally {
      setDeletingAll(false);
      setDeleteAllDialogOpen(false);
    }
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
      console.error("Error updating status:", error);
      toast.error("Fout bij bijwerken van status");
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />;
      case "in_progress":
        return <Clock className="h-3.5 w-3.5 text-amber-600" />;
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
        return "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20";
      case "in_progress":
        return "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20";
      default:
        return "bg-muted text-muted-foreground border-border";
    }
  };

  const getPriorityStyle = (priority: string) => {
    switch (priority) {
      case "high":
        return "bg-destructive/10 text-destructive border-destructive/20";
      case "medium":
        return "bg-[#62B5E5]/15 text-[#004B86] dark:text-[#62B5E5] border-[#62B5E5]/30";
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
    if (isToday(date)) return "text-[#F26B43] font-semibold";
    return "text-muted-foreground";
  };

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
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
  }, [tasks, statusFilter, employeeFilter, taskTypeFilter, priorityFilter, searchQuery]);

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

  const stats = useMemo(() => {
    const overdue = tasks.filter(
      (t) => t.status !== "completed" && isPast(parseISO(t.due_date)) && !isToday(parseISO(t.due_date))
    ).length;
    return {
      total: tasks.length,
      pending: tasks.filter((t) => t.status === "pending").length,
      inProgress: tasks.filter((t) => t.status === "in_progress").length,
      overdue,
    };
  }, [tasks]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-primary/15 relative">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Takenbeheer</h2>
          <p className="text-sm text-muted-foreground">
            Beheer eenmalige en herhalende taken voor medewerkers en afdelingen.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant={showFilters ? "secondary" : "outline"}
            size="sm"
            onClick={() => setShowFilters(!showFilters)}
          >
            <Filter className="h-4 w-4 mr-1.5" />
            Filters
            {activeFilterCount > 0 && (
              <Badge className="ml-1.5 h-5 min-w-5 px-1 flex items-center justify-center text-[10px]">
                {activeFilterCount}
              </Badge>
            )}
          </Button>
          {filteredTasks.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              className="text-destructive border-destructive/30 hover:bg-destructive/10"
              onClick={() => setDeleteAllDialogOpen(true)}
            >
              <Trash2 className="h-4 w-4 mr-1.5" />
              Selectie verwijderen ({filteredTasks.length})
            </Button>
          )}
          <Button onClick={handleCreateTask} size="sm">
            <Plus className="h-4 w-4 mr-1.5" />
            Nieuwe Taak
          </Button>
        </div>
        <div
          className="absolute bottom-0 left-0 h-0.5 w-20 rounded-full bg-gradient-to-r from-[#004B86] via-[#62B5E5] to-transparent dark:from-[#62B5E5]"
          aria-hidden="true"
        />
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5]">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Totaal
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.total}</p>
            </div>
            <ListTodo className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
          </CardContent>
        </Card>
        <Card className="border-t-[3px] border-t-[#62B5E5]">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                In afwachting
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.pending}</p>
            </div>
            <Clock className="h-5 w-5 text-[#62B5E5]" />
          </CardContent>
        </Card>
        <Card className="border-t-[3px] border-t-amber-500">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                In uitvoering
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.inProgress}</p>
            </div>
            <Clock className="h-5 w-5 text-amber-500" />
          </CardContent>
        </Card>
        <Card className="border-t-[3px] border-t-[#F26B43]">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Verlopen deadline
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.overdue}</p>
            </div>
            <AlertCircle className="h-5 w-5 text-[#F26B43]" />
          </CardContent>
        </Card>
      </div>

      {/* Filter Bar */}
      {showFilters && (
        <div className="flex flex-wrap items-center gap-3 p-4 bg-card rounded-xl border border-border/80">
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

      {/* Tasks Grid */}
      {filteredTasks.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-12">
            <ListTodo className="h-12 w-12 text-muted-foreground/40 mb-3" />
            <h3 className="font-semibold text-base mb-1">Geen taken gevonden</h3>
            <p className="text-muted-foreground text-sm mb-4">
              {activeFilterCount > 0
                ? "Pas de ingestelde filters aan om andere taken te tonen."
                : "Maak een nieuwe taak aan om werkzaamheden in te plannen."}
            </p>
            {activeFilterCount > 0 ? (
              <Button onClick={clearFilters} variant="outline" size="sm">
                Filters wissen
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
                  "transition-all hover:shadow-md flex flex-col justify-between border-border/80",
                  task.status === "completed" && "opacity-75 bg-muted/20"
                )}
              >
                <CardHeader className="pb-2.5">
                  <div className="flex items-start justify-between gap-2">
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
              Weet je zeker dat je {filteredTasks.length}{" "}
              {activeFilterCount > 0 ? "gefilterde " : ""}taken permanent wilt verwijderen?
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
              Alles verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
