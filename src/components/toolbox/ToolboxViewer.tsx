import { useState, useEffect } from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CheckCircle2, Clock, BookOpen, X, Printer, AlertTriangle, MapPin, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import type { ToolboxItem } from "@/hooks/useToolbox";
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

export function ToolboxViewer({ open, onOpenChange, toolbox }: Props) {
  const { sections, loading } = useToolboxSections(toolbox?.id || null);
  const [session, setSession] = useState<any>(null);
  const [isCompleted, setIsCompleted] = useState(false);
  const [quizScores, setQuizScores] = useState<Record<string, number[]>>({});
  const [checklistProgress, setChecklistProgress] = useState<Record<string, boolean[]>>({});

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session));
  }, []);

  // Stop speech synthesis whenever viewer closes or switches toolbox
  useEffect(() => {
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

  const handleMarkComplete = async () => {
    if (!toolbox?.id || !session?.user?.id) return;

    // Calculate quiz score if any
    let totalScore: number | null = null;
    const quizSections = sections.filter(s => s.section_type === "quiz");
    if (quizSections.length > 0) {
      let correct = 0;
      let total = 0;
      quizSections.forEach(qs => {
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
        } catch { }
      });
      totalScore = total > 0 ? Math.round((correct / total) * 100) : null;
    }

    try {
      const { error } = await supabase
        .from("toolbox_completions" as any)
        .upsert({
          toolbox_id: toolbox.id,
          user_id: session.user.id,
          completed_at: new Date().toISOString(),
          score: totalScore,
        }, { onConflict: "toolbox_id,user_id" });

      if (error) throw error;
      setIsCompleted(true);
      toast.success("Toolbox als voltooid gemarkeerd.");
    } catch (error: any) {
      toast.error("Fout: " + error.message);
    }
  };

  // Calculate progress based on scroll + checklists
  const totalSections = sections.length;
  const checklistSections = sections.filter(s => s.section_type === "checklist");
  let checklistTotal = 0;
  let checklistDone = 0;
  checklistSections.forEach(cs => {
    try {
      const items = JSON.parse(cs.content);
      checklistTotal += items.length;
      const checked = checklistProgress[cs.id] || [];
      checklistDone += checked.filter(Boolean).length;
    } catch { }
  });

  const progress = checklistTotal > 0
    ? Math.round((checklistDone / checklistTotal) * 100)
    : 0;

  if (!toolbox) return null;

  const visualMeta = getSolToolboxVisualMeta(
    toolbox.title,
    toolbox.category,
    toolbox.description,
    toolbox.is_mandatory
  );
  const TopicIcon = visualMeta.Icon;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[96vw] max-w-5xl h-[92vh] flex flex-col p-0 gap-0 overflow-hidden print-area print:h-auto print:overflow-visible print:translate-x-0 print:translate-y-0 print:max-w-none bg-white dark:bg-zinc-950 [&>button:last-child]:hidden">

        {/* SOL Corporate Tri-Color Top Bar */}
        <div className="h-1.5 w-full flex shrink-0">
          <div className="w-3/5 bg-sol-blue" />
          <div className="w-1/4 bg-sol-sky" />
          <div className="w-[15%] bg-sol-coral" />
        </div>

        {/* Branding Header */}
        <div className="h-16 border-b flex items-center justify-between px-6 bg-white dark:bg-zinc-900 shrink-0">
          <div className="flex items-center gap-3">
            <img src={siteLogo} alt="SOL Group Logo" className="h-9 w-auto" />
            <div className="h-8 w-px bg-border mx-2" />
            <div>
              <h2 className="font-bold text-sol-blue dark:text-sol-sky text-base md:text-lg leading-tight">
                SOL Nederland — Toolbox & Werkinstructie
              </h2>
              <p className="text-xs text-muted-foreground">{format(new Date(), "d MMMM yyyy", { locale: nl })}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" className="gap-1.5 hidden sm:inline-flex" onClick={() => window.print()} title="Afdrukken">
              <Printer className="h-4 w-4 text-muted-foreground" />
              Afdrukken
            </Button>
            <Button variant="ghost" size="icon" className="sm:hidden" onClick={() => window.print()} title="Afdrukken">
              <Printer className="h-4 w-4 text-muted-foreground" />
            </Button>
            <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} title="Sluiten">
              <X className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Progress bar */}
        {checklistTotal > 0 && (
          <div className="px-0 py-0 border-b shrink-0 bg-secondary/30">
            <Progress value={progress} className="h-1.5 rounded-none" />
          </div>
        )}

        {/* Content */}
        <ScrollArea className="flex-1 bg-muted/15">
          <div className="max-w-[56rem] mx-3 sm:mx-6 md:mx-auto bg-card min-h-full shadow-sm my-4 sm:my-6 border rounded-xl overflow-hidden">

            {/* Cover / Title Section in SOL Corporate Identity (flexible height so long titles never clip) */}
            <div className="relative">
              {(toolbox.cover_image_url || toolbox.thumbnail_url) ? (
                <div className="min-h-[13.5rem] md:min-h-[16rem] w-full overflow-hidden relative flex flex-col justify-end">
                  <img
                    src={toolbox.cover_image_url || toolbox.thumbnail_url || ""}
                    alt=""
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#002240]/95 via-[#003B6D]/60 to-black/20" />
                  <div className="relative z-10 p-5 sm:p-7 md:p-8 pt-14">
                    <div className="flex flex-wrap items-center gap-2 mb-2.5">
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
                    <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-white shadow-sm leading-snug break-words max-w-3xl">
                      {toolbox.title}
                    </h1>
                  </div>
                </div>
              ) : (
                <div className="relative overflow-hidden p-5 sm:p-7 md:p-9 bg-gradient-to-br from-sol-blue via-[#003E70] to-[#00284A] text-white">
                  <div className="absolute -right-12 -top-12 h-52 w-52 rounded-full bg-sol-sky/15" />
                  <div className="absolute right-20 -bottom-16 h-40 w-40 rounded-full bg-sol-coral/15" />
                  <div className="relative z-10 flex items-start justify-between gap-6">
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
                      <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-white leading-snug break-words max-w-2xl">
                        {toolbox.title}
                      </h1>
                    </div>
                    <div className="hidden sm:flex p-4 rounded-2xl bg-white/10 border border-white/15 shrink-0">
                      <TopicIcon className="h-12 w-12 text-sol-sky" />
                    </div>
                  </div>
                </div>
              )}
              <div className="h-1 w-full flex">
                <div className="w-3/5 bg-sol-blue" />
                <div className="w-1/4 bg-sol-sky" />
                <div className="w-[15%] bg-sol-coral" />
              </div>
            </div>

            {/* Meta Info Bar */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 sm:px-7 md:px-9 py-3.5 bg-muted/30 border-b text-sm text-muted-foreground">
              {toolbox.is_mandatory && (
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#c84720] dark:text-sol-coral">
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
              {isCompleted && (
                <span className="inline-flex items-center gap-1.5 text-success font-semibold ml-auto">
                  <CheckCircle2 className="h-4 w-4" /> Voltooid
                </span>
              )}
            </div>

            <div className="p-5 sm:p-7 md:p-9 space-y-8">
              {toolbox.description && (
                <div className="text-base text-foreground/85 leading-relaxed border border-sol-sky/40 bg-sol-blue/[0.04] rounded-lg px-5 py-3.5">
                  {toolbox.description}
                </div>
              )}

              {loading ? (
                <div className="space-y-4">
                  {[1, 2, 3].map(i => (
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
                        setChecklistProgress(prev => ({ ...prev, [sectionId]: checked }));
                      }}
                      onQuizAnswer={(sectionId, answers) => {
                        setQuizScores(prev => ({ ...prev, [sectionId]: answers }));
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

              {/* Complete button section */}
              {sections.length > 0 && !isCompleted && (
                <div className="border-t pt-8 mt-8">
                  <div className="bg-primary/5 rounded-xl p-6 text-center">
                    <h3 className="text-lg font-semibold mb-2">Klaar met deze toolbox?</h3>
                    <p className="text-muted-foreground mb-6">Bevestig dat je alle onderdelen hebt doorgenomen.</p>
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
      </DialogContent>
    </Dialog>
  );
}
