const prefetched = new Set<string>();

const ROUTE_LOADERS: Record<string, () => Promise<unknown>> = {
  "/verlof": () => import("@/pages/DashboardPage"),
  "/kalender": () => import("@/pages/CalendarPage"),
  "/productie": () => import("@/pages/ProductionPlanningPage"),
  "/interne-bestellingen": () => import("@/pages/InternalOrdersPage"),
  "/toolbox": () => import("@/pages/ToolboxPage"),
  "/weekaftrap": () => import("@/pages/WeeklyKickoffPage"),
  "/cilindercontrole": () => import("@/pages/EquipmentChecklistPage"),
  "/barcode": () => import("@/components/barcode/BarcodeGenerator"),
  "/vrijgaves": () => import("@/pages/VrijgavesPage"),
  "/pgs-register": () => import("@/pages/SafetyStoragePage"),
  "/sync-instellingen": () => import("@/pages/SqlSyncTasksPage"),
  "/ramses-correcties": () => import("@/pages/RamsesCorrectionsPage"),
  "/orderpicken": () => import("@/pages/OrderPickingPage"),
  "/jaartelling": () => import("@/pages/InventoryCountPage"),
  "/rollen": () => import("@/pages/RolesPage"),
  "/technisch-beheer": () => import("@/pages/TechnicalAdminPage"),
  "/admin": () => import("@/pages/AdminPage"),
};

/** Preloads a lazy route chunk once on hover/focus so clicking a navigation link renders immediately. */
export function prefetchRoute(path: string): void {
  const basePath = path.split("?")[0];
  if (!basePath || prefetched.has(basePath)) return;
  const loader = ROUTE_LOADERS[basePath];
  if (!loader) return;
  prefetched.add(basePath);
  void loader().catch(() => {
    prefetched.delete(basePath);
  });
}
