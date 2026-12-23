import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { getPermissionsForRole, type AppRole } from "@/hooks/useUserPermissions";

const state = vi.hoisted(() => ({
  user: null as User | null,
  loading: false,
  isPasswordRecovery: false,
  role: "operator" as AppRole,
  permsLoading: false,
  isApproved: true as boolean | null,
  approvalLoading: false,
}));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({
    session: null,
    user: state.user,
    loading: state.loading,
    isPasswordRecovery: state.isPasswordRecovery,
    clearPasswordRecovery: vi.fn(),
    signOut: vi.fn(),
  }),
}));

vi.mock("@/hooks/useUserPermissions", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/hooks/useUserPermissions")>();
  return {
    ...actual,
    useUserPermissions: () => ({
      role: state.role,
      customRole: null,
      permissions: getPermissionsForRole(state.role),
      loading: state.permsLoading,
      isAdmin: state.role === "admin",
      productionLocation: null,
      canViewAllLocations: true,
    }),
  };
});

vi.mock("@/hooks/useApprovalStatus", () => ({
  useApprovalStatus: () => ({
    isApproved: state.isApproved,
    loading: state.approvalLoading,
  }),
}));

vi.mock("@/components/auth/PendingApproval", () => ({
  PendingApproval: () => <div>Wachten op goedkeuring</div>,
}));

vi.mock("@/components/ui/branded-loader", () => ({
  BrandedLoader: () => <div>Laden...</div>,
}));

import { ProtectedRoute } from "./ProtectedRoute";

function LoginProbe() {
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from ?? "";
  return <div data-testid="login-page">Login from:{from}</div>;
}

function renderProtected(
  initialEntry: string,
  allowedRoles?: AppRole[],
  requireApproval?: boolean,
) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/login" element={<LoginProbe />} />
        <Route path="/reset-password" element={<div>Reset wachtwoord</div>} />
        <Route path="/" element={<div>Startpagina</div>} />
        <Route
          path="/productie"
          element={
            <ProtectedRoute allowedRoles={allowedRoles} requireApproval={requireApproval}>
              {({ user, role }) => (
                <div>
                  Beschermd:{user.email}:{role}
                </div>
              )}
            </ProtectedRoute>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ProtectedRoute", () => {
  beforeEach(() => {
    state.user = { id: "u1", email: "user@sol.nl" } as User;
    state.loading = false;
    state.isPasswordRecovery = false;
    state.role = "operator";
    state.permsLoading = false;
    state.isApproved = true;
    state.approvalLoading = false;
  });

  it("redirects unauthenticated users to /login and preserves the destination", () => {
    state.user = null;
    renderProtected("/productie?tab=vulplanning");
    expect(screen.getByTestId("login-page")).toHaveTextContent(
      "Login from:/productie?tab=vulplanning",
    );
  });

  it("blocks unapproved non-admin users with PendingApproval", () => {
    state.isApproved = false;
    state.role = "operator";
    renderProtected("/productie");
    expect(screen.getByText("Wachten op goedkeuring")).toBeInTheDocument();
    expect(screen.queryByText(/Beschermd:/)).not.toBeInTheDocument();
  });

  it("lets admins bypass approval check", () => {
    state.isApproved = false;
    state.role = "admin";
    renderProtected("/productie");
    expect(screen.getByText("Beschermd:user@sol.nl:admin")).toBeInTheDocument();
  });

  it("redirects password recovery sessions to /reset-password", () => {
    state.isPasswordRecovery = true;
    renderProtected("/productie");
    expect(screen.getByText("Reset wachtwoord")).toBeInTheDocument();
  });

  it("redirects approved users lacking an allowed role", () => {
    state.role = "operator";
    renderProtected("/productie", ["admin"]);
    expect(screen.getByText("Startpagina")).toBeInTheDocument();
  });

  it("renders children for approved users with an allowed role", () => {
    state.role = "supervisor";
    renderProtected("/productie", ["admin", "supervisor"]);
    expect(screen.getByText("Beschermd:user@sol.nl:supervisor")).toBeInTheDocument();
  });

  it("shows loader while auth or permissions are loading", () => {
    state.loading = true;
    renderProtected("/productie");
    expect(screen.getByText("Laden...")).toBeInTheDocument();
  });
});
