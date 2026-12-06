import { useState, useMemo } from "react";
import {
  useAllToolboxCompletions,
  useToolboxSessions,
  useToolboxSessionParticipants,
} from "@/hooks/useToolbox";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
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
import { addMonths, format, isAfter, isBefore, subMonths } from "date-fns";
import { nl } from "date-fns/locale";
import {
  Search,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  BookOpen,
  Users,
  Calendar,
  MapPin,
  User,
  Trash2,
  Download,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export function ToolboxLogbook() {
  const [activeTab, setActiveTab] = useState("individual");

  const { completions, loading: loadingCompletions } = useAllToolboxCompletions();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "valid" | "expired" | "warning">("all");

  const { sessions, loading: loadingSessions, refetch: refetchSessions } = useToolboxSessions();
  const [sessionSearch, setSessionSearch] = useState("");
  const [sessionToDelete, setSessionToDelete] = useState<{ id: string; title: string } | null>(
    null
  );
  const [deletingSession, setDeletingSession] = useState(false);

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null);
  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedSessionId),
    [sessions, selectedSessionId]
  );
  const { participants: sessionParticipants, loading: loadingParticipants } =
    useToolboxSessionParticipants(selectedSessionId);

  const classifyCompletion = (completedAt: string, validityMonths: number) => {
    const completedDate = new Date(completedAt);
    const expirationDate = addMonths(completedDate, validityMonths);
    const warningDate = subMonths(expirationDate, 1);
    const now = new Date();
    if (isBefore(expirationDate, now)) return "expired" as const;
    if (isBefore(warningDate, now)) return "warning" as const;
    return "valid" as const;
  };

  const stats = useMemo(() => {
    let valid = 0;
    let warning = 0;
    let expired = 0;
    completions.forEach((c) => {
      const state = classifyCompletion(c.completed_at, c.toolbox.validity_months || 12);
      if (state === "valid") valid++;
      else if (state === "warning") warning++;
      else expired++;
    });
    return { valid, warning, expired, sessions: sessions.length };
  }, [completions, sessions]);

  const filteredCompletions = useMemo(() => {
    return completions.filter((c) => {
      const searchLower = searchQuery.toLowerCase();
      const userName = c.user_profile?.full_name?.toLowerCase() || "";
      const userEmail = c.user_profile?.email?.toLowerCase() || "";
      const toolboxTitle = c.toolbox.title.toLowerCase();

      const matchesSearch =
        userName.includes(searchLower) ||
        userEmail.includes(searchLower) ||
        toolboxTitle.includes(searchLower);

      if (!matchesSearch) return false;
      if (statusFilter === "all") return true;

      const state = classifyCompletion(c.completed_at, c.toolbox.validity_months || 12);
      return state === statusFilter;
    });
  }, [completions, searchQuery, statusFilter]);

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      const searchLower = sessionSearch.toLowerCase();
      const toolboxTitle = s.toolbox?.title.toLowerCase() || "";
      const instructorName = s.instructor?.full_name?.toLowerCase() || "";
      const location = s.location?.toLowerCase() || "";

      return (
        toolboxTitle.includes(searchLower) ||
        instructorName.includes(searchLower) ||
        location.includes(searchLower)
      );
    });
  }, [sessions, sessionSearch]);

  const getStatusBadge = (completedAt: string, validityMonths: number) => {
    const state = classifyCompletion(completedAt, validityMonths);
    if (state === "expired") {
      return (
        <Badge variant="destructive" className="gap-1">
          <XCircle className="h-3 w-3" /> Verlopen
        </Badge>
      );
    }
    if (state === "warning") {
      return (
        <Badge
          variant="outline"
          className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 gap-1"
        >
          <AlertTriangle className="h-3 w-3" /> Verloopt bijna
        </Badge>
      );
    }
    return (
      <Badge
        variant="outline"
        className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 gap-1"
      >
        <CheckCircle2 className="h-3 w-3" /> Geldig
      </Badge>
    );
  };

  const handleConfirmDeleteSession = async () => {
    if (!sessionToDelete) return;
    setDeletingSession(true);
    try {
      const { error } = await supabase
        .from("toolbox_sessions" as any)
        .delete()
        .eq("id", sessionToDelete.id);
      if (error) throw error;
      toast.success("Klassikale sessie verwijderd");
      refetchSessions();
    } catch (error: any) {
      toast.error("Fout bij verwijderen: " + error.message);
    } finally {
      setDeletingSession(false);
      setSessionToDelete(null);
    }
  };

  const exportCsv = () => {
    const headers = ["Medewerker", "E-mail", "Toolbox", "Voltooid op", "Geldig tot", "Score", "Status"];
    const rows = filteredCompletions.map((c) => {
      const completedDate = new Date(c.completed_at);
      const validityMonths = c.toolbox.validity_months || 12;
      const expirationDate = addMonths(completedDate, validityMonths);
      const state = classifyCompletion(c.completed_at, validityMonths);
      const statusLabel =
        state === "valid" ? "Geldig" : state === "warning" ? "Verloopt bijna" : "Verlopen";
      return [
        c.user_profile?.full_name || "Onbekend",
        c.user_profile?.email || "",
        c.toolbox.title,
        format(completedDate, "yyyy-MM-dd"),
        format(expirationDate, "yyyy-MM-dd"),
        c.score !== null ? `${c.score}%` : "",
        statusLabel,
      ];
    });
    const csv = [headers, ...rows]
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(";"))
      .join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sol-toolbox-logboek-${format(new Date(), "yyyy-MM-dd")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`${rows.length} registraties geëxporteerd naar CSV`);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3 border-b border-primary/15 relative">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Toolbox-logboek &amp; Compliance</h2>
          <p className="text-sm text-muted-foreground">
            Overzicht van voltooide veiligheidsinstructies, geldigheidstermijnen en klassikale sessies.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={exportCsv}
          disabled={filteredCompletions.length === 0}
          className="gap-2 shrink-0"
        >
          <Download className="h-4 w-4" />
          Exporteer CSV
        </Button>
        <div
          className="absolute bottom-0 left-0 h-0.5 w-20 rounded-full bg-gradient-to-r from-[#004B86] via-[#62B5E5] to-transparent dark:from-[#62B5E5]"
          aria-hidden="true"
        />
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-t-[3px] border-t-emerald-500">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Geldige certificaten
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.valid}</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </CardContent>
        </Card>

        <Card className="border-t-[3px] border-t-amber-500">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Verloopt binnen 1 mnd
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.warning}</p>
            </div>
            <AlertTriangle className="h-5 w-5 text-amber-500" />
          </CardContent>
        </Card>

        <Card className="border-t-[3px] border-t-[#F26B43]">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Verlopen
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.expired}</p>
            </div>
            <XCircle className="h-5 w-5 text-[#F26B43]" />
          </CardContent>
        </Card>

        <Card className="border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5]">
          <CardContent className="pt-4 pb-3.5 px-4 flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Klassikale sessies
              </p>
              <p className="text-2xl font-bold tabular-nums mt-0.5">{stats.sessions}</p>
            </div>
            <Users className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
          </CardContent>
        </Card>
      </div>

      {/* Main Logbook Card */}
      <Card className="border border-border/80">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg">Registraties</CardTitle>
          <CardDescription>
            Filter individuele afrondingen of bekijk de deelnemerslijst van groepssessies.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList className="mb-5">
              <TabsTrigger value="individual" className="gap-2">
                <User className="h-4 w-4" /> Individueel ({completions.length})
              </TabsTrigger>
              <TabsTrigger value="sessions" className="gap-2">
                <Users className="h-4 w-4" /> Klassikale Sessies ({sessions.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="individual" className="space-y-4">
              <div className="flex flex-col md:flex-row gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Zoek op medewerker, e-mail of toolbox..."
                    className="pl-9"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>

                <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
                  <SelectTrigger className="w-full md:w-52">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Alle statussen</SelectItem>
                    <SelectItem value="valid">Geldig</SelectItem>
                    <SelectItem value="warning">Verloopt bijna</SelectItem>
                    <SelectItem value="expired">Verlopen</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {loadingCompletions ? (
                <div className="flex justify-center p-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              ) : (
                <div className="rounded-lg border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Medewerker</TableHead>
                        <TableHead>Toolbox</TableHead>
                        <TableHead>Voltooid op</TableHead>
                        <TableHead>Geldig tot</TableHead>
                        <TableHead>Toetsscore</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredCompletions.length > 0 ? (
                        filteredCompletions.map((completion) => {
                          const completedDate = new Date(completion.completed_at);
                          const validityMonths = completion.toolbox.validity_months || 12;
                          const expirationDate = addMonths(completedDate, validityMonths);

                          return (
                            <TableRow
                              key={
                                completion.id ||
                                `${completion.toolbox_id}-${completion.user_id}-${completion.completed_at}`
                              }
                            >
                              <TableCell>
                                <div className="flex flex-col">
                                  <span className="font-semibold text-sm">
                                    {completion.user_profile?.full_name || "Onbekend"}
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    {completion.user_profile?.email || ""}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell className="font-medium">
                                {completion.toolbox.title}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-sm">
                                {format(completedDate, "d MMM yyyy", { locale: nl })}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-sm">
                                {format(expirationDate, "d MMM yyyy", { locale: nl })}
                              </TableCell>
                              <TableCell>
                                {completion.score !== null ? (
                                  <Badge
                                    variant={completion.score >= 80 ? "secondary" : "outline"}
                                    className="tabular-nums"
                                  >
                                    {completion.score}%
                                  </Badge>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell>
                                {getStatusBadge(completion.completed_at, validityMonths)}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      ) : (
                        <TableRow>
                          <TableCell colSpan={6} className="h-28 text-center">
                            <div className="flex flex-col items-center justify-center text-muted-foreground">
                              <BookOpen className="h-8 w-8 mb-2 opacity-25" />
                              <p>Geen toolbox-registraties gevonden</p>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              )}
            </TabsContent>

            <TabsContent value="sessions" className="space-y-4">
              <div className="relative w-full md:w-96">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Zoek op toolbox, instructeur of locatie..."
                  className="pl-9"
                  value={sessionSearch}
                  onChange={(e) => setSessionSearch(e.target.value)}
                />
              </div>

              {loadingSessions ? (
                <div className="flex justify-center p-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              ) : (
                <div className="rounded-lg border overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Datum</TableHead>
                        <TableHead>Toolbox</TableHead>
                        <TableHead>Locatie</TableHead>
                        <TableHead>Instructeur</TableHead>
                        <TableHead>Deelnemers</TableHead>
                        <TableHead className="w-[50px]"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredSessions.length > 0 ? (
                        filteredSessions.map((session) => (
                          <TableRow
                            key={session.id}
                            className="cursor-pointer hover:bg-muted/50"
                            onClick={() => setSelectedSessionId(session.id)}
                          >
                            <TableCell className="font-medium whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <Calendar className="h-4 w-4 text-muted-foreground" />
                                {format(new Date(session.session_date), "d MMM yyyy", {
                                  locale: nl,
                                })}
                                {session.session_time && (
                                  <span className="text-muted-foreground text-xs">
                                    ({session.session_time})
                                  </span>
                                )}
                              </div>
                            </TableCell>
                            <TableCell className="font-medium">
                              {session.toolbox?.title || "Onbekende Toolbox"}
                            </TableCell>
                            <TableCell>
                              {session.location ? (
                                <div className="flex items-center gap-1 text-sm">
                                  <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                                  {session.location}
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell>{session.instructor?.full_name || "—"}</TableCell>
                            <TableCell>
                              <Badge variant="secondary" className="gap-1 tabular-nums">
                                <Users className="h-3 w-3" />
                                {session._count?.participants || 0}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSessionToDelete({
                                    id: session.id,
                                    title: session.toolbox?.title || "Klassikale sessie",
                                  });
                                }}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        <TableRow>
                          <TableCell colSpan={6} className="h-28 text-center">
                            <div className="flex flex-col items-center justify-center text-muted-foreground">
                              <BookOpen className="h-8 w-8 mb-2 opacity-25" />
                              <p>Geen klassikale sessies gevonden</p>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      {/* Session Details Dialog */}
      <Dialog
        open={!!selectedSessionId}
        onOpenChange={(open) => !open && setSelectedSessionId(null)}
      >
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Details klassikale sessie</DialogTitle>
            <DialogDescription>
              {selectedSession?.toolbox?.title} op{" "}
              {selectedSession?.session_date &&
                format(new Date(selectedSession.session_date), "d MMM yyyy", { locale: nl })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 text-sm bg-muted/30 p-4 rounded-lg border">
              <div>
                <span className="text-muted-foreground block text-xs">Locatie</span>
                <span className="font-medium">{selectedSession?.location || "—"}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-xs">Instructeur</span>
                <span className="font-medium">
                  {selectedSession?.instructor?.full_name || "—"}
                </span>
              </div>
              {selectedSession?.notes && (
                <div className="col-span-2">
                  <span className="text-muted-foreground block text-xs">Opmerkingen</span>
                  <p className="mt-1">{selectedSession.notes}</p>
                </div>
              )}
            </div>

            <div>
              <h4 className="font-semibold mb-2.5 flex items-center justify-between text-sm">
                <span>Geregistreerde deelnemers</span>
                <Badge variant="secondary">{sessionParticipants.length}</Badge>
              </h4>
              {loadingParticipants ? (
                <div className="flex justify-center p-4">
                  <Loader2 className="h-4 w-4 animate-spin" />
                </div>
              ) : (
                <div className="max-h-[300px] overflow-y-auto border rounded-lg divide-y">
                  {sessionParticipants.map((p) => (
                    <div key={p.id} className="p-3 text-sm flex justify-between items-center">
                      <div>
                        <span className="font-medium block">
                          {p.profile?.full_name || "Onbekend"}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {p.profile?.email || ""}
                        </span>
                      </div>
                      {p.profile?.department && (
                        <Badge variant="outline" className="text-[10px]">
                          {p.profile.department}
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Session AlertDialog */}
      <AlertDialog
        open={!!sessionToDelete}
        onOpenChange={(open) => !open && setSessionToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Klassikale sessie verwijderen?</AlertDialogTitle>
            <AlertDialogDescription>
              Weet je zeker dat je de sessie{" "}
              <strong>&ldquo;{sessionToDelete?.title}&rdquo;</strong> wilt verwijderen? De
              gekoppelde sessie-deelnameregistraties worden hiermee verwijderd.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingSession}>Annuleren</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeleteSession}
              disabled={deletingSession}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingSession && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
