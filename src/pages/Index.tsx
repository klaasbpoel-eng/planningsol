import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CalendarDays } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageLayout } from "@/components/layout/PageLayout";
import { DailyOverview } from "@/components/dashboard/DailyOverview";

const Index = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    if (searchParams.get("view") === "admin") navigate("/admin", { replace: true });
  }, [navigate, searchParams]);

  return (
    <ProtectedRoute>
      {({ user, role, isAdmin, permissions, productionLocation }) => (
        <PageLayout
          userEmail={user.email}
          role={role}
          isAdmin={isAdmin}
          onSwitchView={() => navigate("/admin")}
          title="Vandaag"
          description="Taken, orders, vulprioriteit en verlof per dag of week."
          titleIcon={<CalendarDays className="h-8 w-8" />}
        >
          <DailyOverview
            userId={user.id}
            isAdmin={isAdmin}
            permissions={permissions}
            productionLocation={productionLocation}
          />
        </PageLayout>
      )}
    </ProtectedRoute>
  );
};

export default Index;
