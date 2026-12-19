import { useEffect } from "react";
import { Header } from "@/components/layout/Header";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { PageTransition } from "@/components/ui/page-transition";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { useLocation, Link } from "react-router-dom";
import type { AppRole } from "@/hooks/useUserPermissions";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { WifiOff, Wifi } from "lucide-react";
import { ADMIN_PATHS, NAVIGATION_GROUPS, NAVIGATION_ITEMS, isNavigationItemActive } from "@/config/navigation";
import { AdminSidebar } from "@/components/admin/layout/AdminSidebar";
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
  /** Main action(s) of the page, shown right of the title. */
  actions?: React.ReactNode;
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
  actions,
}: PageLayoutProps) {
  const { width } = useLayoutWidth();
  const wide = fullWidth || width === "full";
  const location = useLocation();
  // Every Beheer page shares the same side menu and a flat, businesslike page header.
  const adminArea = Boolean(isAdmin) && ADMIN_PATHS.includes(location.pathname);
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
      <div className={`min-h-screen flex flex-col overflow-x-clip ${adminArea ? "bg-background" : "gradient-mesh"}`}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-primary focus:text-primary-foreground focus:rounded-md"
        >
          Ga naar hoofdinhoud
        </a>
        <Header userEmail={userEmail} role={role} isAdmin={isAdmin} onSwitchView={onSwitchView} />

        {/* Offline / Reconnected banner */}
        {!isOnline && (
          <div
            role="alert"
            aria-live="assertive"
            className="bg-destructive text-destructive-foreground text-center py-2 px-4 text-sm font-medium flex items-center justify-center gap-2 animate-in slide-in-from-top"
          >
            <WifiOff className="h-4 w-4" aria-hidden="true" />
            Geen internetverbinding — wijzigingen worden niet opgeslagen
          </div>
        )}
        {isOnline && wasOffline && (
          <div
            role="status"
            aria-live="polite"
            className="bg-success text-success-foreground text-center py-2 px-4 text-sm font-medium flex items-center justify-center gap-2 animate-in slide-in-from-top"
          >
            <Wifi className="h-4 w-4" aria-hidden="true" />
            Verbinding hersteld
          </div>
        )}

        <div className={adminArea ? "flex-1 flex flex-col md:flex-row w-full min-w-0" : "contents"}>
        {adminArea && <AdminSidebar />}
        <main
          id="main-content"
          className={
            adminArea
              ? `flex-1 min-w-0 w-full px-4 sm:px-6 lg:px-8 pt-4 pb-20 md:py-6 ${wide ? "" : "max-w-[1500px] mx-auto"} ${className}`
              : `flex-1 w-full container pt-3 pb-20 sm:py-5 lg:py-6 ${wide ? "max-w-none" : ""} ${className}`
          }
        >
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
          {title && adminArea && (
            <div className="mb-5 sm:mb-6 pb-4 border-b border-border flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold tracking-tight text-foreground leading-tight">{title}</h1>
                {description && <p className="text-muted-foreground mt-1 text-sm max-w-3xl leading-relaxed">{description}</p>}
              </div>
              {actions && <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">{actions}</div>}
            </div>
          )}
          {title && !adminArea && (
            <div className="mb-4 sm:mb-5 pb-3 border-b border-border/80 relative">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
                <div className="min-w-0">
                  <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-gradient flex items-center gap-2.5 leading-tight">
                    {titleIcon}
                    {title}
                  </h1>
                  {description && (
                    <p className="text-muted-foreground mt-1 text-sm max-w-3xl leading-relaxed">{description}</p>
                  )}
                </div>
                {actions && <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">{actions}</div>}
              </div>
              <div className="absolute bottom-0 left-0 h-0.5 w-20 rounded-full bg-gradient-to-r from-sol-blue via-sol-sky to-transparent dark:from-sol-sky" aria-hidden="true" />
            </div>
          )}
          {children}
        </main>
        </div>
        <MobileBottomNav />
      </div>
    </PageTransition>
  );
}
