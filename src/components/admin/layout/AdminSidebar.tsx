import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { ADMIN_SECTIONS, groupBySection, isNavigationItemActive } from "@/config/navigation";
import { useIsMobile } from "@/hooks/use-mobile";
import { prefetchRoute } from "@/lib/routePrefetch";
import { supabase } from "@/integrations/supabase/client";

/** Shared query key: invalidate it after approving a request or a sign-up so the counters follow. */
export const ADMIN_BADGES_KEY = ["admin-badges"] as const;

const COLLAPSE_KEY = "beheer-zijmenu-ingeklapt";

async function fetchBadges() {
  const [requests, profiles] = await Promise.all([
    supabase.from("time_off_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_approved", false).not("user_id", "is", null),
  ]);
  return { "admin-requests": requests.count ?? 0, "admin-employees": profiles.count ?? 0 } as Record<string, number>;
}

function readCollapsed() {
  try {
    return localStorage.getItem(COLLAPSE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Side menu shared by every Beheer page; groups and labels come from the shared navigation config. */
export function AdminSidebar() {
  const isMobile = useIsMobile();
  const location = useLocation();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const { data: badges = {} } = useQuery({ queryKey: ADMIN_BADGES_KEY, queryFn: fetchBadges, staleTime: 30_000 });

  const groups = groupBySection(ADMIN_SECTIONS);
  const active = ADMIN_SECTIONS.find((item) => isNavigationItemActive(item, location.pathname, location.search));
  const totalBadges = Object.values(badges).reduce((sum, n) => sum + n, 0);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, prev ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !prev;
    });
  };

  const renderItem = (item: (typeof ADMIN_SECTIONS)[number], compact: boolean) => {
    const Icon = item.icon;
    const isActive = item === active;
    const count = badges[item.id] ?? 0;
    const name = item.shortLabel ?? item.label;
    const link = (
      <Link
        key={item.id}
        to={item.path}
        onClick={() => setSheetOpen(false)}
        onMouseEnter={() => prefetchRoute(item.path)}
        onFocus={() => prefetchRoute(item.path)}
        aria-current={isActive ? "page" : undefined}
        aria-label={compact ? name : undefined}
        className={cn(
          "relative flex items-center gap-2.5 rounded-[4px] text-sm transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          compact ? "h-10 w-10 justify-center" : "h-10 md:h-9 px-3",
          isActive
            ? "bg-[#1c4a81] text-white font-semibold shadow-[0_1px_3px_rgba(28,74,129,0.22)] dark:bg-[#8bb8e8] dark:text-[#081320]"
            : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
        )}
      >
        <Icon className="h-4 w-4 shrink-0" />
        {!compact && <span className="truncate">{name}</span>}
        {count > 0 && (
          <span
            className={cn(
              "inline-flex items-center justify-center rounded-full bg-destructive text-destructive-foreground text-xs font-semibold tabular-nums",
              compact ? "absolute -right-0.5 -top-0.5 h-4 min-w-4 px-1" : "ml-auto h-5 min-w-5 px-1.5"
            )}
            aria-label={`${count} openstaand`}
          >
            {count}
          </span>
        )}
      </Link>
    );
    if (!compact) return link;
    return (
      <Tooltip key={item.id}>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right">{name}</TooltipContent>
      </Tooltip>
    );
  };

  const renderNav = (compact: boolean) => (
    <nav aria-label="Beheer" className={cn("flex-1 overflow-y-auto py-3 space-y-4", compact ? "px-2" : "px-3")}>
      {groups.map((group, index) => (
        <div key={group.title ?? index} className="space-y-0.5">
          {group.title && !compact && (
            <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{group.title}</p>
          )}
          {group.title && compact && <div className="mx-2 mb-2 border-t border-border" aria-hidden="true" />}
          {group.items.map((item) => renderItem(item, compact))}
        </div>
      ))}
    </nav>
  );

  if (isMobile) {
    return (
      <div className="md:hidden w-full border-b border-border bg-card px-4 py-2.5 flex items-center justify-between gap-3 print:hidden">
        <span className="text-sm font-semibold truncate">Beheer · {active ? active.shortLabel ?? active.label : "Overzicht"}</span>
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm" className="h-9 gap-1.5 shrink-0">
              <Menu className="h-4 w-4" />
              Onderdelen
              {totalBadges > 0 && (
                <span className="inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-full bg-destructive text-destructive-foreground text-xs font-semibold">
                  {totalBadges}
                </span>
              )}
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="p-0 w-72 flex flex-col">
            <p className="px-6 pt-5 pb-2 text-sm font-bold">Beheer</p>
            {renderNav(false)}
          </SheetContent>
        </Sheet>
      </div>
    );
  }

  return (
    <aside
      className={cn(
        "hidden md:flex flex-col shrink-0 sticky top-16 h-[calc(100vh-4rem)] border-r border-border bg-card print:hidden",
        collapsed ? "w-14" : "w-60"
      )}
    >
      <div className={cn("flex items-center border-b border-border/80 h-12", collapsed ? "justify-center" : "justify-between pl-5 pr-2")}>
        {!collapsed && (
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-2 w-2 rounded-full bg-sol-blue dark:bg-sol-sky shrink-0" aria-hidden="true" />
            <p className="text-sm font-bold tracking-tight text-foreground truncate">Beheer</p>
          </div>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Zijmenu uitklappen" : "Zijmenu inklappen"}
          aria-expanded={!collapsed}
        >
          {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
        </Button>
      </div>
      {renderNav(collapsed)}
    </aside>
  );
}
