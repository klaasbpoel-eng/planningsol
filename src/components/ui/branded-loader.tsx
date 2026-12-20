import siteLogo from "@/assets/site_logo.png";

export function BrandedLoader() {
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center gradient-mesh gap-5 p-6"
      role="status"
      aria-live="polite"
      aria-label="SOL Planner laden"
    >
      <img src={siteLogo} alt="SOL Group" className="h-12 w-auto" />
      <div className="w-40 h-1 overflow-hidden rounded-full bg-border">
        <div className="h-full w-1/2 rounded-full bg-sol-blue dark:bg-sol-sky animate-pulse motion-reduce:animate-none" />
      </div>
      <div className="text-center space-y-0.5">
        <p className="text-sm font-semibold text-foreground">SOL Planner laden…</p>
        <p className="text-xs text-muted-foreground">SOL Group · a breath of life</p>
      </div>
    </div>
  );
}
