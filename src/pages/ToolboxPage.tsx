import { lazy, Suspense, useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Search, BookOpen, FileText, Plus, Pencil, Trash2, Copy, MoreVertical, Clock, AlertTriangle, CheckCircle2, Send, Archive, Eye, Users, ShieldCheck, MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { nl } from "date-fns/locale";
import { Skeleton } from "@/components/ui/skeleton";
import { PageLayout } from "@/components/layout/PageLayout";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import type { AppRole } from "@/hooks/useUserPermissions";
import { toast } from "sonner";
import type { ToolboxItem, ToolboxStatus } from "@/hooks/useToolbox";
import { useToolboxes, deleteToolbox, duplicateToolbox, saveToolbox } from "@/hooks/useToolbox";
const ToolboxEditorDialog = lazy(() =>
  import("@/components/toolbox/ToolboxEditorDialog").then((m) => ({ default: m.ToolboxEditorDialog }))
);
const ToolboxViewer = lazy(() =>
  import("@/components/toolbox/ToolboxViewer").then((m) => ({ default: m.ToolboxViewer }))
);
const ToolboxSessionDialog = lazy(() =>
  import("@/components/toolbox/ToolboxSessionDialog").then((m) => ({ default: m.ToolboxSessionDialog }))
);
import { getSolToolboxVisualMeta } from "@/components/toolbox/solToolboxTheme";

const STATUS_CONFIG: Record<ToolboxStatus, { label: string; variant: "default" | "secondary" | "outline"; icon: React.ReactNode }> = {
  draft: { label: "Concept", variant: "secondary", icon: <Pencil className="h-3 w-3" /> },
  published: { label: "Gepubliceerd", variant: "default", icon: <CheckCircle2 className="h-3 w-3" /> },
  archived: { label: "Gearchiveerd", variant: "outline", icon: <Archive className="h-3 w-3" /> },
};

const ToolboxPage = () => (
  <ProtectedRoute>
    {({ user, role, isAdmin }) => (
      <ToolboxPageContent userId={user.id} userEmail={user.email} role={role} isAdmin={isAdmin} />
    )}
  </ProtectedRoute>
);

function ToolboxPageContent({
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
  const navigate = useNavigate();
  const canManage = isAdmin || role === "supervisor";

  const { toolboxes, loading, refetch } = useToolboxes(canManage);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | ToolboxStatus>("all");

  // Completions for current user
  const [userCompletions, setUserCompletions] = useState<Set<string>>(new Set());

  // Dialogs
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMounted, setEditorMounted] = useState(false);
  const [editingToolbox, setEditingToolbox] = useState<Partial<ToolboxItem> | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [viewerMounted, setViewerMounted] = useState(false);
  const [viewingToolbox, setViewingToolbox] = useState<ToolboxItem | null>(null);

  // Deferred unmount — keeps TipTap editors alive until the close animation completes,
  // preventing the synchronous ProseMirror teardown from blocking the UI thread
  useEffect(() => {
    if (editorOpen) {
      setEditorMounted(true);
    } else {
      const t = setTimeout(() => setEditorMounted(false), 200);
      return () => clearTimeout(t);
    }
  }, [editorOpen]);

  useEffect(() => {
    if (viewerOpen) {
      setViewerMounted(true);
    } else {
      const t = setTimeout(() => setViewerMounted(false), 200);
      return () => clearTimeout(t);
    }
  }, [viewerOpen]);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [sessionDialogOpen, setSessionDialogOpen] = useState(false);

  // Fetch user completions
  useEffect(() => {
    if (!userId) return;
    supabase
      .from("toolbox_completions" as any)
      .select("toolbox_id")
      .eq("user_id", userId)
      .then(({ data }) => {
        if (data) setUserCompletions(new Set((data as any[]).map(d => d.toolbox_id)));
      });
  }, [userId, viewerOpen]);

  const categories = useMemo(() => {
    return ["all", ...new Set(toolboxes.map(t => t.category))].sort();
  }, [toolboxes]);

  const editorCategories = useMemo(() => categories.filter(c => c !== "all"), [categories]);

  const filteredToolboxes = useMemo(() => {
    return toolboxes.filter(t => {
      const matchesSearch = t.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (t.description?.toLowerCase().includes(searchQuery.toLowerCase()) ?? false);
      const matchesCategory = activeCategory === "all" || t.category === activeCategory;
      const matchesStatus = statusFilter === "all" || t.status === statusFilter;
      // Non-admins only see published (RLS handles this, but extra safety)
      if (!canManage && t.status !== "published") return false;
      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [toolboxes, searchQuery, activeCategory, statusFilter, canManage]);

  const handleDelete = async (id: string) => {
    try {
      await deleteToolbox(id);
      toast.success("Toolbox verwijderd");
      refetch();
    } catch (error: any) {
      toast.error("Fout bij verwijderen: " + error.message);
    } finally {
      setDeleteId(null);
    }
  };

  const handleDuplicate = async (id: string) => {
    try {
      await duplicateToolbox(id);
      toast.success("Toolbox gedupliceerd als concept");
      refetch();
    } catch (error: any) {
      toast.error("Fout bij dupliceren: " + error.message);
    }
  };

  const handleStatusChange = async (id: string, status: ToolboxStatus) => {
    try {
      await saveToolbox({ id, status }, true);
      toast.success(`Status gewijzigd naar ${STATUS_CONFIG[status].label}`);
      refetch();
    } catch (error: any) {
      toast.error("Fout: " + error.message);
    }
  };

  const openEditor = (toolbox?: ToolboxItem) => {
    setEditingToolbox(toolbox || null);
    setEditorOpen(true);
  };

  const openViewer = (toolbox: ToolboxItem) => {
    setViewingToolbox(toolbox);
    setViewerOpen(true);
  };

  const getCompletionStatus = (id: string): "completed" | "not_started" => {
    return userCompletions.has(id) ? "completed" : "not_started";
  };

  const publishedToolboxes = useMemo(
    () => toolboxes.filter((t) => t.status === "published"),
    [toolboxes]
  );
  const mandatoryCount = useMemo(
    () => publishedToolboxes.filter((t) => t.is_mandatory).length,
    [publishedToolboxes]
  );
  const completedPublishedCount = useMemo(
    () => publishedToolboxes.filter((t) => userCompletions.has(t.id)).length,
    [publishedToolboxes, userCompletions]
  );
  const completionPct = publishedToolboxes.length > 0
    ? Math.round((completedPublishedCount / publishedToolboxes.length) * 100)
    : 0;

  return (
    <PageLayout
      userEmail={userEmail}
      role={role}
      isAdmin={isAdmin}
      title="SOL Toolbox & Veiligheidsinstructies"
      description="Officiële werkinstructies, veiligheidsprotocollen en kennistoetsen voor SOL Nederland."
      titleIcon={<BookOpen className="h-7 w-7 text-primary" />}
    >
      {/* SOL Corporate Summary Strip */}
      {!loading && publishedToolboxes.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <Card className="border-t-[2.5px] border-t-[#1c4a81] dark:border-t-sol-sky">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.04em] text-[#1c4a81]/80 dark:text-sol-sky">Beschikbare Toolboxen</p>
                <p className="text-2xl font-bold font-display text-foreground tabular-nums mt-1">
                  {publishedToolboxes.length}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Verdeeld over {Math.max(1, categories.length - 1)} categorieën
                </p>
              </div>
              <div className="p-2.5 rounded-[5px] border border-[#1c4a81]/18 bg-[#1c4a81]/10 text-[#1c4a81] dark:bg-sol-sky/15 dark:text-sol-sky">
                <BookOpen className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-t-[2.5px] border-t-[#f2ca48]">
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.04em] text-[#1c4a81]/80 dark:text-sol-sky">Verplichte Modules</p>
                <p className="text-2xl font-bold font-display text-foreground tabular-nums mt-1">
                  {mandatoryCount}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Veiligheid, GMP & kritische processen
                </p>
              </div>
              <div className="p-2.5 rounded-[5px] border border-amber-500/25 bg-amber-500/12 text-amber-800 dark:text-amber-300">
                <ShieldCheck className="h-5 w-5" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-t-[2.5px] border-t-[#8bb8e8]">
            <CardContent className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.04em] text-[#1c4a81]/80 dark:text-sol-sky">Jouw Voortgang</p>
                  <p className="text-2xl font-bold font-display text-foreground tabular-nums mt-1">
                    {completedPublishedCount} <span className="text-sm font-normal text-muted-foreground">/ {publishedToolboxes.length}</span>
                  </p>
                </div>
                <span className="text-sm font-bold text-[#1c4a81] dark:text-sol-sky tabular-nums">
                  {completionPct}%
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full rounded-full bg-muted overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#1c4a81] to-[#8bb8e8] transition-all duration-500"
                  style={{ width: `${completionPct}%` }}
                />
              </div>
            </CardContent>
          </Card>
        </div>
      )}
      <div className="flex flex-col md:flex-row gap-4 mb-6 justify-between items-start md:items-center">
        <div className="relative w-full md:w-80">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Zoek toolbox..."
            className="pl-10 bg-card"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canManage && (
            <Button onClick={() => openEditor()} size="sm" className="shrink-0 gap-1.5">
              <Plus className="h-4 w-4" />
              Nieuwe Toolbox
            </Button>
          )}
          {canManage && (
            <Tabs value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
              <TabsList className="h-9">
                <TabsTrigger value="all" className="text-xs px-3">Alle</TabsTrigger>
                <TabsTrigger value="draft" className="text-xs px-3">Concept</TabsTrigger>
                <TabsTrigger value="published" className="text-xs px-3">Gepubliceerd</TabsTrigger>
                <TabsTrigger value="archived" className="text-xs px-3">Archief</TabsTrigger>
              </TabsList>
            </Tabs>
          )}

          <Tabs value={activeCategory} onValueChange={setActiveCategory}>
            <TabsList className="h-9 flex-wrap">
              <TabsTrigger value="all" className="text-xs px-3">Alle</TabsTrigger>
              {categories.filter(c => c !== "all").map(c => (
                <TabsTrigger key={c} value={c} className="text-xs px-3">{c}</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
        </div>
      </div>

      {/* Admin Actions */}
      {canManage && (
        <div className="mb-6 flex gap-2">
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => navigate("/?view=admin&tab=logbook")}
          >
            <BookOpen className="h-4 w-4" />
            Open Logboek
          </Button>
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => setSessionDialogOpen(true)}
          >
            <Users className="h-4 w-4" />
            Sessie Registreren
          </Button>
          <Button
            variant="outline"
            className="gap-2"
            onClick={() => navigate("/weekaftrap")}
          >
            <ShieldCheck className="h-4 w-4" />
            Weekaftrap (ISO/GMP)
          </Button>
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map(i => (
            <div key={i} className="space-y-4">
              <Skeleton className="h-48 w-full rounded-lg" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </div>
          ))}
        </div>
      ) : filteredToolboxes.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredToolboxes.map((toolbox) => {
            const status = getCompletionStatus(toolbox.id);
            const statusConfig = STATUS_CONFIG[toolbox.status];
            const visualMeta = getSolToolboxVisualMeta(
              toolbox.title,
              toolbox.category,
              toolbox.description,
              toolbox.is_mandatory
            );
            const TopicIcon = visualMeta.Icon;

            return (
              <Card key={toolbox.id} className="overflow-hidden flex flex-col h-full border border-border/80 bg-card hover:border-primary/40 hover:shadow-lg transition-all duration-300 group cursor-pointer" onClick={() => openViewer(toolbox)}>
                <div className="relative aspect-video w-full overflow-hidden bg-sol-blue">
                  {(toolbox.cover_image_url || toolbox.thumbnail_url) ? (
                    <>
                      <img
                        src={toolbox.cover_image_url || toolbox.thumbnail_url || ""}
                        alt={toolbox.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0d2240]/80 via-transparent to-black/30" />
                    </>
                  ) : (
                    <div className="h-full w-full relative overflow-hidden bg-gradient-to-br from-[#1c4a81] via-[#123866] to-[#0a2342] flex items-center justify-center p-5">
                      <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-[#8bb8e8]/15 blur-sm" />
                      <div className="absolute right-12 -bottom-12 h-32 w-32 rounded-full bg-[#f2ca48]/15" />
                      <div className="p-3 rounded-md bg-white/10 border border-white/15 text-white">
                        <TopicIcon className="h-8 w-8 text-[#f2ca48]" />
                      </div>
                    </div>
                  )}

                  {/* Official SOL Group 3-Color Corporate Accent Bar */}
                  <div className="absolute bottom-0 left-0 right-0 h-[3px] sol-accent-bar z-20" />

                  {/* Top row: Category left, Verplicht right (never collides on narrow cards) */}
                  <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-1.5 z-20">
                    <Badge className="shadow-sm backdrop-blur-md bg-[#0d2240]/82 hover:bg-[#0d2240] border border-white/15 text-white text-[11px] px-2 py-0.5 truncate max-w-[65%]">
                      {toolbox.category}
                    </Badge>
                    {toolbox.is_mandatory && (
                      <Badge className="bg-[#95124B] hover:bg-[#7d0f3f] text-white shadow-sm border-none text-[11px] px-2 py-0.5 shrink-0">
                        <AlertTriangle className="h-3 w-3 mr-1" /> Verplicht
                      </Badge>
                    )}
                  </div>

                  {/* Bottom row: Doc code + Location left, Voltooid / Draft status right */}
                  <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-end justify-between gap-1.5 z-20">
                    <div className="flex flex-wrap items-center gap-1 min-w-0">
                      {visualMeta.docCode && (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-[3px] text-[11px] font-mono font-semibold bg-[#0d2240]/85 text-white backdrop-blur-md border border-white/15 shadow-sm">
                          {visualMeta.docCode}
                        </span>
                      )}
                      {visualMeta.locationBadge && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#0d2240]/85 text-white backdrop-blur-md border border-white/15 shadow-sm">
                          <MapPin className="h-3 w-3 text-[#f2ca48]" />
                          {visualMeta.locationBadge}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {status === "completed" && (
                        <Badge className="bg-success text-success-foreground gap-1 border-none shadow-sm text-[11px] px-2 py-0.5">
                          <CheckCircle2 className="h-3 w-3" /> Voltooid
                        </Badge>
                      )}
                      {canManage && toolbox.status !== "published" && (
                        <Badge variant={statusConfig.variant} className="gap-1 shadow-sm text-[11px] px-2 py-0.5">
                          {statusConfig.icon} {statusConfig.label}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>

                <CardHeader className="pb-2 pt-4 px-5">
                  <CardTitle className="text-lg font-bold line-clamp-2 leading-snug group-hover:text-primary transition-colors">
                    {toolbox.title}
                  </CardTitle>
                  <CardDescription className="flex items-center gap-3 text-xs mt-1">
                    <span className="flex items-center gap-1">
                      <FileText className="h-3 w-3" />
                      {format(new Date(toolbox.created_at), "d MMM yyyy", { locale: nl })}
                    </span>
                    {toolbox.estimated_duration_minutes && (
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {toolbox.estimated_duration_minutes} min
                      </span>
                    )}
                    {toolbox.validity_months && (
                      <span className="flex items-center gap-1">
                        <ShieldCheck className="h-3 w-3" />
                        {toolbox.validity_months} mnd geldig
                      </span>
                    )}
                  </CardDescription>
                </CardHeader>

                <CardContent className="flex-grow">
                  <p className="text-sm text-muted-foreground line-clamp-3">
                    {toolbox.description || "Geen beschrijving beschikbaar."}
                  </p>
                </CardContent>

                <CardFooter className="pt-0 flex gap-2">
                  <Button
                    className="flex-1 gap-2"
                    variant={status === "completed" ? "secondary" : "default"}
                    onClick={(e) => { e.stopPropagation(); openViewer(toolbox); }}
                  >
                    <Eye className="h-4 w-4" />
                    {status === "completed" ? "Nogmaals bekijken" : "Openen"}
                  </Button>

                  {canManage && (
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0">
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); openEditor(toolbox); }}>
                          <Pencil className="h-4 w-4 mr-2" /> Bewerken
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleDuplicate(toolbox.id); }}>
                          <Copy className="h-4 w-4 mr-2" /> Dupliceren
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {toolbox.status !== "published" && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleStatusChange(toolbox.id, "published"); }}>
                            <Send className="h-4 w-4 mr-2" /> Publiceren
                          </DropdownMenuItem>
                        )}
                        {toolbox.status !== "archived" && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleStatusChange(toolbox.id, "archived"); }}>
                            <Archive className="h-4 w-4 mr-2" /> Archiveren
                          </DropdownMenuItem>
                        )}
                        {toolbox.status !== "draft" && (
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleStatusChange(toolbox.id, "draft"); }}>
                            <Pencil className="h-4 w-4 mr-2" /> Terug naar concept
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onClick={(e) => { e.stopPropagation(); setDeleteId(toolbox.id); }}
                        >
                          <Trash2 className="h-4 w-4 mr-2" /> Verwijderen
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}
                </CardFooter>
              </Card>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-16">
          <div className="bg-muted/30 p-6 rounded-full inline-block mb-4">
            <BookOpen className="h-10 w-10 text-muted-foreground" />
          </div>
          <h3 className="text-xl font-semibold mb-2">Geen toolboxes gevonden</h3>
          <p className="text-muted-foreground">Probeer een andere zoekopdracht of categorie.</p>
        </div>
      )}

      {/* Editor Dialog — lazy-loaded so TipTap/ProseMirror stays out of the main Toolbox bundle */}
      {editorMounted && (
        <Suspense fallback={null}>
          <ToolboxEditorDialog
            open={editorOpen}
            onOpenChange={setEditorOpen}
            toolbox={editingToolbox}
            onSaved={refetch}
            categories={editorCategories}
          />
        </Suspense>
      )}

      {/* Viewer Dialog — deferred unmount */}
      {viewerMounted && (
        <Suspense fallback={null}>
          <ToolboxViewer
            open={viewerOpen}
            onOpenChange={setViewerOpen}
            toolbox={viewingToolbox}
          />
        </Suspense>
      )}

      {/* Session Dialog */}
      {sessionDialogOpen && (
        <Suspense fallback={null}>
          <ToolboxSessionDialog
            open={sessionDialogOpen}
            onOpenChange={setSessionDialogOpen}
            onSaved={refetch}
          />
        </Suspense>
      )}

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Toolbox verwijderen</AlertDialogTitle>
            <AlertDialogDescription>
              Weet je zeker dat je deze toolbox wilt verwijderen? Alle secties en voortgang worden ook verwijderd. Deze actie kan niet ongedaan worden gemaakt.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuleren</AlertDialogCancel>
            <AlertDialogAction onClick={() => deleteId && handleDelete(deleteId)}>
              Verwijderen
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageLayout>
  );
};

export default ToolboxPage;
