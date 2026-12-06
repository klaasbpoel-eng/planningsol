import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Download, ExternalLink, FileText, CheckCircle2, XCircle, Image as ImageIcon, Video, ListChecks, HelpCircle, RotateCcw } from "lucide-react";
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

export function ToolboxSectionRenderer({ section, index, interactive = false, onChecklistChange, onQuizAnswer }: Props) {
  const [quizAnswers, setQuizAnswers] = useState<number[]>([]);
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [checkedItems, setCheckedItems] = useState<boolean[]>([]);

  const renderContent = () => {
    switch (section.section_type) {
      case "text":
        return (
          <div className="sol-toolbox-prose max-w-none">
            {renderTextContent(section.content)}
          </div>
        );

      case "image":
        return (
          <div className="space-y-2">
            {section.content && (
              <img
                src={section.content}
                alt={section.title || "Afbeelding"}
                className="w-full max-h-[420px] object-contain bg-muted/20 rounded-lg border shadow-sm cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => window.open(section.content, "_blank")}
              />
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
        let questions: { question: string; options: string[]; correct: number }[] = [];
        try { questions = JSON.parse(section.content); } catch { return null; }

        if (questions.length === 0) return <p className="text-muted-foreground">Geen vragen ingesteld.</p>;

        return (
          <div className="space-y-4">
            {questions.map((q, qIdx) => {
              const validOptions = q.options.filter(o => o.trim());
              const hasLongOption = validOptions.some(o => o.trim().length > 38);

              return (
                <div key={qIdx} className="space-y-3 p-4 sm:p-5 bg-muted/25 rounded-xl border border-border/80">
                  <p className="font-semibold text-sm sm:text-base leading-snug text-foreground">
                    <span className="inline-block font-bold text-[#004B86] dark:text-[#62B5E5] mr-2">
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
                            "w-full min-w-0 flex items-start gap-3 text-left rounded-lg border px-3.5 py-2.5 text-sm leading-relaxed whitespace-normal break-words transition-all",
                            !quizSubmitted && !isSelected && "bg-card border-border hover:border-[#004B86]/50 hover:bg-[#004B86]/[0.03] text-foreground cursor-pointer",
                            !quizSubmitted && isSelected && "bg-[#004B86] border-[#004B86] text-white font-medium shadow-sm cursor-pointer",
                            quizSubmitted && isCorrect && "border-emerald-600 bg-emerald-50 text-emerald-950 font-medium dark:bg-emerald-950/50 dark:text-emerald-100 dark:border-emerald-500 cursor-default",
                            quizSubmitted && isWrong && "border-[#F26B43] bg-[#F26B43]/12 text-[#9e3312] font-medium dark:text-[#ffb49e] cursor-default",
                            quizSubmitted && !isCorrect && !isWrong && "bg-card/70 border-border/60 text-muted-foreground cursor-default"
                          )}
                        >
                          {quizSubmitted && isCorrect ? (
                            <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                          ) : quizSubmitted && isWrong ? (
                            <XCircle className="h-4 w-4 mt-0.5 shrink-0 text-[#F26B43]" />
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
                    <Badge className={passed ? "bg-emerald-600 hover:bg-emerald-600 text-white border-none px-2.5 py-1" : "bg-[#F26B43] hover:bg-[#F26B43] text-white border-none px-2.5 py-1"}>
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

  return (
    <div className="animate-fade-in-up" style={{ animationDelay: `${index * 40}ms` }}>
      {section.title && (
        <div className="flex items-center gap-2.5 mb-3.5 border-l-4 border-[#004B86] pl-3.5 py-0.5">
          <span className="inline-flex items-center justify-center h-6 min-w-6 px-1.5 rounded bg-[#004B86]/10 text-[#004B86] dark:text-[#62B5E5] text-xs font-bold tabular-nums">
            {String(index + 1).padStart(2, "0")}
          </span>
          {sectionIcons[section.section_type]}
          <h3 className="text-lg font-bold text-[#004B86] dark:text-[#62B5E5]">{section.title}</h3>
        </div>
      )}
      {renderContent()}
    </div>
  );
}
