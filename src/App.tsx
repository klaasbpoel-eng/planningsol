import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import Index from "./pages/Index";
import CalendarPage from "./pages/CalendarPage";
import ProductionPlanningPage from "./pages/ProductionPlanningPage";
import InternalOrdersPage from "./pages/InternalOrdersPage";
import NotFound from "./pages/NotFound";
import ToolboxPage from "./pages/ToolboxPage";
import DashboardPage from "./pages/DashboardPage";
import { BarcodeGenerator } from "@/components/barcode/BarcodeGenerator";
import VrijgavesPage from "./pages/VrijgavesPage";
import SafetyStoragePage from "./pages/SafetyStoragePage";
import { CommandPalette } from "@/components/command-palette";
import SqlSyncTasksPage from "./pages/SqlSyncTasksPage";
import AdminPage from "./pages/AdminPage";
import RamsesCorrectionsPage from "./pages/RamsesCorrectionsPage";
import RolesPage from "./pages/RolesPage";
import OrderPickingPage from "./pages/OrderPickingPage";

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
            <CommandPalette />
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
              <Route path="/admin" element={<AdminPage />} />
              {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
              <Route path="*" element={<NotFound />} />
            </Routes>
          </BrowserRouter>
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
