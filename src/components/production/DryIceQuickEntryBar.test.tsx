import "@/test/access/browserStubs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DryIceQuickEntryBar } from "./DryIceQuickEntryBar";
import { InlineDryIceKgEditor } from "./InlineDryIceKgEditor";

const apiMocks = vi.hoisted(() => ({
  getByKey: vi.fn().mockResolvedValue(null),
  getProfileByUserId: vi.fn().mockResolvedValue({ id: "prof-1", production_location: "sol_emmen" }),
  getUserRole: vi.fn().mockResolvedValue({ role: "admin" }),
  createDryIceOrder: vi.fn().mockResolvedValue({ id: "order-new" }),
}));

vi.mock("@/lib/api", () => ({
  api: {
    appSettings: { getByKey: apiMocks.getByKey },
    profiles: { getByUserId: apiMocks.getProfileByUserId },
    userRoles: { get: apiMocks.getUserRole },
    dryIceOrders: { create: apiMocks.createDryIceOrder },
  },
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: "user-1" } } }),
    },
  },
}));

vi.mock("./CustomerSelect", () => ({
  CustomerSelect: ({ value }: { value: string }) => (
    <div data-testid="customer-select">{value || "none"}</div>
  ),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("DryIceQuickEntryBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    Object.defineProperty(window, "innerWidth", { value: 1280, writable: true });
  });

  it("allows 1-click quick customer selection, kg preset selection, and rapid save", async () => {
    const onCreated = vi.fn();
    render(
      <DryIceQuickEntryBar
        productTypes={[{ id: "pt-9", name: "Pellets 9mm" }]}
        packagingOptions={[]}
        orders={[
          {
            customer_id: "cust-sol",
            customer_name: "SOL",
            quantity_kg: 360,
            product_type_id: "pt-9",
            packaging_id: null,
            scheduled_date: "2026-12-17",
          },
        ]}
        onCreated={onCreated}
      />
    );

    await waitFor(() => {
      expect(apiMocks.getProfileByUserId).toHaveBeenCalled();
    });

    fireEvent.click(screen.getByRole("button", { name: /SOL/i }));
    fireEvent.click(screen.getByRole("button", { name: "200" }));
    fireEvent.click(screen.getByRole("button", { name: /Opslaan/i }));

    await waitFor(() => {
      expect(apiMocks.createDryIceOrder).toHaveBeenCalledTimes(1);
    });

    expect(apiMocks.createDryIceOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        customer_id: "cust-sol",
        customer_name: "SOL",
        quantity_kg: 200,
        product_type_id: "pt-9",
        status: "completed",
        location: "sol_emmen",
      })
    );
    expect(onCreated).toHaveBeenCalledTimes(1);
  });
});

describe("InlineDryIceKgEditor", () => {
  it("supports click-to-edit on desktop and Enter to save", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <InlineDryIceKgEditor
        orderId="ord-1"
        quantityKg={120}
        canEdit={true}
        onSaveQuantity={onSave}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /120 kg/i }));
    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "185,5" } });
    fireEvent.keyDown(input, { key: "Enter" });

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith("ord-1", 185.5);
    });
  });

  it("supports +5 quick adjustment on mobile layout", async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(
      <InlineDryIceKgEditor
        orderId="ord-2"
        quantityKg={200}
        canEdit={true}
        onSaveQuantity={onSave}
        compact={false}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "5 kg minder" }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith("ord-2", 195);
    });

    fireEvent.click(screen.getByRole("button", { name: "5 kg meer" }));
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith("ord-2", 205);
    });
  });
});
