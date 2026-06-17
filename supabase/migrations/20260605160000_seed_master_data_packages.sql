-- Seed MTN, Telecel, AT Ishare, AT Bigtime data packages with Master tier prices.
-- Safe to re-run: upserts by network name + bundle size.

CREATE OR REPLACE FUNCTION public._seed_data_plan(
  p_network_name text,
  p_size_gb numeric,
  p_price numeric
)
RETURNS void
LANGUAGE plpgsql
AS $$
DECLARE
  v_network_id uuid;
  v_plan_id uuid;
BEGIN
  SELECT id INTO v_network_id
  FROM public.networks
  WHERE name = p_network_name;

  IF v_network_id IS NULL THEN
    INSERT INTO public.networks (name, is_active)
    VALUES (p_network_name, true)
    RETURNING id INTO v_network_id;
  ELSE
    UPDATE public.networks
    SET is_active = true, updated_at = now()
    WHERE id = v_network_id;
  END IF;

  SELECT id INTO v_plan_id
  FROM public.data_plans
  WHERE network_id = v_network_id
    AND size_gb = p_size_gb;

  IF v_plan_id IS NULL THEN
    INSERT INTO public.data_plans (network_id, size_gb, base_price, is_active)
    VALUES (v_network_id, p_size_gb, p_price, true)
    RETURNING id INTO v_plan_id;
  ELSE
    UPDATE public.data_plans
    SET base_price = p_price,
        is_active = true,
        updated_at = now()
    WHERE id = v_plan_id;
  END IF;

  INSERT INTO public.data_plan_tier_pricing (plan_id, pricing_tier, price, is_out_of_stock)
  VALUES (v_plan_id, 'master', p_price, false)
  ON CONFLICT (plan_id, pricing_tier) DO UPDATE
  SET price = EXCLUDED.price,
      is_out_of_stock = false,
      updated_at = now();
END;
$$;

-- MTN (Master)
SELECT public._seed_data_plan('MTN', 1, 4.3);
SELECT public._seed_data_plan('MTN', 2, 8.3);
SELECT public._seed_data_plan('MTN', 3, 12.5);
SELECT public._seed_data_plan('MTN', 4, 16.5);
SELECT public._seed_data_plan('MTN', 5, 21);
SELECT public._seed_data_plan('MTN', 6, 25);
SELECT public._seed_data_plan('MTN', 7, 29);
SELECT public._seed_data_plan('MTN', 8, 34);
SELECT public._seed_data_plan('MTN', 10, 39.5);
SELECT public._seed_data_plan('MTN', 12, 47.5);
SELECT public._seed_data_plan('MTN', 15, 59);
SELECT public._seed_data_plan('MTN', 20, 78);
SELECT public._seed_data_plan('MTN', 25, 98);
SELECT public._seed_data_plan('MTN', 30, 118);
SELECT public._seed_data_plan('MTN', 40, 156.5);
SELECT public._seed_data_plan('MTN', 50, 195);
SELECT public._seed_data_plan('MTN', 100, 370);

-- Telecel (Master)
SELECT public._seed_data_plan('Telecel', 5, 18.5);
SELECT public._seed_data_plan('Telecel', 10, 35);
SELECT public._seed_data_plan('Telecel', 15, 52);
SELECT public._seed_data_plan('Telecel', 20, 69);
SELECT public._seed_data_plan('Telecel', 25, 86);
SELECT public._seed_data_plan('Telecel', 30, 103);
SELECT public._seed_data_plan('Telecel', 40, 137);
SELECT public._seed_data_plan('Telecel', 50, 171);

-- AT Ishare (Master) — name must include "ishare" for the app UI filter
SELECT public._seed_data_plan('AT Ishare', 1, 4.1);
SELECT public._seed_data_plan('AT Ishare', 2, 8.2);
SELECT public._seed_data_plan('AT Ishare', 3, 14.17);
SELECT public._seed_data_plan('AT Ishare', 4, 18.17);
SELECT public._seed_data_plan('AT Ishare', 5, 22.17);
SELECT public._seed_data_plan('AT Ishare', 6, 26.17);
SELECT public._seed_data_plan('AT Ishare', 7, 30.17);
SELECT public._seed_data_plan('AT Ishare', 8, 34.17);
SELECT public._seed_data_plan('AT Ishare', 10, 42.17);
SELECT public._seed_data_plan('AT Ishare', 11, 46.17);
SELECT public._seed_data_plan('AT Ishare', 12, 49.17);
SELECT public._seed_data_plan('AT Ishare', 15, 61.17);
SELECT public._seed_data_plan('AT Ishare', 20, 80.17);

-- AT Bigtime (Master) — name must include "bigtime" for the app UI filter
SELECT public._seed_data_plan('AT Bigtime', 15, 55);
SELECT public._seed_data_plan('AT Bigtime', 20, 55);
SELECT public._seed_data_plan('AT Bigtime', 25, 65);
SELECT public._seed_data_plan('AT Bigtime', 30, 85);
SELECT public._seed_data_plan('AT Bigtime', 40, 105);
SELECT public._seed_data_plan('AT Bigtime', 50, 115);
SELECT public._seed_data_plan('AT Bigtime', 60, 125);
SELECT public._seed_data_plan('AT Bigtime', 80, 160);
SELECT public._seed_data_plan('AT Bigtime', 100, 185);
SELECT public._seed_data_plan('AT Bigtime', 130, 245);
SELECT public._seed_data_plan('AT Bigtime', 170, 290);
SELECT public._seed_data_plan('AT Bigtime', 200, 360);

DROP FUNCTION public._seed_data_plan(text, numeric, numeric);
