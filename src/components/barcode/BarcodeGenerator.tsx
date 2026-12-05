import { useState, useEffect, useRef } from "react";
import JsBarcode from "jsbarcode";
import { Copy, RefreshCw, Download, ScanBarcode, Printer, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageLayout } from "@/components/layout/PageLayout";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import html2canvas from "html2canvas";

const PREFIXES = ["SOL", "GAS", "CYL", "DRY"];

export function BarcodeGenerator() {
  return (
    <ProtectedRoute>
      {({ user, role, isAdmin }) => (
        <PageLayout
          userEmail={user.email}
          role={role}
          isAdmin={isAdmin}
          title="Barcodegenerator"
          description="Genereer, scan, print of download Code-128 barcodes voor cilinders en pakbonnen."
          titleIcon={<ScanBarcode className="h-7 w-7 text-primary" />}
        >
          <BarcodeGeneratorContent />
        </PageLayout>
      )}
    </ProtectedRoute>
  );
}

function BarcodeGeneratorContent() {
  const [input, setInput] = useState("");
  const [recentCodes, setRecentCodes] = useState<string[]>([]);
  const svgRef = useRef<SVGSVGElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.getElementById("barcode-input")?.focus();
  }, []);

  useEffect(() => {
    if (svgRef.current && input.length > 0) {
      try {
        JsBarcode(svgRef.current, input, {
          format: "CODE128",
          lineColor: "#000000",
          width: 2.5,
          height: 84,
          displayValue: true,
          fontSize: 20,
          font: "monospace",
          margin: 12,
          background: "#ffffff",
        });
      } catch {
        // Ignore invalid intermediate input
      }
    }
  }, [input]);

  const rememberCode = (code: string) => {
    if (code.length !== 6) return;
    setRecentCodes((prev) => [code, ...prev.filter((c) => c !== code)].slice(0, 6));
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    setInput(val);
    if (val.length === 6) rememberCode(val);
  };

  const addPrefix = (prefix: string) => {
    const next = input.length === 0 ? prefix : (prefix + (input.length > 3 ? input.slice(-3) : input)).slice(0, 6);
    setInput(next);
    if (next.length === 6) rememberCode(next);
    document.getElementById("barcode-input")?.focus();
  };

  const handleClear = () => {
    setInput("");
    document.getElementById("barcode-input")?.focus();
  };

  const generateRandom = () => {
    const prefix = PREFIXES[Math.floor(Math.random() * PREFIXES.length)];
    const num = Math.floor(Math.random() * 999).toString().padStart(3, "0");
    const next = prefix + num;
    setInput(next);
    rememberCode(next);
  };

  const copyToClipboard = () => {
    if (!input) return;
    navigator.clipboard.writeText(input);
    toast.success("Code gekopieerd naar klembord");
  };

  const downloadPng = async () => {
    if (!cardRef.current || !input) return;
    try {
      const canvas = await html2canvas(cardRef.current, {
        backgroundColor: "#ffffff",
        scale: 2,
      });
      const link = document.createElement("a");
      link.download = `${input}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
      rememberCode(input);
      toast.success(`Barcode ${input}.png gedownload`);
    } catch {
      toast.error("Fout bij downloaden van PNG");
    }
  };

  const isValid = input.length === 6;

  return (
    <div className="max-w-xl">
      <Card className="border-t-[3px] border-t-[#004B86] dark:border-t-[#62B5E5]">
        <CardHeader>
          <CardTitle>Code-128 Barcode</CardTitle>
          <CardDescription>
            Voer een 6-cijferige/alfanumerieke code in of kies direct een standaard SOL-voorvoegsel.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Code input */}
          <div className="relative">
            <Input
              id="barcode-input"
              value={input}
              onChange={handleInputChange}
              className="h-16 text-center text-3xl font-mono font-semibold tracking-[0.25em] uppercase pr-16"
              placeholder="SOL001"
              autoComplete="off"
              autoCapitalize="characters"
              aria-label="Barcode invoer (6 tekens)"
            />
            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-mono text-muted-foreground tabular-nums">
              {input.length}/6
            </span>
          </div>

          {/* Prefix shortcuts */}
          <div className="grid grid-cols-4 gap-2">
            {PREFIXES.map((prefix) => (
              <Button
                key={prefix}
                type="button"
                onClick={() => addPrefix(prefix)}
                variant={input.startsWith(prefix) ? "default" : "outline"}
                className="font-mono font-semibold"
              >
                {prefix}
              </Button>
            ))}
          </div>

          {/* Live barcode preview */}
          <div className="rounded-lg border bg-muted/30 p-6 flex flex-col items-center justify-center min-h-[190px]">
            {input.length > 0 ? (
              <div
                ref={cardRef}
                className={cn(
                  "print-area bg-white p-5 rounded-lg border shadow-sm w-full max-w-[340px] flex flex-col items-center justify-center transition-all duration-200",
                  isValid ? "opacity-100" : "opacity-65"
                )}
              >
                <svg ref={svgRef} className="w-full max-w-[280px] h-auto" />
                {!isValid && (
                  <p className="text-[#F26B43] font-medium text-xs mt-2 print:hidden">
                    Nog {6 - input.length} teken{6 - input.length === 1 ? "" : "s"} voor een volledige 6-tekencode
                  </p>
                )}
              </div>
            ) : (
              <div className="text-center text-muted-foreground text-sm space-y-1">
                <ScanBarcode className="h-8 w-8 mx-auto opacity-40" />
                <p>Typ een code of kies een voorvoegsel om direct een barcode te tonen.</p>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-2.5">
            <Button type="button" variant="outline" onClick={handleClear} disabled={!input}>
              <RefreshCw className="h-4 w-4 mr-1.5" />
              Wissen
            </Button>
            <Button type="button" variant="outline" onClick={generateRandom}>
              <Sparkles className="h-4 w-4 mr-1.5" />
              Willekeurig
            </Button>
            {input.length > 0 && (
              <Button type="button" variant="outline" onClick={copyToClipboard}>
                <Copy className="h-4 w-4 mr-1.5" />
                Kopiëren
              </Button>
            )}
            {isValid && (
              <>
                <Button type="button" variant="outline" onClick={() => window.print()} className="ml-auto">
                  <Printer className="h-4 w-4 mr-1.5" />
                  Printen
                </Button>
                <Button type="button" onClick={downloadPng}>
                  <Download className="h-4 w-4 mr-1.5" />
                  Download PNG
                </Button>
              </>
            )}
          </div>

          {recentCodes.length > 0 && (
            <div className="pt-3 border-t flex items-center gap-2 flex-wrap">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Recent:</span>
              {recentCodes.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setInput(code)}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-mono border transition-colors",
                    input === code
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-background hover:bg-accent text-foreground border-border"
                  )}
                >
                  {code}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
