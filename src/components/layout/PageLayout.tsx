import { useEffect } from "react";
import { Header } from "@/components/layout/Header";
import { PageTransition } from "@/components/ui/page-transition";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { useLocation, Link } from "react-router-dom";
import type { AppRole } from "@/hooks/useUserPermissions";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { WifiOff, Wifi } from "lucide-react";
import { NAVIGATION_GROUPS, NAVIGATION_ITEMS, isNavigationItemActive } from "@/config/navigation";
import { useLayoutWidth } from "@/hooks/useLayoutWidth";

// Breadcrumb labels come from the shared menu so names match everywhere.
const ROUTE_LABELS: Record<string, string> = Object.fromEntries(
  NAVIGATION_ITEMS.filter(item => !item.path.includes("?") && item.path !== "/").map(item => [item.path.slice(1), item.label])
);

interface PageLayoutProps {
  userEmail?: string;
  role?: AppRole;
  isAdmin?: boolean;
  onSwitchView?: () => void;
  title?: string;
  description?: string;
  titleIcon?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  breadcrumbs?: { label: string; href?: string }[];
  /** Always use the full screen width (wide tables). */
  fullWidth?: boolean;
}

export function PageLayout({
  userEmail,
  role,
  isAdmin,
  onSwitchView,
  title,
  description,
  titleIcon,
  children,
  className = "",
  breadcrumbs,
  fullWidth = false,
}: PageLayoutProps) {
  const { width } = useLayoutWidth();
  const wide = fullWidth || width === "full";
  const location = useLocation();
  const { isOnline, wasOffline } = useOnlineStatus();

  useEffect(() => {
    document.title = title ? `${title} — SOL Planner` : "SOL Planner";
  }, [title]);

  // Auto-generate group-aware breadcrumbs from route + ?tab= query if not explicitly provided
  const autoBreadcrumbs = (() => {
    if (breadcrumbs) return breadcrumbs;
    if (location.pathname === "/") return [];
    for (const group of NAVIGATION_GROUPS) {
      const matchedItem = group.items.find((item) => isNavigationItemActive(item, location.pathname, location.search));
      if (matchedItem) {
        return [
          { label: "Vandaag", href: "/" },
          { label: group.label },
          { label: matchedItem.label },
        ];
      }
    }
    const segments = location.pathname.split("/").filter(Boolean);
    if (segments.length === 0) return [];
    return [
      { label: "Vandaag", href: "/" },
      ...segments.map((seg, i) => ({
        label: ROUTE_LABELS[seg] || seg,
        href: i < segments.length - 1 ? "/" + segments.slice(0, i + 1).join("/") : undefined,
      })),
    ];
  })();

  return (
    <PageTransition>
      <div className="min-h-screen flex flex-col gradient-mesh overflow-x-clip">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md"
        >
          Ga naar hoofdinhoud
        </a>
        <Header userEmail={userEmail} role={role} isAdmin={isAdmin} onSwitchView={onSwitchView} />

        {/* Offline / Reconnected banner */}
        {!isOnline && (
          <div className="bg-destructive text-destructive-foreground text-center py-2 px-4 text-sm font-medium flex items-center justify-center gap-2 animate-in slide-in-from-top">
            <WifiOff className="h-4 w-4" />
            Geen internetverbinding — wijzigingen worden niet opgeslagen
          </div>
        )}
        {isOnline && wasOffline && (
          <div className="bg-green-600 text-white text-center py-2 px-4 text-sm font-medium flex items-center justify-center gap-2 animate-in slide-in-from-top">
            <Wifi className="h-4 w-4" />
            Verbinding hersteld
          </div>
        )}

        <main id="main-content" className={`flex-1 w-full container py-4 sm:py-6 lg:py-8 ${wide ? "max-w-none" : ""} ${className}`}>
          {autoBreadcrumbs.length >= 2 && (
            <Breadcrumb className="mb-3 print:hidden">
              <BreadcrumbList className="text-xs">
                {autoBreadcrumbs.map((crumb, i) => (
                  <span key={i} className="inline-flex items-center gap-1.5">
                    {i > 0 && <BreadcrumbSeparator />}
                    <BreadcrumbItem>
                      {crumb.href ? (
                        <BreadcrumbLink asChild>
                          <Link to={crumb.href}>{crumb.label}</Link>
                        </BreadcrumbLink>
                      ) : (
                        <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                      )}
                    </BreadcrumbItem>
                  </span>
                ))}
              </BreadcrumbList>
            </Breadcrumb>
          )}
          {isAdmin &&
            ["/rollen", "/sync-instellingen", "/ramses-correcties"].includes(location.pathname) && (
              <nav
                aria-label="Beheernavigatie"
                className="mb-5 flex items-center gap-1.5 overflow-x-auto pb-1.5 border-b border-border/60 print:hidden"
              >
                {(NAVIGATION_GROUPS.find((g) => g.id === "beheer")?.items ?? []).map((item) => {
                  const Icon = item.icon;
                  const active = isNavigationItemActive(item, location.pathname, location.search);
                  return (
                    <Link
                      key={item.id}
                      to={item.path}
                      aria-current={active ? "page" : undefined}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        active
                          ? "bg-[#004B86] text-white dark:bg-[#62B5E5] dark:text-slate-950 shadow-sm"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      {item.label}
                    </Link>
                  );
                })}
              </nav>
            )}
          {title && (
            <div className="mb-6 sm:mb-8 pb-3.5 sm:pb-4 border-b border-primary/15 relative">
              <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-gradient flex items-center gap-2.5 sm:gap-3 leading-tight">
                {titleIcon}
                {title}
              </h1>
              {description && (
                <p className="text-muted-foreground mt-1.5 text-[0.9375rem] max-w-3xl leading-relaxed">{description}</p>
              )}
              <div className="absolute bottom-0 left-0 h-0.5 w-24 rounded-full bg-gradient-to-r from-[#004B86] via-[#62B5E5] to-transparent dark:from-[#62B5E5]" aria-hidden="true" />
            </div>
          )}
          {children}
        </main>
      </div>
    </PageTransition>
  );
}
