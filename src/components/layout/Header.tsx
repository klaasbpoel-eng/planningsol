import { Button } from "@/components/ui/button";
import { LogOut, User, Users, KeyRound, Menu, Search, ChevronDown, Maximize2, Minimize2, HelpCircle } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useLayoutWidth } from "@/hooks/useLayoutWidth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Link, useLocation } from "react-router-dom";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import solGroupWhiteLogo from "@/assets/sol_group_white.png";
import { getPermissionsForRole, type AppRole } from "@/hooks/useUserPermissions";
import { useIsMobile } from "@/hooks/use-mobile";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { HOME_ITEM, getNavigationGroups, groupBySection, isNavigationItemActive, type NavigationItem } from "@/config/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { openCommandPalette } from "@/lib/command-palette";
import { useCurrentCustomRole } from "@/hooks/useCustomRole";
import { effectivePermissions, filterNavigationForRole, roleDisplayName } from "@/lib/customRoles";

const ROLE_COLORS: Record<string, string> = {
  admin: "bg-sol-coral/12 text-orange-900 dark:text-orange-200 border-sol-coral/35",
  supervisor: "bg-sol-sky/15 text-sol-blue dark:text-sol-sky border-sol-sky/35",
  operator: "bg-primary/10 text-primary border-primary/30",
  user: "bg-muted text-muted-foreground border-border",
};

const HEADER_ROLE_DOT: Record<string, string> = {
  admin: "bg-sol-coral",
  supervisor: "bg-sol-sky",
  operator: "bg-emerald-400",
  user: "bg-white/60",
};

const isMacPlatform = () =>
  typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

interface HeaderProps {
  userEmail?: string;
  isAdmin?: boolean;
  onSwitchView?: () => void;
  role?: AppRole;
}

