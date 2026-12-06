import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import { PageLayout } from "@/components/layout/PageLayout";
import { CalendarOverview } from "@/components/calendar/CalendarOverview";

const CalendarPage = () => (
  <ProtectedRoute>
    {({ user, role, isAdmin }) => (
      <PageLayout userEmail={user.email} role={role} isAdmin={isAdmin} className="flex flex-col">
        <CalendarOverview currentUser={user} />
      </PageLayout>
    )}
  </ProtectedRoute>
);

export default CalendarPage;
