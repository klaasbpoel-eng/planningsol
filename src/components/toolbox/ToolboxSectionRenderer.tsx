import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Download, ExternalLink, FileText, CheckCircle2, XCircle, Image as ImageIcon, Video, ListChecks, HelpCircle, RotateCcw, ZoomIn, Volume2, Square, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import type { SectionType } from "@/hooks/useToolbox";

interface SectionData {
  id: string;
  section_type: SectionType;
  title: string | null;
  content: string;
  sort_order: number;
}

interface Props {
  section: SectionData;
  index: number;
  interactive?: boolean;
  presentationMode?: boolean;
  onChecklistChange?: (sectionId: string, checkedItems: boolean[]) => void;
  onQuizAnswer?: (sectionId: string, answers: number[]) => void;
}

// Simple markdown-like rendering
function renderTextContent(text: string) {
  // Check if content looks like HTML (starts with < and contains closing tag)
  const isHtml = /<[a-z][\s\S]*>/i.test(text);

  if (isHtml) {
    return (
      <div
        className="sol-toolbox-prose max-w-none"
        dangerouslySetInnerHTML={{ __html: text }}
      />
    );
  }

  // Fallback to existing Markdown renderer
  const lines = text.split("\n");
  return lines.map((line, i) => {
    // Headers
    if (line.startsWith("## ")) return <h2 key={i} className="text-xl font-bold text-primary mt-6 mb-3">{line.slice(3)}</h2>;
    if (line.startsWith("### ")) return <h3 key={i} className="text-lg font-semibold text-primary/90 mt-4 mb-2">{line.slice(4)}</h3>;
    // List items
    if (line.startsWith("- ") || line.startsWith("* ")) {
      return <li key={i} className="ml-4 list-disc text-foreground">{formatInline(line.slice(2))}</li>;
    }
    // Empty line
    if (line.trim() === "") return <div key={i} className="h-2" />;
    // Normal paragraph
    return <p key={i} className="text-foreground leading-relaxed">{formatInline(line)}</p>;
  });
}

function formatInline(text: string) {
  // Bold
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    // Italic
    const italicParts = part.split(/(\*[^*]+\*)/g);
    return italicParts.map((ip, j) => {
      if (ip.startsWith("*") && ip.endsWith("*") && !ip.startsWith("**")) {
        return <em key={`${i}-${j}`}>{ip.slice(1, -1)}</em>;
      }
      return ip;
    });
  });
}

function getVideoEmbedUrl(url: string): string | null {
  // YouTube
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]+)/);
  if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`;
  // Vimeo
  const vimeoMatch = url.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}`;
  return null;
}

function extractPlainTextForSpeech(section: SectionData): string {
  const heading = section.title ? `${section.title}. ` : "";
  if (section.section_type === "text") {
    const clean = section.content
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, ". ")
      .replace(/<\/(p|li|h[1-6]|div|tr|td|th)>/gi, ". ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, " en ")
      .replace(/&lt;/gi, " kleiner dan ")
      .replace(/&gt;/gi, " groter dan ")
      .replace(/&le;/gi, " maximaal ")
      .replace(/O₂/g, "zuurstof")
      .replace(/CO₂/g, "kooldioxide")
      .replace(/N₂O/g, "lachgas")
      .replace(/N₂/g, "stikstof")
      .replace(/H₂O/g, "water")
      .replace(/H₂/g, "waterstof")
      .replace(/C₂H₄/g, "ethyleen")
      .replace(/\s+/g, " ")
      .trim();
    return heading + clean;
  }
  if (section.section_type === "checklist") {
    try {
      const items: { text: string }[] = JSON.parse(section.content);
      return heading + items.map((item, i) => `Punt ${i + 1}: ${item.text}`).join(". ");
    } catch {
      return heading;
    }
  }
  return "";
}