export function Header({
  userEmail,
  isAdmin,
  role = "user",
}: HeaderProps) {
  const location = useLocation();
  const isMobile = useIsMobile();
  const { width: layoutWidth, toggle: toggleLayoutWidth } = useLayoutWidth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error(error.message);
    } else {
      toast.success("Uitgelogd");
    }
  };

  const closeMobileMenu = () => setMobileMenuOpen(false);

  const customRole = useCurrentCustomRole(role);
  const roleName = roleDisplayName(role, customRole);
  const adminAccess = Boolean(isAdmin) || role === "admin";
  const canViewPGSRegister =
    adminAccess || effectivePermissions(getPermissionsForRole(role), customRole).canViewPGSRegister;
  const navigationGroups = filterNavigationForRole(
    getNavigationGroups(adminAccess, canViewPGSRegister, adminAccess || role === "supervisor"),
    customRole
  );
  const isActive = (item: NavigationItem) => isNavigationItemActive(item, location.pathname, location.search);
  const directShortcuts = navigationGroups
    .find((g) => g.id === "planning")
    ?.items.filter((i) => i.id === "productie" || i.id === "kalender") ?? [];


  const MobileNav = () => (
    <div className="flex flex-col p-2">
      {userEmail && (
        <div className="flex items-center gap-3 p-3 mb-2 rounded-lg bg-muted/50">
          <div className="p-2 rounded-full bg-primary/10">
            <User className="h-4 w-4 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{userEmail}</p>
            <p className="text-xs text-muted-foreground">
              {roleName}
            </p>
          </div>
        </div>
      )}

      <nav className="flex flex-col gap-1" aria-label="Hoofdmenu">
        <div className="grid grid-cols-2 gap-2 px-2 pb-3">
          <Link to={HOME_ITEM.path} onClick={closeMobileMenu} aria-current={isActive(HOME_ITEM) ? "page" : undefined}>
            <Button variant={isActive(HOME_ITEM) ? "secondary" : "outline"} className="w-full gap-2">
              <HOME_ITEM.icon className="h-4 w-4" /> {HOME_ITEM.label}
            </Button>
          </Link>
          <Button variant="outline" className="w-full gap-2" onClick={() => { openCommandPalette(); closeMobileMenu(); }}>
            <Search className="h-4 w-4" /> Zoeken
          </Button>
        </div>
        {navigationGroups.map((group) => (
          <div key={group.id}>
            <p className="text-xs font-medium text-muted-foreground px-3 py-2 uppercase tracking-wider">{group.label}</p>
            {groupBySection(group.items).flatMap((section) => [
              section.title ? (
                <p key={`sectie-${section.title}`} className="px-4 pt-2 pb-1 text-xs text-muted-foreground">{section.title}</p>
              ) : null,
              ...section.items.map((item) => (
              <Link key={item.path} to={item.path} onClick={closeMobileMenu} aria-current={isActive(item) ? "page" : undefined}>
                <Button
                  variant="ghost"
                  size="lg"
                  className={cn(
                    "w-full justify-start text-base h-11 gap-3 rounded-lg transition-colors duration-150",
                    isActive(item)
                      ? "bg-sol-blue/10 text-sol-blue font-semibold dark:bg-sol-sky/15 dark:text-sol-sky"
                      : "text-foreground hover:bg-muted/70"
                  )}
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </Button>
              </Link>
              )),
            ])}
          </div>
        ))}
      </nav>

      <div className="mt-auto pt-4 border-t mt-4">
        <Button
          variant="ghost"
          size="lg"
          onClick={() => { handleLogout(); closeMobileMenu(); }}
          className="w-full justify-start text-base h-12 text-destructive hover:text-destructive hover:bg-destructive/10"
        >
          <LogOut className="h-4 w-4 mr-2" />
          Uitloggen
        </Button>
      </div>
      <div className="px-3 py-3 border-t text-center">
        <span className="text-xs text-muted-foreground font-medium">SOL Planner · SOL Group</span>
      </div>
    </div>
  );

  return (
    <header className="sticky top-0 z-50 w-full sol-header-surface text-white shadow-[0_2px_10px_rgba(0,43,79,0.18)]">
      <div className={cn("container h-14 sm:h-[3.75rem]", layoutWidth === "full" && "max-w-none", "flex items-center justify-between gap-2 overflow-x-hidden")}>
        {/* Left side - Official SOLGROUP corporate wordmark + Planner product lockup */}
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/"
            className="group flex items-center gap-2.5 rounded-md py-1 pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sol-sky focus-visible:ring-offset-2 focus-visible:ring-offset-sol-blue"
          >
            <img
              src={solGroupWhiteLogo}
              alt="SOL Group — a breath of life"
              className="h-7 sm:h-8 w-auto select-none transition-opacity duration-150 group-hover:opacity-90"
            />
            <span className="h-5 w-px bg-white/25" aria-hidden="true" />
            <div className="flex items-center gap-2">
              <span className="text-sm sm:text-base font-bold font-display text-white tracking-tight">
                Planner
              </span>
              <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-medium text-white/95">
                <span
                  className={cn("h-1.5 w-1.5 rounded-full", HEADER_ROLE_DOT[role] || HEADER_ROLE_DOT.user)}
                  aria-hidden="true"
                />
                {roleName}
              </span>
            </div>
          </Link>
        </div>


        {/* Desktop navigation: Vandaag + 1-click operational shortcuts + group dropdowns */}
        {!isMobile && (
          <nav className="hidden md:flex items-center gap-0.5 lg:gap-1" aria-label="Hoofdmenu">
            <Link to={HOME_ITEM.path} aria-current={isActive(HOME_ITEM) ? "page" : undefined}>
              <Button
                variant="ghost"
                size="sm"
                className={cn(
                  "h-9 gap-1.5 px-2.5 lg:px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150",
                  isActive(HOME_ITEM)
                    ? "bg-white/16 text-white font-semibold ring-1 ring-white/20 hover:bg-white/20 hover:text-white"
                    : "text-white/80 hover:bg-white/10 hover:text-white"
                )}
              >
                <HOME_ITEM.icon className="h-4 w-4" aria-hidden="true" />
                <span>{HOME_ITEM.label}</span>
              </Button>
            </Link>
            {directShortcuts.map((shortcut) => (
              <Link
                key={`direct-${shortcut.id}`}
                to={shortcut.path}
                aria-current={isActive(shortcut) ? "page" : undefined}
                className="hidden xl:inline-flex"
              >
                <Button
                  variant="ghost"
                  size="sm"
                  className={cn(
                    "h-9 gap-1.5 px-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-150",
                    isActive(shortcut)
                      ? "bg-white/16 text-white font-semibold ring-1 ring-white/20 hover:bg-white/20 hover:text-white"
                      : "text-white/80 hover:bg-white/10 hover:text-white"
                  )}
                >
                  <shortcut.icon className="h-4 w-4" aria-hidden="true" />
                  <span>{shortcut.label}</span>
                </Button>
              </Link>
            ))}
            {directShortcuts.length > 0 && (
              <span className="hidden xl:inline-block h-4 w-px bg-white/20 mx-1" aria-hidden="true" />
            )}
            {navigationGroups.map((group) => {
              const groupActive = group.items.some(isActive);
              return (
                <DropdownMenu key={group.id}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="sm"
                      className={cn(
                        "h-9 gap-1.5 px-3 text-sm font-medium whitespace-nowrap transition-colors duration-150",
                        groupActive
                          ? "bg-white/16 text-white font-semibold ring-1 ring-white/20 hover:bg-white/20 hover:text-white"
                          : "text-white/80 hover:bg-white/10 hover:text-white"
                      )}
                    >
                      <group.icon className="h-4 w-4" aria-hidden="true" />
                      <span>{group.label}</span>
                      <ChevronDown className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-60">
                    <DropdownMenuLabel className="text-xs uppercase tracking-wider text-muted-foreground">{group.label}</DropdownMenuLabel>
                    {groupBySection(group.items).flatMap((section) => [
                      section.title ? (
                        <DropdownMenuLabel key={`sectie-${section.title}`} className="pt-2 pb-0.5 text-xs font-normal text-muted-foreground">
                          {section.title}
                        </DropdownMenuLabel>
                      ) : null,
                      ...section.items.map((item) => (
                      <DropdownMenuItem key={item.path} asChild>
                        <Link
                          to={item.path}
                          aria-current={isActive(item) ? "page" : undefined}
                          className={cn("flex items-center gap-2 cursor-pointer", isActive(item) && "text-primary font-semibold")}
                        >
                          <item.icon className="h-4 w-4" />
                          {item.label}
                        </Link>
                      </DropdownMenuItem>
                      )),
                    ])}
                  </DropdownMenuContent>
                </DropdownMenu>
              );
            })}
          </nav>
        )}

        {/* Right side - Actions */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!isMobile && (
            <Button
              variant="ghost"
              size="sm"
              className="hidden md:flex items-center gap-2 h-8 px-2.5 border border-white/20 bg-white/10 text-white/90 hover:bg-white/16 hover:text-white transition-colors duration-150"
              onClick={openCommandPalette}
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="text-xs">Zoeken</span>
              <kbd className="pointer-events-none ml-1 hidden lg:inline-flex h-5 select-none items-center gap-0.5 rounded border border-white/25 bg-white/10 px-1.5 font-mono text-[11px] font-medium text-white/90">
                {isMacPlatform() ? "⌘K" : "Ctrl K"}
              </kbd>
            </Button>
          )}

          {!isMobile && (
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-white/80 hover:bg-white/12 hover:text-white transition-colors duration-150"
                  aria-label="Hulp, sneltoetsen en begrippen"
                  title="Hulp & sneltoetsen"
                >
                  <HelpCircle className="h-4 w-4" aria-hidden="true" />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 space-y-3 text-xs">
                <div>
                  <p className="font-semibold text-foreground text-sm">Sneltoetsen</p>
                  <dl className="mt-1.5 space-y-1 text-muted-foreground">
                    <div className="flex justify-between">
                      <dt>Snel zoeken / navigeren</dt>
                      <dd className="font-mono text-foreground">{isMacPlatform() ? "⌘K" : "Ctrl K"}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Vorige / volgende dag (Vandaag)</dt>
                      <dd className="font-mono text-foreground">← / →</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt>Naar vandaag · Dag / Week · Scherm</dt>
                      <dd className="font-mono text-foreground">T · D / W · F</dd>
                    </div>
                  </dl>
                </div>
                <div className="border-t border-border pt-2.5">
                  <p className="font-semibold text-foreground text-sm">Begrippen</p>
                  <ul className="mt-1.5 space-y-1 text-muted-foreground">
                    <li><strong className="text-foreground">wd:</strong> werkdag (doorlooptijd vóór levering)</li>
                    <li><strong className="text-foreground">act. vrd:</strong> actuele vrije voorraad per vestiging</li>
                    <li><strong className="text-foreground">Vulrek ×16 / ×60:</strong> vaste vulbatch (50L/10L/5L per 16, 2L 300 bar per 60)</li>
                    <li><strong className="text-foreground">Rit Tilburg:</strong> vaste 300-bar levering op woensdag en vrijdag</li>
                  </ul>
                </div>
              </PopoverContent>
            </Popover>
          )}
          <ThemeToggle variant="header" />
          <NotificationBell />

          {/* Desktop user account dropdown & logout */}
          {!isMobile && (
            userEmail ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-9 gap-2 px-2 text-white hover:bg-white/12 hover:text-white shrink-0 transition-colors duration-150"
                    aria-label="Accountmenu"
                  >
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/25 bg-white/15 text-white text-xs font-bold uppercase shrink-0">
                      {userEmail.charAt(0)}
                    </span>
                    <span className="hidden xl:inline max-w-[140px] truncate text-xs font-medium text-white/90">
                      {userEmail.split("@")[0]}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 text-white/75" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-60">
                  <DropdownMenuLabel className="font-normal space-y-1">
                    <p className="text-xs font-semibold text-foreground truncate">{userEmail}</p>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={`text-[11px] py-0 ${ROLE_COLORS[role] || ROLE_COLORS.user}`}
                      >
                        {roleName}
                      </Badge>
                    </div>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={toggleLayoutWidth} className="cursor-pointer">
                    {layoutWidth === "full" ? (
                      <Minimize2 className="h-4 w-4 mr-2" />
                    ) : (
                      <Maximize2 className="h-4 w-4 mr-2" />
                    )}
                    {layoutWidth === "full" ? "Normale paginabreedte" : "Volledige paginabreedte"}
                  </DropdownMenuItem>
                  {adminAccess && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem asChild className="cursor-pointer">
                        <Link to="/admin?tab=employees">
                          <Users className="h-4 w-4 mr-2" />
                          Gebruikers &amp; Accounts
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild className="cursor-pointer">
                        <Link to="/rollen?tab=toewijzen">
                          <KeyRound className="h-4 w-4 mr-2" />
                          Rollen &amp; Rechten
                        </Link>
                      </DropdownMenuItem>
                    </>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={handleLogout}
                    className="text-destructive focus:text-destructive cursor-pointer"
                  >
                    <LogOut className="h-4 w-4 mr-2" />
                    Uitloggen
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleLogout}
                aria-label="Uitloggen"
                className="text-white/90 hover:bg-white/12 hover:text-white shrink-0"
              >
                <LogOut className="h-4 w-4 mr-2" />
                <span className="hidden xl:inline">Uitloggen</span>
              </Button>
            )
          )}

          {/* Mobile menu */}
          {isMobile && (
            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="sm" className="text-white hover:bg-white/12 hover:text-white p-2" aria-label="Open navigatiemenu">
                  <Menu className="h-5 w-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[290px] p-0 flex flex-col">
                <SheetHeader className="p-4 sol-header-surface text-white border-b border-white/15">
                  <div className="flex items-center gap-2.5">
                    <img src={solGroupWhiteLogo} alt="SOL Group" className="h-6 w-auto" />
                    <span className="h-4 w-px bg-white/25" aria-hidden="true" />
                    <SheetTitle className="text-left text-sm font-semibold text-white">
                      Planner
                    </SheetTitle>
                  </div>
                </SheetHeader>
                <div className="h-[3px] w-full sol-accent-bar shrink-0" aria-hidden="true" />
                <div className="flex-1 overflow-y-auto">
                  <MobileNav />
                </div>
              </SheetContent>
            </Sheet>
          )}
        </div>
      </div>
      {/* SOL Group signature 3-color hairline: Blue -> Sky -> Coral */}
      <div className="h-[3px] w-full sol-accent-bar" aria-hidden="true" />
    </header>
  );
}
