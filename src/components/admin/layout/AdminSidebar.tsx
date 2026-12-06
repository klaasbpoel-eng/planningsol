import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Shield, Menu } from "lucide-react";
import { Link } from "react-router-dom";
import { ADMIN_SECTIONS } from "@/config/navigation";
import { useState, useEffect, useCallback } from "react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import { supabase } from "@/integrations/supabase/client";

interface AdminSidebarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  refreshKey?: number;
}

interface BadgeCounts {
  requests: number;
  employees: number;
}

const SECTION_GROUPS: { title: string; ids: string[] }[] = [
  {
    title: "Planning & Verlof",
    ids: ["admin-requests", "admin-tasks", "admin-calendar"],
  },
  {
    title: "Personeel & Toegang",
    ids: ["admin-employees", "admin-roles"],
  },
  {
    title: "Veiligheid & Data",
    ids: ["admin-logbook", "admin-sync", "admin-ramses"],
  },
  {
    title: "Systeem",
    ids: ["admin-settings"],
  },
];

export function AdminSidebar({ activeTab, onTabChange, refreshKey = 0 }: AdminSidebarProps) {
  const isMobile = useIsMobile();
  const [isOpen, setIsOpen] = useState(false);
  const [badges, setBadges] = useState<BadgeCounts>({ requests: 0, employees: 0 });

  const fetchBadgeCounts = useCallback(async () => {
    try {
      const [requestsRes, profilesRes] = await Promise.all([
        supabase
          .from("time_off_requests")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending"),
        supabase
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("is_approved", false)
          .not("user_id", "is", null),
      ]);
      setBadges({
        requests: requestsRes.count || 0,
        employees: profilesRes.count || 0,
      });
    } catch (e) {
      console.error("Badge count fetch error:", e);
    }
  }, []);

  useEffect(() => {
    void fetchBadgeCounts();
  }, [fetchBadgeCounts, refreshKey, activeTab]);

  const badgeKeys: Record<string, keyof BadgeCounts> = {
    requests: "requests",
    employees: "employees",
  };
  const navItemsById = new Map(ADMIN_SECTIONS.map((item) => [item.id, item]));
  const activeSection = ADMIN_SECTIONS.find((item) => item.tab === activeTab);
  const totalNotifications = badges.requests + badges.employees;

  const handleTabChange = (tabId: string) => {
    onTabChange(tabId);
    if (isMobile) setIsOpen(false);
  };

  const renderItem = (item: (typeof ADMIN_SECTIONS)[number]) => {
    const Icon = item.icon;
    const isActive = item.tab !== null && activeTab === item.tab;
    const badgeKey = item.tab ? badgeKeys[item.tab] : undefined;
    const badgeCount = badgeKey ? badges[badgeKey] : 0;
    const itemClass = cn(
      "w-full justify-start gap-2.5 h-9 px-3 text-sm relative transition-all duration-150",
      isActive
        ? "bg-[#004B86]/10 text-[#004B86] dark:bg-[#62B5E5]/15 dark:text-[#62B5E5] hover:bg-[#004B86]/15 font-semibold"
        : "text-muted-foreground hover:text-foreground hover:bg-muted/60 font-normal"
    );

    if (!item.tab) {
      return (
        <Button key={item.id} variant="ghost" className={itemClass} asChild>
          <Link to={item.path} onClick={() => isMobile && setIsOpen(false)}>
            <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
            <span className="truncate">{item.label}</span>
          </Link>
        </Button>
      );
    }

    return (
      <Button
        key={item.id}
        variant="ghost"
        className={itemClass}
        aria-current={isActive ? "page" : undefined}
        onClick={() => handleTabChange(item.tab!)}
      >
        {isActive && (
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-[#004B86] dark:bg-[#62B5E5] rounded-r-full" />
        )}
        <Icon
          className={cn(
            "h-4 w-4 shrink-0",
            isActive ? "text-[#004B86] dark:text-[#62B5E5]" : "text-muted-foreground"
          )}
        />
        <span className="truncate">{item.label}</span>
        {badgeCount > 0 && (
          <span className="ml-auto inline-flex items-center justify-center h-5 min-w-5 px-1.5 rounded-full bg-[#F26B43] text-white text-[10px] font-bold tabular-nums">
            {badgeCount}
          </span>
        )}
      </Button>
    );
  };

  const NavContent = () => (
    <div className="flex flex-col h-full bg-card/70 backdrop-blur-sm border-r border-border/70">
      <div className="px-5 pt-5 pb-3.5 border-b border-border/60">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-[#004B86]/10 dark:bg-[#62B5E5]/15">
            <Shield className="h-4 w-4 text-[#004B86] dark:text-[#62B5E5]" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-tight text-foreground leading-none">
              Beheerpaneel
            </h2>
            <p className="text-[11px] text-muted-foreground mt-1">SOL Nederland</p>
          </div>
        </div>
      </div>

      <div className="flex-1 px-3 py-3 space-y-4 overflow-y-auto">
        {SECTION_GROUPS.map((group) => {
          const groupItems = group.ids
            .map((id) => navItemsById.get(id))
            .filter(Boolean) as typeof ADMIN_SECTIONS;
          if (groupItems.length === 0) return null;

          return (
            <div key={group.title} className="space-y-0.5">
              <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">
                {group.title}
              </div>
              {groupItems.map(renderItem)}
            </div>
          );
        })}
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <div className="md:hidden w-full border-b border-border/70 bg-card/80 backdrop-blur-sm px-4 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2 min-w-0">
          <Shield className="h-4 w-4 text-[#004B86] dark:text-[#62B5E5] shrink-0" />
          <span className="text-sm font-semibold truncate">
            Beheer · {activeSection?.label || "Overzicht"}
          </span>
        </div>

        <Sheet open={isOpen} onOpenChange={setIsOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 gap-1.5">
              <Menu className="h-4 w-4" />
              Onderdelen
              {totalNotifications > 0 && (
                <span className="inline-flex items-center justify-center h-4 min-w-4 px-1 rounded-full bg-[#F26B43] text-white text-[10px] font-bold">
                  {totalNotifications}
                </span>
              )}
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="p-0 w-72">
            <NavContent />
          </SheetContent>
        </Sheet>
      </div>
    );
  }

  return (
    <div className="hidden md:block w-64 shrink-0 h-[calc(100vh-4rem)] sticky top-16">
      <NavContent />
    </div>
  );
}
