import { ArrowLeftRight, CheckCircle2 } from "lucide-react";
import type { StockSubstitutionUsage } from "@/lib/fillPlanning";
import {
  cleanFillProductName,
  containerUnitWord,
  formatLiters,
} from "@/lib/fillPlanPresentation";
import { cn } from "@/lib/utils";

const nl = (n: number) => n.toLocaleString("nl-NL");

function packageShortLabel(item: {
  displayCapacityLiters: number;
  isBundle: boolean;
  targetProduct: string;
  targetPackageType: string;
}): string {
  const cap = formatLiters(item.displayCapacityLiters);
  const is300 = /300\s*bar/i.test(
    `${item.targetProduct} ${item.targetPackageType}`,
  );
  if (item.isBundle) return is300 ? `${cap} bundel · 300 bar` : `${cap} bundel`;
  return is300 ? `${cap} · 300 bar` : cap;
}

export function SubstitutionsBanner({
  substitutions,
  compact = false,
}: {
  substitutions: StockSubstitutionUsage[];
  compact?: boolean;
}) {
  if (!substitutions.length) return null;

  const fullyCovered = substitutions.filter((s) => s.remainingFill <= 0);
  const partiallyCovered = substitutions.filter((s) => s.remainingFill > 0);

  const renderGroup = (
    title: string,
    items: StockSubstitutionUsage[],
    isPartial: boolean,
  ) => {
    if (!items.length) return null;
    return (
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 font-semibold text-emerald-900 dark:text-emerald-200">
          {isPartial ? (
            <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
          )}
          <span>{title}</span>
        </div>
        <div className="divide-y divide-emerald-500/20 rounded-md border border-emerald-500/25 bg-background/85">
          {items.map((sub) => {
            const targetName = cleanFillProductName(sub.targetProduct);
            const targetUnit = (n: number) =>
              containerUnitWord(
                {
                  isBundle: sub.isBundle,
                  product: sub.targetProduct,
                  packageType: sub.targetPackageType,
                },
                n,
              );

            return (
              <div
                key={`${sub.location}_${sub.targetProduct}_${sub.targetPackageType}_${sub.displayCapacityLiters}`}
                className={cn(
                  "grid gap-2 px-3 py-2",
                  compact
                    ? "grid-cols-1"
                    : "lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_auto] lg:items-center lg:gap-4",
                )}
              >
                {/* 1. Product + eigen voorraad & tekort */}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <span className="font-semibold text-foreground">
                      {targetName}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {packageShortLabel(sub)} · {sub.location}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                    Actuele voorraad:{" "}
                    <strong className="font-semibold text-foreground">
                      {nl(sub.targetCurrentStock)} {targetUnit(sub.targetCurrentStock)}
                    </strong>
                    {" · "}
                    Tekort:{" "}
                    <strong className="font-semibold text-foreground">
                      {nl(sub.targetShortfallBefore)}{" "}
                      {targetUnit(sub.targetShortfallBefore)}
                    </strong>
                  </p>
                </div>

                {/* 2. Wat te pakken van de hogere kwaliteit + waarom dat vrij is */}
                <div className="min-w-0 text-xs leading-relaxed">
                  {sub.sources.map((src, idx) => {
                    const srcName = cleanFillProductName(src.product);
                    const ownReserved = Math.max(
                      0,
                      src.currentStock - src.freeStock,
                    );
                    const srcUnit = (n: number) =>
                      containerUnitWord(
                        {
                          isBundle: sub.isBundle,
                          product: src.product,
                          packageType: src.packageType,
                        },
                        n,
                      );
                    return (
                      <div key={`${src.product}_${idx}`}>
                        <span className="font-semibold text-emerald-900 dark:text-emerald-200">
                          {idx > 0 ? "+ " : "Alternatief: "}
                          gebruik {nl(src.usedQuantity)} {srcUnit(src.usedQuantity)}{" "}
                          {srcName}
                        </span>{" "}
                        <span className="text-muted-foreground tabular-nums">
                          (actuele voorraad: {nl(src.currentStock)}{" "}
                          {ownReserved > 0
                            ? `− ${nl(ownReserved)} eigen vraag/buffer = ${nl(src.freeStock)} beschikbaar`
                            : "· geen eigen vraag"}
                          )
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* 3. Resterend vuladvies */}
                <div className="shrink-0 lg:text-right">
                  {isPartial ? (
                    <span className="inline-flex items-center rounded-md border border-[#004B86]/25 bg-[#004B86]/10 px-2.5 py-1 text-xs font-semibold text-[#004B86] tabular-nums dark:border-[#62B5E5]/30 dark:bg-[#62B5E5]/15 dark:text-[#62B5E5]">
                      Nog {nl(sub.remainingFill)} {targetUnit(sub.remainingFill)}{" "}
                      vullen
                      {sub.originalFillBefore > sub.remainingFill
                        ? ` (was ${nl(sub.originalFillBefore)})`
                        : ""}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-md border border-emerald-600/30 bg-emerald-600/15 px-2.5 py-1 text-xs font-semibold text-emerald-900 tabular-nums dark:text-emerald-200">
                      0 vullen
                      {sub.originalFillBefore > 0
                        ? ` (was ${nl(sub.originalFillBefore)})`
                        : ""}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <section
      aria-label="Uitwisselbare voorraad"
      className={cn(
        "print:hidden rounded-lg border border-emerald-500/35 bg-emerald-500/[0.06] space-y-2.5",
        compact ? "p-3 text-xs" : "p-4 text-sm",
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-xs text-emerald-950/80 dark:text-emerald-200/80">
          <strong className="font-semibold text-emerald-950 dark:text-emerald-100">
            Uitwisselbare voorraad (ingestelde koppels)
          </strong>{" "}
          — Vrije voorraad van een expliciet onder{" "}
          <i>Uitwisselbaar</i> ingesteld koppel (zoals Stikstof 4.8 ↔ 5.0
          bundels) die niet nodig is voor eigen klanten vangt het tekort op.
          Overige producten worden niet automatisch uitgewisseld.
        </p>
      </div>
      {renderGroup(
        "Volledig op te vangen (geen vulling nodig):",
        fullyCovered,
        false,
      )}
      {renderGroup(
        "Deels op te vangen (minder bijvullen nodig):",
        partiallyCovered,
        true,
      )}
    </section>
  );
}
