import { useEffect, useMemo, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { Printer, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  INVENTORY_LOCATION_LABEL,
  generateTempLabelRange,
  normalizePrefix,
} from "@/lib/inventoryCount";

interface StickerItemProps {
  code: string;
  subtitle: string;
}

function StickerItem({ code, subtitle }: StickerItemProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!svgRef.current) return;
    try {
      JsBarcode(svgRef.current, code, {
        format: "CODE128",
        lineColor: "#000000",
        background: "#ffffff",
        width: 1.7,
        height: 44,
        displayValue: true,
        fontSize: 13,
        font: "monospace",
        margin: 4,
      });
    } catch {
      // Negeer ongeldige tusseninvoer
    }
  }, [code]);

  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-white p-2 text-center text-slate-900 break-inside-avoid print:border-slate-400">
      <span className="text-[10px] font-medium uppercase tracking-wider text-slate-600">
        {subtitle || INVENTORY_LOCATION_LABEL}
      </span>
      <svg ref={svgRef} className="max-w-full" aria-label={`Barcode ${code}`} />
    </div>
  );
}

interface StickerSheetProps {
  year: number;
  suggestedStart: number;
}

export function StickerSheet({ year, suggestedStart }: StickerSheetProps) {
  const [prefix, setPrefix] = useState("ONB");
  const [startNumber, setStartNumber] = useState<string>(String(suggestedStart));
  const [count, setCount] = useState<string>("24");
  const [subtitle, setSubtitle] = useState(`Jaartelling Emmen ${year}`);

  useEffect(() => {
    setSubtitle(`Jaartelling Emmen ${year}`);
  }, [year]);

  const parsedStart = Math.max(1, Number.parseInt(startNumber, 10) || 1);
  const parsedCount = Math.min(200, Math.max(1, Number.parseInt(count, 10) || 24));
  const safePrefix = normalizePrefix(prefix);

  const codes = useMemo(
    () => generateTempLabelRange(safePrefix, parsedStart, parsedCount),
    [safePrefix, parsedStart, parsedCount],
  );

  const firstCode = codes[0] ?? "";
  const lastCode = codes[codes.length - 1] ?? "";

  return (
    <div className="space-y-4">
      <Card className="print:hidden">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg">Tijdelijke stickers printen</CardTitle>
          <CardDescription>
            Print een A4-vel met tijdelijke Code-128 barcodes om op onbekende cilinders, EPS-dozen of
            droogijscontainers zonder leesbare code te plakken. Zo voorkom je dubbel tellen.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="sticker-prefix">Prefix</Label>
              <Input
                id="sticker-prefix"
                value={prefix}
                onChange={(e) => setPrefix(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4))}
                placeholder="ONB"
                maxLength={4}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="sticker-start">Startnummer</Label>
                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  onClick={() => setStartNumber(String(suggestedStart))}
                >
                  <Sparkles className="h-3 w-3" />
                  Volgende ({suggestedStart})
                </button>
              </div>
              <Input
                id="sticker-start"
                type="number"
                min={1}
                value={startNumber}
                onChange={(e) => setStartNumber(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sticker-count">Aantal stickers (max. 200)</Label>
              <Input
                id="sticker-count"
                type="number"
                min={1}
                max={200}
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="sticker-subtitle">Onderschrift</Label>
              <Input
                id="sticker-subtitle"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder={`Jaartelling Emmen ${year}`}
                maxLength={40}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <p className="text-sm text-muted-foreground">
              Bereik: <span className="font-mono font-medium text-foreground">{firstCode}</span> t/m{" "}
              <span className="font-mono font-medium text-foreground">{lastCode}</span> ({codes.length} stickers)
            </p>
            <Button onClick={() => window.print()} className="gap-2">
              <Printer className="h-4 w-4" />
              Stickers printen
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="print-area rounded-lg border bg-white p-4 print:border-0 print:p-2">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 print:grid-cols-3 print:gap-2">
          {codes.map((code) => (
            <StickerItem key={code} code={code} subtitle={subtitle} />
          ))}
        </div>
      </div>
    </div>
  );
}
