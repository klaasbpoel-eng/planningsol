import { lazy, Suspense, useEffect } from "react";
import { Header } from "@/components/layout/Header";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { PageTransition } from "@/components/ui/page-transition";
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb";
import { useLocation, Link } from "react-router-dom";
import type { AppRole } from "@/hooks/useUserPermissions";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { WifiOff, Wifi } from "lucide-react";
import { ADMIN_PATHS, NAVIGATION_GROUPS, NAVIGATION_ITEMS, isNavigationItemActive } from "@/config/navigation";
const AdminSidebar = lazy(() =>
  import("@/components/admin/layout/AdminSidebar").then((m) => ({ default: m.AdminSidebar }))
);
import { useLayoutWidth } from "@/hooks/useLayoutWidth";
import { SolGroupBrand } from "@/components/layout/SolGroupBrand";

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
    document.title = title ? `${title} — SOL Planner · SOL Group` : "SOL Planner — SOL Group";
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
        {adminArea && (
          <Suspense fallback={null}>
            <AdminSidebar />
          </Suspense>
        )}

        {/* Full-bleed architectural white page-title band on standard pages (alternates cleanly with #f3f3f3 workspace) */}
        {!adminArea && (title || autoBreadcrumbs.length >= 2) && (
          <div className="w-full bg-card border-b border-border print:hidden">
            <div className={`container ${wide ? "max-w-none" : ""} py-3.5 sm:py-4`}>
              {autoBreadcrumbs.length >= 2 && (
                <Breadcrumb className={title ? "mb-2" : ""}>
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
              {title && (
                <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
                  <div className="min-w-0 border-l-[3px] border-l-[#f2ca48] pl-3">
                    <h1 className="text-lg sm:text-xl font-bold uppercase tracking-[0.02em] text-[#1c4a81] dark:text-white flex flex-wrap items-center gap-2.5 leading-tight">
                      {titleIcon && (
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] border border-[#1c4a81]/18 bg-[#1c4a81]/[0.07] text-[#1c4a81] dark:border-sol-sky/25 dark:bg-sol-sky/15 dark:text-sol-sky [&>svg]:h-4 [&>svg]:w-4">
                          {titleIcon}
                        </span>
                      )}
                      <span>{title}</span>
                      <span className="sol-deco" aria-hidden="true" />
                    </h1>
                    {description && (
                      <p className="text-muted-foreground mt-0.5 text-xs sm:text-sm max-w-3xl leading-relaxed">
                        {description}
                      </p>
                    )}
                  </div>
                  {actions && <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">{actions}</div>}
                </div>
              )}
            </div>
          </div>
        )}

        <main
          id="main-content"
          className={
            adminArea
              ? `flex-1 min-w-0 w-full px-4 sm:px-6 lg:px-8 pt-4 pb-20 md:py-6 ${wide ? "" : "max-w-[1500px] mx-auto"} ${className}`
              : `flex-1 w-full container pt-4 pb-20 sm:py-5 lg:py-6 ${wide ? "max-w-none" : ""} ${className}`
          }
        >
          {adminArea && autoBreadcrumbs.length >= 2 && (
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
              <div className="min-w-0 border-l-[3px] border-l-[#f2ca48] pl-3">
                <h1 className="text-xl sm:text-2xl font-bold uppercase tracking-[0.02em] text-[#1c4a81] dark:text-white flex flex-wrap items-center gap-2.5 leading-tight">
                  <span>{title}</span>
                  <span className="sol-deco" aria-hidden="true" />
                </h1>
                {description && <p className="text-muted-foreground mt-1 text-sm max-w-3xl leading-relaxed">{description}</p>}
              </div>
              {actions && <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">{actions}</div>}
            </div>
          )}
          {children}
        </main>
        </div>

        {/* Authentic solgroup.com #1c4a81 Corporate Navy Footer with white lockup & 40x2px #f2ca48 golden underline */}
        <footer className="print:hidden bg-[#1c4a81] dark:bg-[#081320] text-white border-t border-[#004277] mt-auto pb-16 md:pb-0">
          <div className={`container ${wide ? "max-w-none" : ""} py-4 flex flex-wrap items-center justify-between gap-4 text-xs`}>
            <div className="flex flex-wrap items-center gap-3">
              <SolGroupBrand variant="white" compact />
              <span className="h-4 w-px bg-white/30" aria-hidden="true" />
              <div className="flex flex-col gap-1">
                <span className="font-bold uppercase tracking-[0.06em] text-white">
                  SOL Planner
                  <span className="font-normal normal-case tracking-normal text-white/80 ml-1.5 hidden sm:inline">
                    · SOL Nederland B.V.
                  </span>
                </span>
                <span className="block h-[2px] w-10 bg-[#f2ca48]" aria-hidden="true" />
              </div>
            </div>
            <div className="flex items-center gap-2.5 text-[11.5px] uppercase tracking-[0.05em] text-white/85">
              <span>Emmen</span>
              <span className="h-3 w-px bg-white/35" aria-hidden="true" />
              <span>Tilburg</span>
            </div>
          </div>
        </footer>
        <MobileBottomNav />
      </div>
    </PageTransition>
  );
}
