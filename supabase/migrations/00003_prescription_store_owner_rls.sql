-- =============================================================================
-- FindMedicine — Allow Store Owners to View Order Prescriptions
-- =============================================================================

CREATE OR REPLACE FUNCTION public.can_view_prescription(object_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.orders o
    JOIN public.stores s ON s.id = o.store_id
    WHERE o.prescription_path = object_name
      AND s.owner_id = auth.uid()
  );
$$;

GRANT EXECUTE ON FUNCTION public.can_view_prescription(text) TO authenticated;

DROP POLICY IF EXISTS "Store owners can view order prescriptions" ON storage.objects;
CREATE POLICY "Store owners can view order prescriptions"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'prescriptions'
    AND public.can_view_prescription(name)
  );
