import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { ExternalPurchaseOrderRecord } from "@/lib/externalOrderList";

export const EXTERNAL_PURCHASE_ORDERS_KEY = ["external-purchase-orders"] as const;

export interface CreateExternalOrderInput {
  item_key: string;
  product: string;
  package_type: string;
  location: "Emmen" | "Tilburg";
  capacity_liters: number;
  is_bundle: boolean;
  quantity: number;
  supplier: string;
  order_reference?: string | null;
  ordered_at?: string;
  expected_delivery_date?: string | null;
  notes?: string | null;
}

export function useExternalPurchaseOrders() {
  const queryClient = useQueryClient();

  const query = useQuery<ExternalPurchaseOrderRecord[]>({
    queryKey: EXTERNAL_PURCHASE_ORDERS_KEY,
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("external_purchase_orders")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as ExternalPurchaseOrderRecord[];
    },
  });

  const createOrders = useMutation({
    mutationFn: async (rows: CreateExternalOrderInput[]) => {
      if (rows.length === 0) return [];
      const {
        data: { user },
      } = await supabase.auth.getUser();
      const payload = rows.map((row) => ({
        ...row,
        status: "ordered",
        created_by: user?.id ?? null,
      }));
      const { data, error } = await (supabase as any)
        .from("external_purchase_orders")
        .insert(payload)
        .select("*");
      if (error) throw error;
      return (data ?? []) as ExternalPurchaseOrderRecord[];
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: EXTERNAL_PURCHASE_ORDERS_KEY });
    },
  });

  const markReceived = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from("external_purchase_orders")
        .update({
          status: "received",
          received_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: EXTERNAL_PURCHASE_ORDERS_KEY });
    },
  });

  const cancelOrder = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any)
        .from("external_purchase_orders")
        .update({
          status: "cancelled",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: EXTERNAL_PURCHASE_ORDERS_KEY });
    },
  });

  return {
    orders: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    createOrders,
    markReceived,
    cancelOrder,
  };
}
