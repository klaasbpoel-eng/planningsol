import { useState, useRef } from "react";
import * as pdfjsLib from "pdfjs-dist";
import { PDFDocument } from "pdf-lib";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Loader2, FileUp, Download, CheckCircle, AlertCircle, UploadCloud, FileText, X } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageLayout } from "@/components/layout/PageLayout";
import { cn } from "@/lib/utils";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

function rgbToHsl(r: number, g: number, b: number) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s: number;
  const l = (max + min) / 2;

  if (max === min) {
    h = s = 0;
  } else {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return [h * 360, s * 100, l * 100];
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const VrijgavesPage = () => (
  <ProtectedRoute>
    {({ user, role, isAdmin }) => (
      <PageLayout
        userEmail={user.email}
        role={role}
        isAdmin={isAdmin}
        title="Vrijgaves"
        description="Filter automatisch vrijgave-pagina's met een oranje label uit een PDF-bestand."
        titleIcon={<FileUp className="h-7 w-7 text-primary" />}
      >
        <VrijgavesContent />
      </PageLayout>
    )}
  </ProtectedRoute>
);

function VrijgavesContent() {
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [processedPdfBytes, setProcessedPdfBytes] = useState<Uint8Array | null>(null);
  const [stats, setStats] = useState<{ totalPages: number; selectedPages: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectPdfFile = (candidate: File | null | undefined) => {
    if (!candidate) return;
    if (candidate.type !== "application/pdf" && !candidate.name.toLowerCase().endsWith(".pdf")) {
      toast.error("Kies een geldig PDF-bestand (.pdf)");
      return;
    }
    setFile(candidate);
    setProcessedPdfBytes(null);
    setStats(null);
    setError(null);
    setProgress(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    selectPdfFile(e.target.files?.[0]);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    selectPdfFile(e.dataTransfer.files?.[0]);
  };

  const clearFile = () => {
    setFile(null);
    setProcessedPdfBytes(null);
    setStats(null);
    setError(null);
    setProgress(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const processPdf = async () => {
    if (!file) return;

    setIsProcessing(true);
    setError(null);
    setProcessedPdfBytes(null);
    setProgress(null);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const pdf = await pdfjsLib.getDocument(arrayBuffer).promise;

      const totalPages = pdf.numPages;
      const pagesToKeep: number[] = [];

      setProgress({ current: 0, total: totalPages });

      for (let i = 1; i <= totalPages; i++) {
        setProgress({ current: i, total: totalPages });

        const page = await pdf.getPage(i);
        const viewport = page.getViewport({ scale: 0.5 });

        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d");
        canvas.height = viewport.height;
        canvas.width = viewport.width;

        if (!context) continue;

        await page.render({ canvasContext: context, viewport, canvas }).promise;

        const startX = Math.floor(viewport.width * 0.25);
        const startY = Math.floor(viewport.height * 0.35);
        const scanWidth = Math.floor(viewport.width * 0.5);
        const scanHeight = Math.floor(viewport.height * 0.3);

        const imageData = context.getImageData(startX, startY, scanWidth, scanHeight);
        const data = imageData.data;
        let orangePixelCount = 0;

        for (let j = 0; j < data.length; j += 4) {
          const [h, s, l] = rgbToHsl(data[j], data[j + 1], data[j + 2]);
          if (h >= 15 && h <= 55 && s > 40 && l > 20 && l < 90) {
            orangePixelCount++;
          }
        }

        if (orangePixelCount > 50) {
          pagesToKeep.push(i - 1);
        }
      }

      if (pagesToKeep.length === 0) {
        setError("Geen pagina's gevonden met een oranje vrijgavelabel in het midden.");
        setStats({ totalPages, selectedPages: 0 });
        setIsProcessing(false);
        return;
      }

      const newPdf = await PDFDocument.create();
      const srcDoc = await PDFDocument.load(arrayBuffer);
      const copiedPages = await newPdf.copyPages(srcDoc, pagesToKeep);
      copiedPages.forEach((p) => newPdf.addPage(p));

      const pdfBytes = await newPdf.save();
      setProcessedPdfBytes(pdfBytes);
      setStats({ totalPages, selectedPages: pagesToKeep.length });
      toast.success(`${pagesToKeep.length} pagina('s) gevonden met oranje label!`);
    } catch (err: any) {
      console.error("Error processing PDF:", err);
      setError(`Fout details: ${err.message || err}`);
      toast.error("Fout bij verwerken PDF");
    } finally {
      setIsProcessing(false);
      setProgress(null);
    }
  };

  const downloadPdf = () => {
    if (!processedPdfBytes) return;
    const blob = new Blob([processedPdfBytes as any], { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `vrijgave-export-${new Date().toISOString().slice(0, 10)}.pdf`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const progressPct = progress && progress.total > 0 ? Math.round((progress.current / progress.total) * 100) : 0;

  return (
    <div className="max-w-2xl">
      <Card className="border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5]">
        <CardHeader>
          <CardTitle>PDF Uploaden (Visuele Scan)</CardTitle>
          <CardDescription>
            Sleep een PDF-bestand hierheen of klik om een bestand te kiezen. Pagina's met een <strong>oranje label</strong> in het midden worden automatisch geselecteerd.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,application/pdf"
            onChange={handleFileChange}
            className="sr-only"
            aria-label="Kies PDF-bestand"
          />

          {!file ? (
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              className={cn(
                "flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-8 text-center cursor-pointer transition-colors",
                isDragging
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-primary/50 hover:bg-muted/40"
              )}
            >
              <div className="p-3 rounded-full bg-[#004B86]/10 dark:bg-[#62B5E5]/15">
                <UploadCloud className="h-6 w-6 text-[#004B86] dark:text-[#62B5E5]" />
              </div>
              <div>
                <p className="text-sm font-semibold text-foreground">Klik om een PDF te kiezen of sleep het bestand hierheen</p>
                <p className="text-xs text-muted-foreground mt-0.5">Alleen .pdf bestanden · verwerking gebeurt lokaal in je browser</p>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-4 py-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2 rounded-md bg-[#004B86]/10 dark:bg-[#62B5E5]/15 shrink-0">
                  <FileText className="h-5 w-5 text-[#004B86] dark:text-[#62B5E5]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{file.name}</p>
                  <p className="text-xs text-muted-foreground tabular-nums">{formatFileSize(file.size)}</p>
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={clearFile}
                disabled={isProcessing}
                aria-label="Bestand verwijderen"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}

          {file && (
            <div className="flex flex-wrap items-center gap-3">
              <Button onClick={processPdf} disabled={isProcessing} className="w-full sm:w-auto">
                {isProcessing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {progress ? `Scannen... pagina ${progress.current} van ${progress.total}` : "Verwerken..."}
                  </>
                ) : (
                  <>
                    <FileUp className="mr-2 h-4 w-4" />
                    Start Visuele Scan
                  </>
                )}
              </Button>
              {processedPdfBytes && (
                <Button onClick={downloadPdf} variant="secondary" className="w-full sm:w-auto">
                  <Download className="mr-2 h-4 w-4" />
                  Download Geselecteerde PDF ({stats?.selectedPages})
                </Button>
              )}
            </div>
          )}

          {isProcessing && progress && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs text-muted-foreground tabular-nums">
                <span>Pagina's controleren...</span>
                <span>{progressPct}%</span>
              </div>
              <div className="w-full bg-muted h-2 rounded-full overflow-hidden">
                <div
                  className="bg-[#004B86] dark:bg-[#62B5E5] h-full transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Geen selectie gemaakt</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {stats && !error && (
            <div className="rounded-lg border border-[#004B86]/20 bg-[#004B86]/5 dark:bg-[#62B5E5]/10 p-4 space-y-1.5">
              <div className="flex items-center gap-2 text-[#004B86] dark:text-[#62B5E5] font-semibold text-sm">
                <CheckCircle className="h-4 w-4" />
                Scan voltooid
              </div>
              <p className="text-sm text-muted-foreground tabular-nums">
                Geselecteerd: <strong className="text-foreground">{stats.selectedPages}</strong> van{" "}
                <strong className="text-foreground">{stats.totalPages}</strong> pagina's.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default VrijgavesPage;
