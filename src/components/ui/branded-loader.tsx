import { SolGroupBrand } from "@/components/layout/SolGroupBrand";

export function BrandedLoader() {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center gradient-mesh gap-5 p-6"
      role="status"
      aria-live="polite"
      aria-label="SOL Planner laden"
    >
      <SolGroupBrand variant="adaptive" className="h-11 sm:h-12 w-auto" />
      <div className="w-44 h-[3px] overflow-hidden rounded-none bg-border">
        <div className="h-full w-2/3 sol-accent-bar animate-pulse motion-reduce:animate-none" />
      </div>
      <div className="text-center space-y-0.5">
        <p className="text-sm font-semibold uppercase tracking-[0.05em] text-foreground">SOL Planner laden…</p>
        <p className="text-xs text-muted-foreground">SOL Group · a breath of life</p>
      </div>
    </div>
  );
}
