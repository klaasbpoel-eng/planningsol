import { Navigate, useLocation, useSearchParams } from "react-router-dom";
import { AuthForm } from "@/components/auth/AuthForm";
import { useAuth } from "@/components/auth/AuthProvider";
import { BrandedLoader } from "@/components/ui/branded-loader";
import { PageTransition } from "@/components/ui/page-transition";
import { sanitizeRedirectPath } from "@/lib/authRedirect";

const LoginPage = () => {
  const { user, loading, isPasswordRecovery } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  if (loading) {
    return <BrandedLoader />;
  }

  if (isPasswordRecovery) {
    return <Navigate to="/reset-password" replace />;
  }

  if (user) {
    const stateFrom = (location.state as { from?: string } | null)?.from;
    const nextParam = searchParams.get("next");
    const destination = sanitizeRedirectPath(stateFrom ?? nextParam, "/");
    return <Navigate to={destination} replace />;
  }

  return (
    <PageTransition>
      <AuthForm />
    </PageTransition>
  );
};

export default LoginPage;