export function ToolboxSectionRenderer({ section, index, interactive = false, presentationMode = false, onChecklistChange, onQuizAnswer }: Props) {
  const [quizAnswers, setQuizAnswers] = useState<number[]>([]);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [checkedItems, setCheckedItems] = useState<boolean[]>([]);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const canSpeak =
    interactive &&
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    (section.section_type === "text" || section.section_type === "checklist");

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const toggleSpeak = () => {
    if (!canSpeak) return;
    if (isSpeaking) {
      window.speechSynthesis.cancel();
      setIsSpeaking(false);
      return;
    }
    const text = extractPlainTextForSpeech(section);
    if (!text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "nl-NL";
    utterance.rate = 0.95;
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    setIsSpeaking(true);
    window.speechSynthesis.speak(utterance);
  };

  const renderContent = () => {
    switch (section.section_type) {
      case "text":
        return (
          <div className={cn("sol-toolbox-prose max-w-none", presentationMode && "text-[1.06rem] leading-relaxed")}>
            {renderTextContent(section.content)}
          </div>
        );

      case "image":
        return (
          <div className="space-y-2">
            {section.content && (
              <>
                <figure className="overflow-hidden rounded-xl border border-border bg-white shadow-sm">
                  <button
                    type="button"
                    onClick={() => setZoomOpen(true)}
                    className="group relative block w-full bg-white p-3 sm:p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-sol-blue"
                    aria-label={`Afbeelding vergroten: ${section.title || "Schema"}`}
                  >
                    <img
                      src={section.content}
                      alt={section.title || "Afbeelding"}
                      className={cn(
                        "w-full object-contain mx-auto transition-transform duration-300 group-hover:scale-[1.01]",
                        presentationMode ? "max-h-[60vh]" : "max-h-[520px]"
                      )}
                      loading="lazy"
                    />
                  </button>
                  <figcaption className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                      <ImageIcon className="h-3.5 w-3.5 text-[#004B86]" />
                      {section.title || "Praktijkschema / infographic"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoomOpen(true)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-white border border-slate-200 px-3 py-1 text-xs font-medium text-[#004B86] hover:bg-[#004B86] hover:text-white hover:border-[#004B86] transition-colors"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                      Groot bekijken
                    </button>
                  </figcaption>
                </figure>
                <Dialog open={zoomOpen} onOpenChange={setZoomOpen}>
                  <DialogContent className="w-[96vw] max-w-6xl max-h-[92vh] overflow-auto bg-white text-slate-900 p-4 sm:p-6">
                    <DialogTitle className="text-base font-bold text-[#004B86] mb-3 pr-8">
                      {section.title || "Afbeelding"}
                    </DialogTitle>
                    <img
                      src={section.content}
                      alt={section.title || "Afbeelding"}
                      className="w-full h-auto max-h-[78vh] object-contain mx-auto rounded-lg"
                    />
                  </DialogContent>
                </Dialog>
              </>
            )}
          </div>
        );

      case "video": {
        const embedUrl = getVideoEmbedUrl(section.content);
        if (embedUrl) {
          return (
            <div className="aspect-video rounded-lg overflow-hidden border shadow-sm">
              <iframe
                src={embedUrl}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          );
        }
        return (
          <Button variant="outline" asChild className="gap-2">
            <a href={section.content} target="_blank" rel="noopener noreferrer">
              <Video className="h-4 w-4" /> Video openen
            </a>
          </Button>
        );
      }

      case "file": {
        const isPdf = section.content?.toLowerCase().endsWith(".pdf");
        return (
          <Button variant="outline" asChild className="gap-2">
            <a href={section.content} target="_blank" rel="noopener noreferrer">
              {isPdf ? <Download className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}
              <FileText className="h-4 w-4" />
              {isPdf ? "PDF downloaden" : "Bestand openen"}
            </a>
          </Button>
        );
      }

      case "quiz": {
        let questions: { question: string; options: string[]; correct: number; explanation?: string }[] = [];
        try { questions = JSON.parse(section.content); } catch { return null; }

        if (questions.length === 0) return <p className="text-muted-foreground">Geen vragen ingesteld.</p>;

        return (
          <div className="space-y-4">
            {questions.map((q, qIdx) => {
              const validOptions = q.options.filter(o => o.trim());
              const hasLongOption = validOptions.some(o => o.trim().length > 38);
              const answeredCorrect = quizSubmitted && quizAnswers[qIdx] === q.correct;

              return (
                <div key={qIdx} className="space-y-3 p-4 sm:p-5 bg-muted/25 rounded-xl border border-border/80">
                  <p className="font-semibold text-sm sm:text-base leading-snug text-foreground">
                    <span className="inline-block font-bold text-sol-blue dark:text-sol-sky mr-2">
                      V{qIdx + 1}.
                    </span>
                    {q.question}
                  </p>
                  <div className={cn(
                    "grid gap-2.5",
                    hasLongOption ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
                  )}>
                    {validOptions.map((opt, oIdx) => {
                      const isSelected = quizAnswers[qIdx] === oIdx;
                      const isCorrect = quizSubmitted && oIdx === q.correct;
                      const isWrong = quizSubmitted && isSelected && oIdx !== q.correct;
                      const letter = String.fromCharCode(65 + oIdx);

                      return (
                        <button
                          key={oIdx}
                          type="button"
                          onClick={() => {
                            if (quizSubmitted) return;
                            const newAnswers = [...quizAnswers];
                            newAnswers[qIdx] = oIdx;
                            setQuizAnswers(newAnswers);
                          }}
                          disabled={quizSubmitted}
                          className={cn(
                            "w-full min-w-0 flex items-start gap-3 text-left rounded-lg border px-3.5 py-2.5 text-sm sm:text-[0.95rem] leading-relaxed whitespace-normal break-words transition-all",
                            !quizSubmitted && !isSelected && "bg-card border-border hover:border-sol-blue/50 hover:bg-sol-blue/[0.03] text-foreground cursor-pointer",
                            !quizSubmitted && isSelected && "bg-sol-blue border-sol-blue text-white font-medium shadow-sm cursor-pointer",
                            quizSubmitted && isCorrect && "border-emerald-600 bg-emerald-50 text-emerald-950 font-medium dark:bg-emerald-950/50 dark:text-emerald-100 dark:border-emerald-500 cursor-default",
                            quizSubmitted && isWrong && "border-sol-coral bg-sol-coral/12 text-[#9e3312] font-medium dark:text-[#ffb49e] cursor-default",
                            quizSubmitted && !isCorrect && !isWrong && "bg-card/70 border-border/60 text-muted-foreground cursor-default"
                          )}
                        >
                          {quizSubmitted && isCorrect ? (
                            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : quizSubmitted && isWrong ? (
                            <XCircle className="h-4 w-4 mt-0.5 shrink-0 text-sol-coral" />
                          ) : (
                            <span
                              className={cn(
                                "inline-flex items-center justify-center h-5 w-5 rounded text-xs font-bold shrink-0 mt-0.5",
                                !quizSubmitted && isSelected
                                  ? "bg-white/20 text-white"
                                  : "bg-muted text-muted-foreground"
                              )}
                            >
                              {letter}
                            </span>
                          )}
                          <span className="min-w-0 flex-1 whitespace-normal break-words">{opt}</span>
                        </button>
                      );
                    })}
                  </div>
                  {quizSubmitted && q.explanation && (
                    <div
                      className={cn(
                        "rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed",
                        answeredCorrect
                          ? "border-emerald-300 bg-emerald-50/70 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-100"
                          : "border-amber-300 bg-amber-50/80 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
                      )}
                    >
                      <span className="font-bold mr-1.5">
                        {answeredCorrect ? "Goed!" : "Uitleg:"}
                      </span>
                      {q.explanation}
                    </div>
                  )}
                </div>
              );
            })}
            {interactive && !quizSubmitted && (
              <Button
                onClick={() => {
                  setQuizSubmitted(true);
                  onQuizAnswer?.(section.id, quizAnswers);
                }}
                disabled={quizAnswers.length < questions.length || quizAnswers.some(a => a === undefined)}
                className="gap-1.5"
              >
                <CheckCircle2 className="h-4 w-4" /> Antwoorden controleren
              </Button>
            )}
            {quizSubmitted && (() => {
              const correctCount = questions.reduce((acc, q, i) => acc + (quizAnswers[i] === q.correct ? 1 : 0), 0);
              const pct = Math.round((correctCount / questions.length) * 100);
              const passed = pct >= 70;
              return (
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border bg-card shadow-sm">
                  <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                    <Badge className={passed ? "bg-emerald-600 hover:bg-emerald-600 text-white border-none px-2.5 py-1" : "bg-sol-coral hover:bg-sol-coral text-white border-none px-2.5 py-1"}>
                      Score: {correctCount} / {questions.length} ({pct}%)
                    </Badge>
                    <span className="text-sm font-medium text-foreground">
                      {passed ? "Geslaagd — je kunt de toolbox hieronder afronden." : "Nog niet alle kernvragen juist — bekijk de antwoorden of oefen opnieuw."}
                    </span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 shrink-0"
                    onClick={() => {
                      setQuizSubmitted(false);
                      setQuizAnswers([]);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Opnieuw oefenen
                  </Button>
                </div>
              );
            })()}
          </div>
        );
      }

      case "checklist": {
        let items: { text: string }[] = [];
        try { items = JSON.parse(section.content); } catch { return null; }

        if (items.length === 0) return <p className="text-muted-foreground">Geen items ingesteld.</p>;

        return (
          <div className="space-y-2">
            {items.map((item, idx) => (
              <label key={idx} className="flex items-start gap-3 p-3.5 rounded-lg border bg-card hover:bg-muted/30 transition-colors cursor-pointer">
                <Checkbox
                  checked={checkedItems[idx] || false}
                  onCheckedChange={(checked) => {
                    const newChecked = [...checkedItems];
                    newChecked[idx] = !!checked;
                    setCheckedItems(newChecked);
                    onChecklistChange?.(section.id, newChecked);
                  }}
                  disabled={!interactive}
                  className="mt-0.5 shrink-0"
                />
                <span className={cn("text-sm leading-relaxed min-w-0 flex-1 break-words", checkedItems[idx] && "line-through text-muted-foreground")}>
                  {item.text}
                </span>
              </label>
            ))}
            {interactive && items.length > 0 && (
              <p className="text-xs text-muted-foreground">
                {checkedItems.filter(Boolean).length} / {items.length} voltooid
              </p>
            )}
          </div>
        );
      }

      default:
        return null;
    }
  };

  const sectionIcons: Record<SectionType, React.ReactNode> = {
    text: null,
    image: <ImageIcon className="h-4 w-4 text-muted-foreground" />,
    video: <Video className="h-4 w-4 text-muted-foreground" />,
    file: <FileText className="h-4 w-4 text-muted-foreground" />,
    quiz: <HelpCircle className="h-4 w-4 text-muted-foreground" />,
    checklist: <ListChecks className="h-4 w-4 text-muted-foreground" />,
  };

  const isSupervisorSection = !!section.title && /voor de supervisor/i.test(section.title);

  return (
    <section id={`toolbox-section-${section.id}`} className="animate-fade-in-up scroll-mt-6" style={{ animationDelay: `${index * 30}ms` }}>
      {section.title && (
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-2.5 border-b border-border/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={cn(
                "inline-flex items-center justify-center h-6 min-w-7 px-2 rounded-full text-xs font-bold tabular-nums shrink-0",
                isSupervisorSection
                  ? "bg-slate-800 text-white dark:bg-sol-sky dark:text-sol-navy"
                  : "bg-sol-blue/10 text-sol-blue dark:bg-sol-sky/15 dark:text-sol-sky"
              )}
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            {isSupervisorSection ? (
              <Users className="h-4 w-4 text-slate-700 dark:text-sol-sky shrink-0" />
            ) : (
              sectionIcons[section.section_type]
            )}
            <h3
              className={cn(
                "font-bold text-sol-blue dark:text-sol-sky leading-snug tracking-tight",
                presentationMode ? "text-xl sm:text-2xl" : "text-lg"
              )}
            >
              {section.title}
            </h3>
          </div>
          {canSpeak && (
            <Button
              type="button"
              variant={isSpeaking ? "secondary" : "ghost"}
              size="sm"
              onClick={toggleSpeak}
              className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground shrink-0 print:hidden"
              title={isSpeaking ? "Stop voorlezen" : "Laat deze sectie voorlezen"}
            >
              {isSpeaking ? <Square className="h-3.5 w-3.5 fill-current" /> : <Volume2 className="h-3.5 w-3.5" />}
              {isSpeaking ? "Stop" : "Lees voor"}
            </Button>
          )}
        </div>
      )}
      {renderContent()}
    </section>
  );
}
