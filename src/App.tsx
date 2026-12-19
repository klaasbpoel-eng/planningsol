import { lazy, Suspense } from "react";
import { MotionConfig } from "framer-motion";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { BrandedLoader } from "@/components/ui/branded-loader";
import { CommandPalette } from "@/components/command-palette";
import Index from "./pages/Index";

// Lazy-load secondary routes so initial page load only downloads the core bundle (~80% smaller initial JS)
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const CalendarPage = lazy(() => import("./pages/CalendarPage"));
const ProductionPlanningPage = lazy(() => import("./pages/ProductionPlanningPage"));
const InternalOrdersPage = lazy(() => import("./pages/InternalOrdersPage"));
const ToolboxPage = lazy(() => import("./pages/ToolboxPage"));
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
    <MotionConfig reducedMotion="user">
      <QueryClientProvider client={queryClient}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter>
              <CommandPalette />
              <Suspense fallback={<BrandedLoader />}>
                <Routes>
                  <Route path="/" element={<Index />} />
                  <Route path="/verlof" element={<DashboardPage />} />
                  <Route path="/kalender" element={<CalendarPage />} />
                  <Route path="/productie" element={<ProductionPlanningPage />} />
                  <Route path="/interne-bestellingen" element={<InternalOrdersPage />} />
                  <Route path="/toolbox" element={<ToolboxPage />} />
                  <Route path="/barcode" element={<BarcodeGenerator />} />
                  <Route path="/vrijgaves" element={<VrijgavesPage />} />
                  <Route path="/dagoverzicht" element={<Navigate to="/" replace />} />
                  <Route path="/pgs-register" element={<SafetyStoragePage />} />
                  <Route path="/sync-instellingen" element={<SqlSyncTasksPage />} />
                  <Route path="/ramses-correcties" element={<RamsesCorrectionsPage />} />
                  <Route path="/orderpicken" element={<OrderPickingPage />} />
                  <Route path="/rollen" element={<RolesPage />} />
                  <Route path="/technisch-beheer" element={<TechnicalAdminPage />} />
                  <Route path="/admin" element={<AdminPage />} />
                  {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </BrowserRouter>
          </TooltipProvider>
        </ThemeProvider>
      </QueryClientProvider>
    </MotionConfig>
  </ErrorBoundary>
);

export default App;
