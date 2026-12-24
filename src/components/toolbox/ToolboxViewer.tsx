import { useState, useEffect, useCallback } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  HelpCircle,
  Image as ImageIcon,
  ListChecks,
  MapPin,
  Maximize2,
  Minimize2,
  Presentation,
  Printer,
  ShieldCheck,
  Users,
  Video,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { SectionType, ToolboxItem } from "@/hooks/useToolbox";
import { useToolboxSections } from "@/hooks/useToolbox";
import { ToolboxSectionRenderer } from "./ToolboxSectionRenderer";
import { getSolToolboxVisualMeta } from "./solToolboxTheme";
import siteLogo from "@/assets/site_logo.png";
import { format } from "date-fns";
import { nl } from "date-fns/locale";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  toolbox: ToolboxItem | null;
}

type ViewMode = "read" | "present";

const TYPE_ICON: Record<SectionType, typeof FileText> = {
  text: FileText,
  image: ImageIcon,
  video: Video,
  file: FileText,
  quiz: HelpCircle,
  checklist: ListChecks,
};

const TYPE_LABEL: Record<SectionType, string> = {
  text: "Uitleg",
  image: "Schema",
  video: "Video",
  file: "Bijlage",
  quiz: "Quiz",
  checklist: "Checklist",
};

