import { lazy, Suspense, useEffect, useState } from "react";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { BrandedLoader } from "@/components/ui/branded-loader";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { OPEN_COMMAND_PALETTE_EVENT } from "@/lib/command-palette";
import Index from "./pages/Index";

const CommandPalette = lazy(() =>
  import("@/components/command-palette").then((m) => ({ default: m.CommandPalette }))
);

function LazyCommandPalette() {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const activate = () => setMounted(true);
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setMounted(true);
        requestAnimationFrame(() => {
          document.dispatchEvent(new CustomEvent(OPEN_COMMAND_PALETTE_EVENT));
        });
      }
    };
    document.addEventListener(OPEN_COMMAND_PALETTE_EVENT, activate);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, activate);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  if (!mounted) return null;
  return (
    <Suspense fallback={null}>
      <CommandPalette />
    </Suspense>
  );
}

// Lazy-load secondary routes so initial page load only downloads the core bundle (~80% smaller initial JS)
const LoginPage = lazy(() => import("./pages/LoginPage"));
const ResetPasswordPage = lazy(() => import("./pages/ResetPasswordPage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const CalendarPage = lazy(() => import("./pages/CalendarPage"));
const ProductionPlanningPage = lazy(() => import("./pages/ProductionPlanningPage"));
const InternalOrdersPage = lazy(() => import("./pages/InternalOrdersPage"));
const ToolboxPage = lazy(() => import("./pages/ToolboxPage"));
const WeeklyKickoffPage = lazy(() => import("./pages/WeeklyKickoffPage"));
const EquipmentChecklistPage = lazy(() => import("./pages/EquipmentChecklistPage"));
const BarcodeGenerator = lazy(() =>
  import("@/components/barcode/BarcodeGenerator").then((m) => ({ default: m.BarcodeGenerator }))
);
const VrijgavesPage = lazy(() => import("./pages/VrijgavesPage"));
const SafetyStoragePage = lazy(() => import("./pages/SafetyStoragePage"));
const SqlSyncTasksPage = lazy(() => import("./pages/SqlSyncTasksPage"));
const AdminPage = lazy(() => import("./pages/AdminPage"));
const RamsesCorrectionsPage = lazy(() => import("./pages/RamsesCorrectionsPage"));
const RolesPage = lazy(() => import("./pages/RolesPage"));
const TechnicalAdminPage = lazy(() => import("./pages/TechnicalAdminPage"));
const OrderPickingPage = lazy(() => import("./pages/OrderPickingPage"));
const InventoryCountPage = lazy(() => import("./pages/InventoryCountPage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000,
      gcTime: 30 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <AuthProvider>
              <LazyCommandPalette />
              <Suspense fallback={<BrandedLoader />}>
                <Routes>
                  {/* Public auth routes */}
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />

                  {/* Protected routes (require login + approval) */}
                  <Route path="/" element={<Index />} />
                  <Route path="/verlof" element={<DashboardPage />} />
                  <Route path="/kalender" element={<CalendarPage />} />
                  <Route path="/productie" element={<ProductionPlanningPage />} />
                  <Route path="/interne-bestellingen" element={<InternalOrdersPage />} />
                  <Route path="/toolbox" element={<ToolboxPage />} />
                  <Route path="/weekaftrap" element={<WeeklyKickoffPage />} />
                  <Route path="/cilindercontrole" element={<EquipmentChecklistPage />} />
                  <Route path="/barcode" element={<BarcodeGenerator />} />
                  <Route path="/vrijgaves" element={<VrijgavesPage />} />
                  <Route path="/dagoverzicht" element={<Navigate to="/" replace />} />
                  <Route path="/pgs-register" element={<SafetyStoragePage />} />
                  <Route path="/sync-instellingen" element={<SqlSyncTasksPage />} />
                  <Route path="/ramses-correcties" element={<RamsesCorrectionsPage />} />
                  <Route path="/orderpicken" element={<OrderPickingPage />} />
                  <Route path="/jaartelling" element={<InventoryCountPage />} />
                  <Route path="/rollen" element={<RolesPage />} />
                  <Route path="/technisch-beheer" element={<TechnicalAdminPage />} />
                  <Route path="/admin" element={<AdminPage />} />
                  {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </AuthProvider>
          </BrowserRouter>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
