import { useState, useEffect, useCallback } from "react";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import {
  PlusCircle,
  Database,
  CheckCircle2,
  PauseCircle,
  Pencil,
  Trash2,
  ArrowRight,
  RefreshCw,
  Clock,
  KeyRound,
  Layers,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { Navigate } from "react-router-dom";
import { PageLayout } from "@/components/layout/PageLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import type { AppRole } from "@/hooks/useUserPermissions";
import { SqlSyncTaskForm, SqlSyncTask, SyncStrategyType } from "@/components/admin/SqlSyncTaskForm";

export default function SqlSyncTasksPage() {
  return (
    <ProtectedRoute>
      {({ user, role, isAdmin }) =>
        isAdmin ? <SqlSyncTasksContent userEmail={user.email} role={role} /> : <Navigate to="/" replace />
      }
    </ProtectedRoute>
  );
}

const STRATEGY_BADGE: Record<SyncStrategyType, { label: string; className: string }> = {
  upsert: {
    label: "Upsert",
    className: "bg-[#004B86]/10 text-[#004B86] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5] border-[#004B86]/20",
  },
  hardSync: {
    label: "Hard Sync",
    className: "bg-[#F26B43]/12 text-[#d9532b] dark:text-[#F26B43] border-[#F26B43]/30",
  },
  incremental: {
    label: "Incrementeel",
    className: "bg-[#62B5E5]/20 text-[#004B86] dark:text-[#62B5E5] border-[#62B5E5]/40",
  },
  append: {
    label: "Toevoegen",
    className: "bg-muted text-muted-foreground border-border",
  },
};

function mapCloudRowToTask(row: any): SqlSyncTask {
  const q = row.query_data || {};
  const rawStrategy = q.syncStrategy as SyncStrategyType | undefined;
  const resolvedStrategy: SyncStrategyType =
    rawStrategy && ["upsert", "hardSync", "incremental", "append"].includes(rawStrategy)
      ? rawStrategy
      : q.hardSync
      ? "hardSync"
      : "upsert";

  // Desktop app stores autoSyncInterval & isPaused; legacy rows may store intervalMinutes & enabled
  const intervalMinutes = Number(q.autoSyncInterval ?? q.intervalMinutes ?? 0);
  const isActive = q.isPaused !== undefined ? !Boolean(q.isPaused) : q.enabled !== false;

  return {
    id: row.query_id,
    name: row.name || q.name || "Naamloos",
    source_query: q.query || "",
    destination_table: row.target_table || q.targetTable || "",
    primary_key_column: q.primaryKey || "",
    interval_minutes: Number.isFinite(intervalMinutes) ? intervalMinutes : 0,
    sync_strategy: resolvedStrategy,
    watermark_column: q.watermarkColumn || "",
    hard_sync: resolvedStrategy === "hardSync",
    is_active: isActive,
    updated_at: row.updated_at,
    last_sync_time: q.lastSyncTime || row.updated_at,
    raw_query_data: q,
  };
}

function SqlSyncTasksContent({ userEmail, role }: { userEmail?: string; role: AppRole }) {
  const [tasks, setTasks] = useState<SqlSyncTask[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<SqlSyncTask | undefined>(undefined);
  const [taskToDelete, setTaskToDelete] = useState<{ id: string; name: string } | null>(null);
  const { toast } = useToast();

  const fetchTasks = useCallback(async (checkCancelled?: () => boolean) => {
    try {
      setIsLoading(true);
      const { data, error } = await (supabase as any)
        .from("sql_sync_saved_queries")
        .select("*")
        .order("name", { ascending: true });

      if (error) throw error;
      if (checkCancelled?.()) return;
      setTasks((data || []).map(mapCloudRowToTask));
    } catch (error: any) {
      if (checkCancelled?.()) return;
      toast({
        title: "Fout bij ophalen",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      if (!checkCancelled?.()) {
        setIsLoading(false);
      }
    }
  }, [toast]);

  useEffect(() => {
    let cancelled = false;
    void fetchTasks(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [fetchTasks]);

  const handleOpenForm = (task?: SqlSyncTask) => {
    setEditingTask(task);
    setIsFormOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!taskToDelete) return;

    try {
      const { error } = await (supabase as any)
        .from("sql_sync_saved_queries")
        .delete()
        .eq("query_id", taskToDelete.id);
      if (error) throw error;

      toast({
        title: "Pipeline verwijderd",
        description: `Synchronisatiepipeline "${taskToDelete.name}" is verwijderd.`,
      });
      void fetchTasks();
    } catch (error: any) {
      toast({
        title: "Fout bij verwijderen",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setTaskToDelete(null);
    }
  };

  const handleToggleActive = async (task: SqlSyncTask) => {
    if (!task.id) return;
    const nextActive = !task.is_active;
    try {
      const updatedQueryData = {
        ...(task.raw_query_data || {}),
        id: task.id,
        name: task.name,
        query: task.source_query,
        targetTable: task.destination_table,
        autoSyncInterval: task.interval_minutes,
        intervalMinutes: task.interval_minutes,
        isPaused: !nextActive,
        enabled: nextActive,
      };
      const { error } = await (supabase as any)
        .from("sql_sync_saved_queries")
        .update({
          query_data: updatedQueryData,
          updated_at: new Date().toISOString(),
        })
        .eq("query_id", task.id);

      if (error) throw error;

      toast({
        title: "Status bijgewerkt",
        description: `Pipeline "${task.name}" is nu ${nextActive ? "actief" : "gepauzeerd"}.`,
      });
      void fetchTasks();
    } catch (error: any) {
      toast({
        title: "Fout bij bijwerken",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const scheduledActiveCount = tasks.filter((t) => t.is_active && t.interval_minutes > 0).length;
  const pausedCount = tasks.filter((t) => !t.is_active).length;

  return (
    <PageLayout
      userEmail={userEmail}
      role={role}
      isAdmin
      title="Synchronisatie"
      description="Beheer de synchronisatiepipelines tussen de interne MS SQL Server en Supabase (gekoppeld aan de SOL SQL Sync desktop-app)."
      titleIcon={<Database className="h-6 w-6 text-primary" />}
    >
      <div className="space-y-6">
        {/* KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card className="border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5]">
            <CardContent className="pt-5 pb-4 px-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Totaal Pipelines
                </p>
                <p className="text-2xl font-bold tabular-nums mt-1">{tasks.length}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#004B86]/10 dark:bg-[#62B5E5]/15">
                <Layers className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-t-[3px] border-t-[#62B5E5]">
            <CardContent className="pt-5 pb-4 px-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Automatisch Actief
                </p>
                <p className="text-2xl font-bold tabular-nums mt-1">{scheduledActiveCount}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#62B5E5]/15">
                <Clock className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-t-[3px] border-t-[#F26B43]">
            <CardContent className="pt-5 pb-4 px-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Gepauzeerd
                </p>
                <p className="text-2xl font-bold tabular-nums mt-1">{pausedCount}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F26B43]/12">
                <PauseCircle className="h-5 w-5 text-[#F26B43]" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Configured Pipelines Table */}
        <Card className="glass-card">
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <CardTitle>Geconfigureerde Sync Pipelines ({tasks.length})</CardTitle>
              <CardDescription>
                Wijzigingen hier worden opgeslagen in <code>sql_sync_saved_queries</code> en overgenomen door de SQL Sync desktop-app.
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => void fetchTasks()} disabled={isLoading}>
                <RefreshCw className={`mr-2 h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
                Vernieuwen
              </Button>
              <Button onClick={() => handleOpenForm()}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Nieuwe Pipeline
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="rounded-lg border overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Pipeline</TableHead>
                    <TableHead>Bestemming</TableHead>
                    <TableHead>Strategie &amp; Sleutel</TableHead>
                    <TableHead>Planning</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Laatst gewijzigd</TableHead>
                    <TableHead className="text-right">Acties</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {isLoading ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center h-24 text-muted-foreground">
                        Pipelines laden...
                      </TableCell>
                    </TableRow>
                  ) : tasks.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center h-28 text-muted-foreground">
                        Nog geen synchronisatiepipelines gevonden. Klik op &ldquo;Nieuwe Pipeline&rdquo; om te starten.
                      </TableCell>
                    </TableRow>
                  ) : (
                    tasks.map((task) => {
                      const strategyInfo =
                        STRATEGY_BADGE[task.sync_strategy] || STRATEGY_BADGE.upsert;
                      return (
                        <TableRow key={task.id}>
                          <TableCell>
                            <div className="font-semibold text-foreground">{task.name}</div>
                            {task.source_query && (
                              <div className="text-xs text-muted-foreground font-mono truncate max-w-[260px] mt-0.5">
                                {task.source_query.replace(/\s+/g, " ").trim()}
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="inline-flex items-center gap-1.5 text-xs font-mono bg-muted px-2 py-1 rounded border">
                              <span className="text-muted-foreground">MSSQL</span>
                              <ArrowRight className="h-3 w-3 text-muted-foreground" />
                              <span className="font-semibold text-primary">
                                {task.destination_table || "—"}
                              </span>
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline" className={strategyInfo.className}>
                                {strategyInfo.label}
                              </Badge>
                              {task.primary_key_column && (
                                <Badge variant="outline" className="font-mono text-[11px] gap-1">
                                  <KeyRound className="h-2.5 w-2.5" />
                                  {task.primary_key_column}
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline" className="font-normal">
                              {task.interval_minutes > 0
                                ? `Elke ${task.interval_minutes} min`
                                : "Handmatig"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={task.is_active ? "default" : "secondary"}
                              className="cursor-pointer select-none"
                              onClick={() => handleToggleActive(task)}
                              title="Klik om te pauzeren of te hervatten"
                            >
                              {task.is_active ? (
                                <span className="flex items-center gap-1">
                                  <CheckCircle2 className="h-3 w-3" /> Actief
                                </span>
                              ) : (
                                <span className="flex items-center gap-1">
                                  <PauseCircle className="h-3 w-3" /> Gepauzeerd
                                </span>
                              )}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                            {task.updated_at
                              ? format(new Date(task.updated_at), "d MMM yyyy HH:mm", {
                                  locale: nl,
                                })
                              : "Onbekend"}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Bewerk ${task.name}`}
                              onClick={() => handleOpenForm(task)}
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-destructive hover:text-destructive hover:bg-destructive/10"
                              aria-label={`Verwijder ${task.name}`}
                              onClick={() => setTaskToDelete({ id: task.id!, name: task.name })}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      <SqlSyncTaskForm
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        onSuccess={() => void fetchTasks()}
        task={editingTask}
      />

      <AlertDialog open={!!taskToDelete} onOpenChange={(open) => !open && setTaskToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Synchronisatiepipeline verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Weet je zeker dat je de pipeline <strong>&ldquo;{taskToDelete?.name}&rdquo;</strong> wilt
              verwijderen? De bestaande tabel in Supabase blijft behouden, maar de achtergrondtaak
              wordt verwijderd.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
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
