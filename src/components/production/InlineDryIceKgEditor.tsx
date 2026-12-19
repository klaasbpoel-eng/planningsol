import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Check, Edit2, Minus, Plus, X } from "lucide-react";
import { formatNumber } from "@/lib/utils";
import { haptic } from "@/lib/haptic";
import { formatDryIceKgInput, parseDryIceKgInput } from "@/lib/dryIceQuickEntry";

interface InlineDryIceKgEditorProps {
  orderId: string;
  quantityKg: number;
  canEdit: boolean;
  onSaveQuantity: (orderId: string, nextKg: number) => Promise<void>;
  compact?: boolean;
}

/**
 * Reusable inline dry-ice weight editor supporting click-to-edit on desktop and +/-5 kg steps on mobile.
 */
export function InlineDryIceKgEditor({
  orderId,
  quantityKg,
  canEdit,
  onSaveQuantity,
  compact = true,
}: InlineDryIceKgEditorProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(() => formatDryIceKgInput(quantityKg));
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) {
      setDraft(formatDryIceKgInput(quantityKg));
    }
  }, [quantityKg, editing]);

  const startEditing = () => {
    if (!canEdit) return;
    setDraft(formatDryIceKgInput(quantityKg));
    setEditing(true);
    setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 10);
  };

  const commit = async (explicitValue?: number) => {
    const nextKg = explicitValue ?? parseDryIceKgInput(draft);
    if (!nextKg) return;
    if (nextKg === quantityKg) {
      setEditing(false);
      return;
    }

    setSaving(true);
    try {
      await onSaveQuantity(orderId, nextKg);
      haptic("light");
      setEditing(false);
    } finally {
      setSaving(false);
    }
  };

  if (!canEdit) {
    return <span>{formatNumber(quantityKg, 0)} kg</span>;
  }

  if (editing) {
    return (
      <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <Input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          value={draft}
          disabled={saving}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setEditing(false);
            }
          }}
          className="h-8 w-20 text-right font-semibold px-2 bg-background"
        />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-8 w-8 text-emerald-600 hover:text-emerald-700"
          disabled={saving || !parseDryIceKgInput(draft)}
          onClick={() => commit()}
          aria-label="Gewicht opslaan"
        >
          <Check className="h-4 w-4" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="h-8 w-8 text-muted-foreground"
          disabled={saving}
          onClick={() => setEditing(false)}
          aria-label="Annuleren"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    );
  }

  if (!compact) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg border bg-background/70 px-2.5 py-1.5">
        <span className="text-xs font-medium text-muted-foreground">Volume aanpassen</span>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11 md:h-8 px-2.5 text-xs"
            disabled={saving || quantityKg <= 5}
            aria-label="5 kg minder"
            onClick={() => commit(Math.max(1, Math.round((quantityKg - 5) * 100) / 100))}
          >
            <Minus className="h-3 w-3 mr-0.5" />5
          </Button>
          <button
            type="button"
            onClick={startEditing}
            className="min-w-[4.5rem] h-11 md:h-8 px-2 rounded-md border bg-background text-sm font-mono tabular-nums font-semibold hover:bg-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title="Tik om exact aantal kg in te vullen"
          >
            {formatNumber(quantityKg, 0)} kg
          </button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-11 md:h-8 px-2.5 text-xs"
            disabled={saving}
            aria-label="5 kg meer"
            onClick={() => commit(Math.round((quantityKg + 5) * 100) / 100)}
          >
            <Plus className="h-3 w-3 mr-0.5" />5
          </Button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={startEditing}
      className="group inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-mono tabular-nums font-medium hover:bg-cyan-500/10 hover:text-cyan-700 dark:hover:text-cyan-300 transition-colors"
      title="Klik om aantal kg direct aan te passen"
    >
      <span>{formatNumber(quantityKg, 0)} kg</span>
      <Edit2 className="h-3 w-3 opacity-0 group-hover:opacity-70 transition-opacity" />
    </button>
  );
}
