-- =============================================================================
-- FindMedicine — Debit Stock on Order Completion (instead of at order placement)
-- =============================================================================

-- 1. Update place_order: validate stock availability, but do NOT debit stock yet.
CREATE OR REPLACE FUNCTION public.place_order(
  p_store_id          uuid,
  p_fulfilment_type   text,
  p_items             jsonb,   -- [{"medicine_id": "uuid", "quantity": 1}, ...]
  p_delivery_address  text     DEFAULT NULL,
  p_delivery_pincode  text     DEFAULT NULL,
  p_prescription_path text     DEFAULT NULL
)
RETURNS jsonb AS $$
DECLARE
  v_order_id       uuid;
  v_total          numeric(10,2) := 0;
  v_handover_code  text;
  v_item           record;
  v_price          numeric(10,2);
  v_stock          integer;
  v_customer_id    uuid;
  v_store_owner_id uuid;
  v_has_rx         boolean := false;
  v_expires_at     timestamptz;
  v_expiry_minutes integer;
BEGIN
  v_customer_id := auth.uid();
  IF v_customer_id IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = v_customer_id AND role = 'customer'
  ) THEN
    RAISE EXCEPTION 'Only customers can place orders';
  END IF;

  IF p_fulfilment_type NOT IN ('pickup', 'delivery') THEN
    RAISE EXCEPTION 'Invalid fulfilment type';
  END IF;

  IF p_fulfilment_type = 'delivery'
     AND (p_delivery_address IS NULL OR p_delivery_pincode IS NULL) THEN
    RAISE EXCEPTION 'Delivery orders require address and pincode';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(p_items) AS x(medicine_id uuid, quantity int)
    JOIN public.medicines m ON m.id = x.medicine_id
    WHERE m.requires_prescription = true
  ) INTO v_has_rx;

  IF p_fulfilment_type = 'delivery' AND v_has_rx AND p_prescription_path IS NULL THEN
    RAISE EXCEPTION 'Prescription required for delivery orders with prescription medicines';
  END IF;

  SELECT owner_id INTO v_store_owner_id
  FROM public.stores WHERE id = p_store_id;
  IF v_store_owner_id IS NULL THEN
    RAISE EXCEPTION 'Store not found';
  END IF;

  v_handover_code := LPAD(floor(random() * 10000)::text, 4, '0');

  v_expiry_minutes := COALESCE(
    current_setting('app.order_expiry_minutes', true)::integer, 10
  );
  v_expires_at := now() + (v_expiry_minutes || ' minutes')::interval;

  v_order_id := gen_random_uuid();
  INSERT INTO public.orders (
    id, customer_id, store_id, fulfilment_type, status,
    delivery_address, delivery_pincode, prescription_path,
    handover_code, total, expires_at
  ) VALUES (
    v_order_id, v_customer_id, p_store_id, p_fulfilment_type, 'pending',
    p_delivery_address, p_delivery_pincode, p_prescription_path,
    v_handover_code, 0, v_expires_at
  );

  FOR v_item IN
    SELECT * FROM jsonb_to_recordset(p_items) AS x(medicine_id uuid, quantity int)
  LOOP
    SELECT si.price, si.stock INTO v_price, v_stock
    FROM public.store_inventory si
    WHERE si.store_id = p_store_id AND si.medicine_id = v_item.medicine_id;

    IF v_price IS NULL THEN
      RAISE EXCEPTION 'Medicine % not available at this store', v_item.medicine_id;
    END IF;

    IF v_stock < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for medicine %', v_item.medicine_id;
    END IF;

    INSERT INTO public.order_items (order_id, medicine_id, quantity, unit_price)
    VALUES (v_order_id, v_item.medicine_id, v_item.quantity, v_price);

    v_total := v_total + (v_price * v_item.quantity);
  END LOOP;

  UPDATE public.orders SET total = v_total WHERE id = v_order_id;

  INSERT INTO public.notifications (user_id, order_id, message)
  VALUES (
    v_store_owner_id,
    v_order_id,
    'New ' || p_fulfilment_type || ' order received! Order total: ₹' || v_total
  );

  RETURN jsonb_build_object(
    'order_id',      v_order_id,
    'handover_code', v_handover_code,
    'total',         v_total
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 2. Replace restore_stock trigger with debit_stock_on_complete trigger
DROP TRIGGER IF EXISTS on_status_change_restore_stock ON public.orders;

CREATE OR REPLACE FUNCTION public.debit_stock_on_complete()
RETURNS trigger AS $$
DECLARE
  v_item record;
  v_stock integer;
BEGIN
  IF NEW.status = 'completed' AND OLD.status != 'completed' THEN
    FOR v_item IN
      SELECT oi.medicine_id, oi.quantity
      FROM public.order_items oi
      WHERE oi.order_id = NEW.id
    LOOP
      SELECT si.stock INTO v_stock
      FROM public.store_inventory si
      WHERE si.store_id = NEW.store_id AND si.medicine_id = v_item.medicine_id
      FOR UPDATE;

      IF v_stock IS NULL OR v_stock < v_item.quantity THEN
        RAISE EXCEPTION 'Insufficient stock to complete order for medicine %', v_item.medicine_id;
      END IF;

      UPDATE public.store_inventory
      SET stock = stock - v_item.quantity
      WHERE store_id = NEW.store_id AND medicine_id = v_item.medicine_id;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_status_change_debit_stock ON public.orders;
CREATE TRIGGER on_status_change_debit_stock
  AFTER UPDATE OF status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.debit_stock_on_complete();
