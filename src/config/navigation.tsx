import {
  BookOpen,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Database,
  Factory,
  FileSpreadsheet,
  FileUp,
  Home,
  Inbox,
  KeyRound,
  LayoutDashboard,
  ServerCog,
  ListChecks,
  Scale,
  ScanBarcode,
  Settings,
  Shield,
  ShieldCheck,
  ShieldAlert,
  Truck,
  PackageCheck,
  Users,
  CalendarRange,
  type LucideIcon,
} from "lucide-react";

export interface NavigationItem {
  id: string;
  path: string;
  label: string;
  shortLabel?: string;
  icon: LucideIcon;
  keywords: string[];
  /** Shown only to roles with canViewPGSRegister (admin & supervisor). */
  requiresPGSRegister?: boolean;
  /** Shown only to admin & supervisor roles. */
  requiresSupervisor?: boolean;
  /** Sub-heading inside a group (used by Beheer), identical in every menu. */
  section?: string;
}

export interface NavigationGroup {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Only shown to administrators. Access itself is still enforced by the page and the database. */
  adminOnly?: boolean;
  items: NavigationItem[];
}

/** Start page: today's tasks, orders and leave. */
export const HOME_ITEM: NavigationItem = {
  id: "vandaag",
  path: "/",
  label: "Vandaag",
  icon: Home,
  keywords: ["start", "home", "dagoverzicht", "dag", "taken", "overzicht"],
};

export const NAVIGATION_GROUPS: NavigationGroup[] = [
  {
    id: "planning",
    label: "Planning",
    icon: CalendarRange,
    items: [
      { id: "kalender", path: "/kalender", label: "Kalender", icon: CalendarDays, keywords: ["agenda", "planning", "datum"] },
      { id: "productie", path: "/productie", label: "Productie", icon: Factory, keywords: ["productie", "gas", "droogijs", "cilinders"] },
      { id: "orderpicken", path: "/orderpicken", label: "Orderpicken", icon: PackageCheck, keywords: ["picken", "orders", "chauffeur", "ramses", "picklijst", "klaarzetten"] },
      { id: "jaartelling", path: "/jaartelling", label: "Jaartelling", icon: ClipboardList, requiresSupervisor: true, keywords: ["telling", "jaartelling", "onbekend", "emmen", "cilinders", "eps", "droogijscontainer", "inventarisatie", "sticker"] },
      { id: "barcode", path: "/barcode", label: "Barcodegenerator", icon: ScanBarcode, keywords: ["scan", "label", "sticker", "barcode"] },
    ],
  },
  {
    id: "aanvragen",
    label: "Aanvragen",
    icon: Inbox,
    items: [
      { id: "verlof", path: "/verlof", label: "Verlof", icon: Clock, keywords: ["vrij", "vakantie", "afwezig", "verlof"] },
      { id: "bestellingen", path: "/interne-bestellingen", label: "Interne bestellingen", icon: Truck, keywords: ["order", "bestelling", "levering", "transport"] },
      { id: "vrijgaves", path: "/vrijgaves", label: "Vrijgaves", icon: FileUp, keywords: ["vrijgave", "goedkeuring"] },
    ],
  },
  {
    id: "veiligheid",
    label: "Veiligheid",
    icon: ShieldCheck,
    items: [
      { id: "pgs", path: "/pgs-register", label: "PGS-register & opslag", icon: ShieldAlert, keywords: ["pgs", "opslag", "gevaarlijke stoffen", "plattegrond", "kaart", "omgevingswet"] },
      { id: "omgevingsvergunning", path: "/pgs-register?tab=vergunning", label: "Omgevingsvergunning", icon: Scale, requiresPGSRegister: true, keywords: ["vergunning", "omgevingsvergunning", "gemeente", "omgevingsdienst", "voorraad", "adr", "limiet"] },
      { id: "toolbox", path: "/toolbox", label: "Toolbox", icon: BookOpen, keywords: ["veiligheid", "instructie", "training", "toolbox"] },
      { id: "weekaftrap", path: "/weekaftrap", label: "Weekaftrap", icon: ClipboardCheck, keywords: ["weekaftrap", "overleg", "dagstart", "iso", "gmp", "toolbox", "productieoverleg"] },
      { id: "cilindercontrole", path: "/cilindercontrole", label: "Cilindercontrole", icon: ClipboardCheck, keywords: ["re.sol.053.97.9", "controle", "checklist", "cilinders", "bundels", "afsluiters", "qc", "vrijgave"] },
    ],
  },
  {
    id: "beheer",
    label: "Beheer",
    icon: Shield,
    adminOnly: true,
    items: [
      { id: "admin-overview", path: "/admin?tab=overzicht", label: "Beheeroverzicht", shortLabel: "Overzicht", icon: LayoutDashboard, keywords: ["beheer", "overzicht", "openstaand", "actie", "start"] },
      { id: "admin-requests", path: "/admin?tab=requests", label: "Verlofaanvragen", icon: ListChecks, section: "Personeel", keywords: ["goedkeuren", "verlof", "aanvragen", "beheer"] },
      { id: "admin-calendar", path: "/admin?tab=calendar", label: "Teamkalender", icon: CalendarDays, section: "Personeel", keywords: ["team", "aanwezigheid", "kalender", "bezetting"] },
      { id: "admin-employees", path: "/admin?tab=employees", label: "Medewerkers", icon: Users, section: "Personeel", keywords: ["personeel", "gebruikers", "aanmeldingen", "toegang", "account"] },
      { id: "admin-roles", path: "/rollen", label: "Rollen", icon: KeyRound, section: "Personeel", keywords: ["rol", "rollen", "rechten", "toegang", "toewijzen"] },
      { id: "admin-tasks", path: "/admin?tab=tasks", label: "Taken", icon: ClipboardList, section: "Werk", keywords: ["taken", "todo", "beheer"] },
      { id: "admin-logbook", path: "/admin?tab=logbook", label: "Toolbox-logboek", icon: ClipboardCheck, section: "Werk", keywords: ["toolbox", "logboek", "voltooid"] },
      { id: "admin-ramses", path: "/ramses-correcties", label: "Ramses-correcties", icon: FileSpreadsheet, section: "Gegevens", keywords: ["ramses", "correcties", "correctie", "voorraad"] },
      { id: "admin-sync", path: "/sync-instellingen", label: "Synchronisatie", icon: Database, section: "Gegevens", keywords: ["sync", "sql", "koppeling", "import"] },
      { id: "admin-settings", path: "/admin?tab=settings", label: "Instellingen", icon: Settings, section: "Systeem", keywords: ["settings", "configuratie", "beheer", "verloftypes", "cilinders", "droogijs", "klanten"] },
      { id: "admin-technical", path: "/technisch-beheer", label: "Technisch beheer", icon: ServerCog, section: "Systeem", keywords: ["server", "herstel", "back-up", "backup", "database", "export", "directadmin", "publiceren"] },
    ],
  },
];

