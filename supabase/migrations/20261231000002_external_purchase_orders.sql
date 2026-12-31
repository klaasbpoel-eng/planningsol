-- External purchase orders (e.g. Italy 8-12 week lead time) so ordered/in-transit
-- stock is tracked and factored into the Bestellijst extern coverage calculation.
CREATE TABLE IF NOT EXISTS public.external_purchase_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_key text NOT NULL,
  product text NOT NULL,
  package_type text NOT NULL DEFAULT '',
  location text NOT NULL CHECK (location IN ('Emmen', 'Tilburg')),
  capacity_liters numeric NOT NULL DEFAULT 0,
  is_bundle boolean NOT NULL DEFAULT false,
  quantity integer NOT NULL CHECK (quantity > 0),
  supplier text NOT NULL DEFAULT 'SOL Italië',
  order_reference text,
  ordered_at date NOT NULL DEFAULT CURRENT_DATE,
  expected_delivery_date date,
  status text NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered', 'received', 'cancelled')),
  received_at timestamptz,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_external_purchase_orders_open
  ON public.external_purchase_orders (item_key, expected_delivery_date)
  WHERE status = 'ordered';

CREATE INDEX IF NOT EXISTS idx_external_purchase_orders_created_desc
  ON public.external_purchase_orders (created_at DESC);

ALTER TABLE public.external_purchase_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Read external purchase orders" ON public.external_purchase_orders;
CREATE POLICY "Read external purchase orders"
  ON public.external_purchase_orders
  FOR SELECT
  TO authenticated
  USING (has_elevated_role((SELECT auth.uid())) OR is_admin());

DROP POLICY IF EXISTS "Insert external purchase orders" ON public.external_purchase_orders;
CREATE POLICY "Insert external purchase orders"
  ON public.external_purchase_orders
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (created_by IS NULL OR created_by = (SELECT auth.uid()))
    AND (has_elevated_role((SELECT auth.uid())) OR is_admin())
  );

DROP POLICY IF EXISTS "Update external purchase orders" ON public.external_purchase_orders;
CREATE POLICY "Update external purchase orders"
  ON public.external_purchase_orders
  FOR UPDATE
  TO authenticated
  USING (has_elevated_role((SELECT auth.uid())) OR is_admin())
  WITH CHECK (has_elevated_role((SELECT auth.uid())) OR is_admin());

DROP POLICY IF EXISTS "Delete external purchase orders" ON public.external_purchase_orders;
CREATE POLICY "Delete external purchase orders"
  ON public.external_purchase_orders
  FOR DELETE
  TO authenticated
  USING (is_admin() OR (created_by = (SELECT auth.uid()) AND has_elevated_role((SELECT auth.uid()))));

REVOKE ALL ON TABLE public.external_purchase_orders FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.external_purchase_orders TO authenticated, service_role;