export function ToolboxViewer({ open, onOpenChange, toolbox }: Props) {
  const { sections, loading } = useToolboxSections(toolbox?.id || null);
  const [session, setSession] = useState<any>(null);
  const [isCompleted, setIsCompleted] = useState(false);
  const [quizScores, setQuizScores] = useState<Record<string, number[]>>({});
  const [checklistProgress, setChecklistProgress] = useState<Record<string, boolean[]>>({});
  const [viewMode, setViewMode] = useState<ViewMode>("read");
  const [isMaximized, setIsMaximized] = useState(false);
  const [slideIndex, setSlideIndex] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
  }, []);

  // Reset slide & stop speech synthesis whenever viewer closes or switches toolbox
  useEffect(() => {
    setSlideIndex(0);
    setViewMode("read");
    if (!open && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, [open, toolbox?.id]);

  // Check completion status
  useEffect(() => {
    if (!toolbox?.id || !session?.user?.id) return;
    supabase
      .from("toolbox_completions" as any)
      .select("*")
      .eq("toolbox_id", toolbox.id)
      .eq("user_id", session.user.id)
      .maybeSingle()
      .then(({ data }) => {
        setIsCompleted(!!data);
      });
  }, [toolbox?.id, session?.user?.id, open]);

  // Total slides in presentation mode: Cover (0) + Sections (1..N) + Closing (N+1)
  const totalSlides = sections.length + 2;

  const goPrevSlide = useCallback(() => {
    setSlideIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const goNextSlide = useCallback(() => {
    setSlideIndex((prev) => Math.min(totalSlides - 1, prev + 1));
  }, [totalSlides]);

  // Keyboard arrow navigation in Presentation mode
  useEffect(() => {
    if (!open || viewMode !== "present") return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        goNextSlide();
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        goPrevSlide();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, viewMode, goNextSlide, goPrevSlide]);

  const handleMarkComplete = async () => {
    if (!toolbox?.id || !session?.user?.id) return;

    let totalScore: number | null = null;
    const quizSections = sections.filter((s) => s.section_type === "quiz");
    if (quizSections.length > 0) {
      let correct = 0;
      let total = 0;
      quizSections.forEach((qs) => {
        try {
          const questions = JSON.parse(qs.content);
          const answers = quizScores[qs.id];
          if (answers) {
            questions.forEach((q: any, i: number) => {
              total++;
              if (answers[i] === q.correct) correct++;
            });
          } else {
            total += questions.length;
          }
        } catch {
          // negeer ongeldige quiz-JSON
        }
      });
      totalScore = total > 0 ? Math.round((correct / total) * 100) : null;
    }

    try {
      const { error } = await supabase
        .from("toolbox_completions" as any)
        .upsert(
          {
            toolbox_id: toolbox.id,
            user_id: session.user.id,
            completed_at: new Date().toISOString(),
            score: totalScore,
          },
          { onConflict: "toolbox_id,user_id" },
        );

      if (error) throw error;
      setIsCompleted(true);
      toast.success("Toolbox als voltooid gemarkeerd.");
    } catch (error: any) {
      toast.error("Fout: " + error.message);
    }
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(`toolbox-section-${sectionId}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Progress calculation
  const checklistSections = sections.filter((s) => s.section_type === "checklist");
  let checklistTotal = 0;
  let checklistDone = 0;
  checklistSections.forEach((cs) => {
    try {
      const items = JSON.parse(cs.content);
      checklistTotal += items.length;
      const checked = checklistProgress[cs.id] || [];
      checklistDone += checked.filter(Boolean).length;
    } catch {
      // negeer ongeldige checklist-JSON
    }
  });

  const checklistPct = checklistTotal > 0 ? Math.round((checklistDone / checklistTotal) * 100) : 0;
  const slidePct = totalSlides > 1 ? Math.round((slideIndex / (totalSlides - 1)) * 100) : 0;

  if (!toolbox) return null;

  const visualMeta = getSolToolboxVisualMeta(
    toolbox.title,
    toolbox.category,
    toolbox.description,
    toolbox.is_mandatory,
  );
  const TopicIcon = visualMeta.Icon;

  const coverBlock = (tall = false) => (
    <div className="relative overflow-hidden rounded-xl">
      {(toolbox.cover_image_url || toolbox.thumbnail_url) ? (
        <div
          className={cn(
            "w-full overflow-hidden relative flex flex-col justify-end",
            tall ? "min-h-[22rem] sm:min-h-[26rem]" : "min-h-[14rem] md:min-h-[16.5rem]",
          )}
        >
          <img
            src={toolbox.cover_image_url || toolbox.thumbnail_url || ""}
            alt=""
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#001D38]/95 via-[#003663]/55 to-black/20" />
          <div className="relative z-10 p-6 sm:p-8 md:p-10 pt-16">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <Badge className="bg-sol-sky text-[#00284A] hover:bg-sol-sky font-semibold border-none">
                {toolbox.category}
              </Badge>
              {visualMeta.docCode && (
                <Badge variant="outline" className="bg-black/35 text-white border-white/25 font-mono">
                  {visualMeta.docCode}
                </Badge>
              )}
              {visualMeta.locationBadge && (
                <Badge variant="outline" className="bg-white/15 text-white border-white/25 gap-1">
                  <MapPin className="h-3 w-3 text-sol-sky" /> {visualMeta.locationBadge}
                </Badge>
              )}
            </div>
            <h1
              className={cn(
                "font-bold text-white leading-snug break-words max-w-3xl",
                tall ? "text-2xl sm:text-4xl" : "text-xl sm:text-2xl md:text-3xl",
              )}
            >
              {toolbox.title}
            </h1>
            {tall && toolbox.description && (
              <p className="mt-3 text-base sm:text-lg text-white/90 max-w-2xl leading-relaxed">
                {toolbox.description}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div
          className={cn(
            "relative overflow-hidden p-6 sm:p-8 md:p-10 bg-gradient-to-br from-sol-blue via-[#003E70] to-[#00284A] text-white",
            tall && "min-h-[22rem] flex items-center",
          )}
        >
          <div className="absolute -right-12 -top-12 h-52 w-52 rounded-full bg-sol-sky/15" />
          <div className="absolute right-20 -bottom-16 h-40 w-40 rounded-full bg-sol-coral/15" />
          <div className="relative z-10 flex items-start justify-between gap-6 w-full">
            <div className="space-y-3 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Badge className="bg-sol-sky text-[#00284A] hover:bg-sol-sky font-semibold border-none">
                  {toolbox.category}
                </Badge>
                {visualMeta.docCode && (
                  <Badge variant="outline" className="bg-white/10 text-white border-white/25 font-mono">
                    {visualMeta.docCode}
                  </Badge>
                )}
                {visualMeta.locationBadge && (
                  <Badge variant="outline" className="bg-white/10 text-white border-white/25 gap-1">
                    <MapPin className="h-3 w-3 text-sol-sky" /> {visualMeta.locationBadge}
                  </Badge>
                )}
              </div>
              <h1
                className={cn(
                  "font-bold text-white leading-snug break-words max-w-2xl",
                  tall ? "text-2xl sm:text-4xl" : "text-xl sm:text-2xl md:text-3xl",
                )}
              >
                {toolbox.title}
              </h1>
              {tall && toolbox.description && (
                <p className="text-base sm:text-lg text-white/90 max-w-2xl leading-relaxed">
                  {toolbox.description}
                </p>
              )}
            </div>
            <div className="hidden sm:flex p-4 rounded-2xl bg-white/10 border border-white/15 shrink-0">
              <TopicIcon className="h-12 w-12 text-sol-sky" />
            </div>
          </div>
        </div>
      )}
      <div className="h-1.5 w-full flex">
        <div className="w-3/5 bg-sol-blue" />
        <div className="w-1/4 bg-sol-sky" />
        <div className="w-[15%] bg-sol-coral" />
      </div>
    </div>
  );

  const metaStrip = (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 sm:px-7 py-3.5 bg-muted/35 border-b text-sm text-muted-foreground">
      {toolbox.is_mandatory && (
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#b83d18] dark:text-sol-coral">
          <AlertTriangle className="h-4 w-4 text-sol-coral" /> Verplichte training
        </span>
      )}
      {toolbox.estimated_duration_minutes && (
        <span className="inline-flex items-center gap-1.5">
          <Clock className="h-4 w-4 text-sol-blue dark:text-sol-sky" /> {toolbox.estimated_duration_minutes} minuten
        </span>
      )}
      {toolbox.validity_months && (
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-sol-blue dark:text-sol-sky" /> Geldigheid: {toolbox.validity_months} maanden
        </span>
      )}
      <span className="inline-flex items-center gap-1.5">
        <BookOpen className="h-4 w-4 text-sol-blue dark:text-sol-sky" /> {sections.length} onderdelen
      </span>
      {isCompleted && (
        <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-semibold ml-auto">
          <CheckCircle2 className="h-4 w-4" /> Voltooid
        </span>
      )}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "flex flex-col p-0 gap-0 overflow-hidden print-area print:h-auto print:overflow-visible print:translate-x-0 print:translate-y-0 print:max-w-none bg-white dark:bg-zinc-950 [&>button:last-child]:hidden transition-[width,height,max-width,border-radius] duration-200",
          isMaximized
            ? "w-screen h-screen max-w-none max-h-none rounded-none sm:rounded-none border-0"
            : "w-[96vw] max-w-[1380px] h-[92vh] rounded-xl",
        )}
      >
        {/* SOL Corporate Tri-Color Top Bar */}
        <div className="h-1.5 w-full flex shrink-0">
          <div className="w-3/5 bg-sol-blue" />
          <div className="w-1/4 bg-sol-sky" />
          <div className="w-[15%] bg-sol-coral" />
        </div>

        {/* Branding & Mode Header */}
        <div className="min-h-16 border-b flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-2 bg-white dark:bg-zinc-900 shrink-0 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <img src={siteLogo} alt="SOL Group Logo" className="h-8 w-auto shrink-0" />
            <div className="h-7 w-px bg-border shrink-0 hidden sm:block" />
            <div className="min-w-0">
              <h2 className="font-bold text-sol-blue dark:text-sol-sky text-sm sm:text-base leading-tight truncate">
                SOL Nederland — Toolbox &amp; Werkinstructie
              </h2>
              <p className="text-xs text-muted-foreground hidden sm:block">
                {format(new Date(), "d MMMM yyyy", { locale: nl })}
                {visualMeta.docCode ? ` · ${visualMeta.docCode}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Mode toggle */}
            <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode("read")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  viewMode === "read"
                    ? "bg-card text-sol-blue dark:text-sol-sky shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Leesmodus</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode("present");
                  setSlideIndex(0);
                }}
                disabled={sections.length === 0}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-40",
                  viewMode === "present"
                    ? "bg-sol-blue text-white shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Presentation className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Presentatie</span>
              </button>
            </div>

            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 h-8 hidden sm:inline-flex"
              onClick={() => setIsMaximized((m) => !m)}
              title={isMaximized ? "Verkleinen" : "Volledig scherm"}
            >
              {isMaximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden lg:inline">{isMaximized ? "Verkleinen" : "Volledig"}</span>
            </Button>

            <Button variant="outline" size="sm" className="gap-1.5 h-8 hidden sm:inline-flex" onClick={() => window.print()} title="Afdrukken">
              <Printer className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="hidden lg:inline">Afdrukken</span>
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8 sm:hidden" onClick={() => window.print()} title="Afdrukken">
              <Printer className="h-4 w-4 text-muted-foreground" />
            </Button>
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => onOpenChange(false)} title="Sluiten">
              <X className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Progress Bar */}
        {(viewMode === "present" || checklistTotal > 0) && (
          <div className="border-b shrink-0 bg-secondary/30 print:hidden">
            <Progress value={viewMode === "present" ? slidePct : checklistPct} className="h-1.5 rounded-none" />
          </div>
        )}

        {/* Body */}
        {viewMode === "read" ? (
          <div className="flex-1 min-h-0 flex bg-muted/15">
            {/* Desktop Inhoudsopgave Sidebar */}
            {sections.length > 1 && (
              <aside className="hidden xl:flex flex-col w-72 border-r bg-card shrink-0 overflow-y-auto p-4 print:hidden">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground px-2 mb-2.5">
                  Inhoud ({sections.length})
                </p>
                <nav className="space-y-1">
                  {sections.map((sec, idx) => {
                    const isSup = !!sec.title && /voor de supervisor/i.test(sec.title);
                    const Icon = isSup ? Users : TYPE_ICON[sec.section_type];
                    return (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => scrollToSection(sec.id)}
                        className="w-full flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs hover:bg-muted/70 transition-colors"
                      >
                        <span className="inline-flex items-center justify-center h-5 min-w-5 px-1 rounded bg-sol-blue/10 text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky font-bold tabular-nums shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-foreground line-clamp-2 leading-snug">
                            {sec.title || TYPE_LABEL[sec.section_type]}
                          </div>
                          <div className="inline-flex items-center gap-1 text-[11px] text-muted-foreground mt-0.5">
                            <Icon className="h-3 w-3" />
                            <span>{isSup ? "Nabespreking" : TYPE_LABEL[sec.section_type]}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </nav>
                <div className="mt-auto pt-4 border-t text-xs text-muted-foreground px-2 space-y-1">
                  <p className="font-semibold text-foreground">Tip voor overleg</p>
                  <p>Gebruik <strong>Presentatie</strong> bovenaan om deze toolbox als losse dia’s op het scherm of de beamer te tonen.</p>
                </div>
              </aside>
            )}

            <ScrollArea className="flex-1">
              <div className="max-w-[58rem] mx-3 sm:mx-6 lg:mx-auto bg-card min-h-full shadow-sm my-4 sm:my-6 border rounded-xl overflow-hidden">
                {coverBlock(false)}
                {metaStrip}

                <div className="p-5 sm:p-7 md:p-9 space-y-9">
                  {toolbox.description && (
                    <div className="text-base text-foreground/90 leading-relaxed border border-sol-sky/40 bg-sol-blue/[0.04] rounded-xl px-5 py-4">
                      {toolbox.description}
                    </div>
                  )}

                  {loading ? (
                    <div className="space-y-4">
                      {[1, 2, 3].map((i) => (
                        <div key={i} className="h-24 bg-muted/50 rounded-lg animate-pulse" />
                      ))}
                    </div>
                  ) : sections.length > 0 ? (
                    <div className="space-y-12">
                      {sections.map((section, idx) => (
                        <ToolboxSectionRenderer
                          key={section.id}
                          section={section}
                          index={idx}
                          interactive
                          onChecklistChange={(sectionId, checked) => {
                            setChecklistProgress((prev) => ({ ...prev, [sectionId]: checked }));
                          }}
                          onQuizAnswer={(sectionId, answers) => {
                            setQuizScores((prev) => ({ ...prev, [sectionId]: answers }));
                          }}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="text-center py-12 text-muted-foreground bg-muted/30 rounded-xl border border-dashed">
                      <BookOpen className="h-12 w-12 mx-auto mb-3 opacity-20" />
                      <p>Deze toolbox heeft nog geen inhoud.</p>
                    </div>
                  )}

                  {sections.length > 0 && !isCompleted && (
                    <div className="border-t pt-8 mt-8 print:hidden">
                      <div className="bg-primary/5 border border-primary/15 rounded-xl p-6 text-center">
                        <h3 className="text-lg font-semibold mb-1.5">Klaar met deze toolbox?</h3>
                        <p className="text-sm text-muted-foreground mb-5">Bevestig dat je alle onderdelen hebt doorgenomen.</p>
                        <Button size="lg" className="gap-2 px-8" onClick={handleMarkComplete}>
                          <CheckCircle2 className="h-5 w-5" />
                          Markeer als voltooid
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="text-center py-6 text-muted-foreground text-xs">
                <p className="font-semibold text-sol-blue dark:text-sol-sky mb-0.5">SOL Nederland B.V. — SOL Group</p>
                <p>&copy; {new Date().getFullYear()} SOL Group · Kwaliteit, Veiligheid &amp; Compliance</p>
              </div>
            </ScrollArea>
          </div>
        ) : (
          /* PRESENTATIEMODUS (DIA'S VOOR BEAMER / TV / WEEKAFTRAP) */
          <div className="flex-1 min-h-0 flex flex-col bg-slate-100/80 dark:bg-zinc-900/60">
            <ScrollArea className="flex-1">
              <div className="max-w-5xl mx-auto p-4 sm:p-6 lg:p-10 min-h-full flex flex-col justify-center">
                <div className="rounded-2xl border bg-card shadow-md overflow-hidden">
                  {slideIndex === 0 && (
                    <>
                      {coverBlock(true)}
                      {metaStrip}
                      <div className="px-6 sm:px-8 py-5 flex flex-wrap items-center justify-between gap-3 bg-card text-sm text-muted-foreground">
                        <span>Gebruik de pijltjestoetsen (← →) of de knoppen onderin om door de presentatie te bladeren.</span>
                        <Button onClick={goNextSlide} className="gap-1.5">
                          Start presentatie
                          <ChevronRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </>
                  )}

                  {slideIndex > 0 && slideIndex <= sections.length && (
                    <div className="p-6 sm:p-8 lg:p-10">
                      <ToolboxSectionRenderer
                        key={sections[slideIndex - 1].id}
                        section={sections[slideIndex - 1]}
                        index={slideIndex - 1}
                        interactive
                        presentationMode
                        onChecklistChange={(sectionId, checked) => {
                          setChecklistProgress((prev) => ({ ...prev, [sectionId]: checked }));
                        }}
                        onQuizAnswer={(sectionId, answers) => {
                          setQuizScores((prev) => ({ ...prev, [sectionId]: answers }));
                        }}
                      />
                    </div>
                  )}

                  {slideIndex === totalSlides - 1 && (
                    <div className="p-8 sm:p-12 text-center space-y-5">
                      <div className="h-14 w-14 rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                        <CheckCircle2 className="h-8 w-8" />
                      </div>
                      <div className="space-y-1.5">
                        <h3 className="text-2xl font-bold text-foreground">Einde van deze toolbox</h3>
                        <p className="text-sm sm:text-base text-muted-foreground max-w-xl mx-auto">
                          Heb je vragen vanuit het team besproken? Vergeet niet deze toolbox vast te leggen bij de <strong>Weekaftrap</strong> of in het <strong>Toolbox-logboek</strong>.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                        {!isCompleted ? (
                          <Button size="lg" className="gap-2 px-7" onClick={handleMarkComplete}>
                            <CheckCircle2 className="h-5 w-5" />
                            Markeer als voltooid
                          </Button>
                        ) : (
                          <Badge className="bg-emerald-600 text-white border-none px-4 py-2 text-sm gap-1.5">
                            <CheckCircle2 className="h-4 w-4" /> Voltooid
                          </Badge>
                        )}
                        <Button variant="outline" size="lg" onClick={() => setViewMode("read")}>
                          Terug naar leesmodus
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </ScrollArea>

            {/* Presenter Footer Control Bar */}
            <div className="border-t bg-card px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
              <Button variant="outline" size="sm" onClick={goPrevSlide} disabled={slideIndex === 0} className="gap-1.5">
                <ChevronLeft className="h-4 w-4" />
                Vorige
              </Button>

              <div className="flex items-center gap-2">
                <div className="hidden sm:flex items-center gap-1.5">
                  {Array.from({ length: totalSlides }).map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setSlideIndex(i)}
                      aria-label={`Ga naar dia ${i + 1}`}
                      className={cn(
                        "h-2 rounded-full transition-all",
                        i === slideIndex
                          ? "w-6 bg-sol-blue dark:bg-sol-sky"
                          : "w-2 bg-muted-foreground/30 hover:bg-muted-foreground/55",
                      )}
                    />
                  ))}
                </div>
                <span className="text-xs font-semibold tabular-nums text-muted-foreground ml-1">
                  Dia {slideIndex + 1} van {totalSlides}
                </span>
              </div>

              <Button
                size="sm"
                onClick={goNextSlide}
                disabled={slideIndex === totalSlides - 1}
                className="gap-1.5"
              >
                Volgende
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