export const NAVIGATION_ITEMS: NavigationItem[] = [HOME_ITEM, ...NAVIGATION_GROUPS.flatMap((group) => group.items)];

/** Groups visible for the current user; admin-only groups, PGS-restricted and supervisor items are filtered by permission. */
export function getNavigationGroups(
  isAdmin: boolean,
  canViewPGSRegister = isAdmin,
  isSupervisorOrAdmin = isAdmin,
): NavigationGroup[] {
  return NAVIGATION_GROUPS
    .filter((group) => !group.adminOnly || isAdmin)
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          (!item.requiresPGSRegister || canViewPGSRegister) &&
          (!item.requiresSupervisor || isSupervisorOrAdmin),
      ),
    }));
}

export const ADMIN_DEFAULT_TAB = "overzicht";

/** Whether a menu item matches the current location, including `?tab=` destinations. */
export function isNavigationItemActive(item: Pick<NavigationItem, "path">, pathname: string, search = ""): boolean {
  const [itemPath, itemQuery] = item.path.split("?");
  if (itemPath !== pathname) return false;
  if (!itemQuery) {
    if (pathname === "/pgs-register" && new URLSearchParams(search).get("tab") === "vergunning") {
      return false;
    }
    return true;
  }
  const wantedTab = new URLSearchParams(itemQuery).get("tab");
  const currentTab = new URLSearchParams(search).get("tab") ?? (pathname === "/admin" ? ADMIN_DEFAULT_TAB : null);
  return wantedTab === currentTab;
}

/** Admin panel sections, derived from the Beheer group so sidebar and menus stay identical. */
export const ADMIN_SECTIONS = (NAVIGATION_GROUPS.find((group) => group.id === "beheer")?.items ?? []).map((item) => {
  const [path, query] = item.path.split("?");
  return { ...item, tab: path === "/admin" && query ? new URLSearchParams(query).get("tab") : null };
});

/** Production tabs that moved to the Veiligheid section, with their new destination. */
export const MOVED_PRODUCTION_TABS: Record<string, string> = {
  "pgs-register": "/pgs-register?tab=register",
  plattegrond: "/pgs-register?tab=plattegrond",
};

/** Paths (without query) that belong to Beheer and share the admin sidebar. */
export const ADMIN_PATHS = [...new Set(ADMIN_SECTIONS.map((item) => item.path.split("?")[0]))];

/** Group consecutive menu items by their section heading; items without a section come first, unlabelled. */
export function groupBySection<T extends Pick<NavigationItem, "section">>(items: T[]): { title: string | null; items: T[] }[] {
  const groups: { title: string | null; items: T[] }[] = [];
  for (const item of items) {
    const title = item.section ?? null;
    const last = groups[groups.length - 1];
    if (last && last.title === title) last.items.push(item);
    else groups.push({ title, items: [item] });
  }
  return groups;
}
