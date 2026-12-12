import "@/test/access/browserStubs";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const rpcMock = vi.hoisted(() => vi.fn());

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    rpc: rpcMock,
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
    }),
    auth: {
      getSession: async () => ({ data: { session: null } }),
    },
  },
}));

vi.mock("@/lib/customRoleStore", () => ({
  loadCustomRoleConfig: async () => ({
    roles: [
      {
        id: "rol-planner",
        name: "Vulplanner",
        description: "",
        baseRole: "operator",
        disabledPermissions: [],
        hiddenMenuItems: [],
      },
    ],
    assignments: {},
  }),
  saveRoleAssignments: vi.fn(async () => {}),
}));

import { CreateAccountDialog } from "./CreateAccountDialog";

describe("CreateAccountDialog — directe accountcreatie voor beheerders", () => {
  beforeEach(() => {
    rpcMock.mockReset();
    rpcMock.mockResolvedValue({
      data: {
        user_id: "u-new-123",
        profile_id: "p-new-123",
        email: "piet@solnederland.nl",
        needs_confirmation: false,
      },
      error: null,
    });
  });

  it("maakt via admin_create_user_account direct een geactiveerd gebruikersaccount aan en toont de inloggegevens", async () => {
    const onCreated = vi.fn();
    render(
      <CreateAccountDialog
        open={true}
        onOpenChange={() => {}}
        employee={null}
        unlinkedEmployees={[
          {
            id: "prof-cor",
            full_name: "Cor Klasens",
            email: "cor@solnederland.nl",
            production_location: "sol_emmen",
          },
        ]}
        onCreated={onCreated}
      />
    );

    fireEvent.change(await screen.findByLabelText(/^Naam/i), {
      target: { value: "Piet de Vries" },
    });
    fireEvent.change(screen.getByLabelText(/E-mail/i), {
      target: { value: "piet@solnederland.nl" },
    });
    fireEvent.change(screen.getByLabelText(/Startwachtwoord/i), {
      target: { value: "WelkomBijSol2026" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Account aanmaken/i }));

    await waitFor(() => expect(rpcMock).toHaveBeenCalledTimes(1));
    expect(rpcMock).toHaveBeenCalledWith(
      "admin_create_user_account",
      expect.objectContaining({
        p_email: "piet@solnederland.nl",
        p_password: "WelkomBijSol2026",
        p_full_name: "Piet de Vries",
        p_role: "user",
      })
    );
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Gebruikersaccount aangemaakt/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Inloggegevens")).toHaveTextContent("piet@solnederland.nl");
    expect(screen.getByLabelText("Inloggegevens")).toHaveTextContent("WelkomBijSol2026");
  });
});
