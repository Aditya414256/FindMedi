-- =============================================================================
-- FindMedicine — Allow Store Owners to View Order Prescriptions
-- =============================================================================

DROP POLICY IF EXISTS "Store owners can view order prescriptions" ON storage.objects;
CREATE POLICY "Store owners can view order prescriptions"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'prescriptions'
    AND EXISTS (
      SELECT 1
      FROM public.orders o
      JOIN public.stores s ON s.id = o.store_id
      WHERE o.prescription_path = storage.objects.name
        AND s.owner_id = auth.uid()
    )
  );
