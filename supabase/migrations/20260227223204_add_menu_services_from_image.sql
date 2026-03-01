/*
  # Add menu services from True Elegance Nail & Spa

  1. New Categories
    - `Foot Care` - Spa pedicure services (sort_order 7)
    - `Hand Care` - Manicure services (sort_order 8)
    - `Waxing` - Waxing services (sort_order 9)
    - `Little Angel` - Kids services (sort_order 10)

  2. New Services
    - Foot Care: Mini spa ($45), Dream spa ($58), Deluxe spa ($68), Golden spa ($78), Ultimate spa ($98)
    - Hand Care: Regular manicure ($17), Gel manicure ($38), Powder manicure ($48), Uv gel new set ($90), Uv gel refill ($65), Gel x new set ($75)
    - Waxing: Eyebrow ($12), Lip ($12), Chin ($12), Full face ($40), Half Arm ($25), Half leg ($35)
    - Little Angel: Kids manicure ($10), Kids pedicure ($18)
*/

DO $$
DECLARE
  v_foot_care_id uuid;
  v_hand_care_id uuid;
  v_waxing_id uuid;
  v_little_angel_id uuid;
BEGIN

  INSERT INTO service_categories (id, name, sort_order)
  VALUES (gen_random_uuid(), 'Foot Care', 7)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_foot_care_id;

  IF v_foot_care_id IS NULL THEN
    SELECT id INTO v_foot_care_id FROM service_categories WHERE name = 'Foot Care';
  END IF;

  INSERT INTO service_categories (id, name, sort_order)
  VALUES (gen_random_uuid(), 'Hand Care', 8)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_hand_care_id;

  IF v_hand_care_id IS NULL THEN
    SELECT id INTO v_hand_care_id FROM service_categories WHERE name = 'Hand Care';
  END IF;

  INSERT INTO service_categories (id, name, sort_order)
  VALUES (gen_random_uuid(), 'Waxing', 9)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_waxing_id;

  IF v_waxing_id IS NULL THEN
    SELECT id INTO v_waxing_id FROM service_categories WHERE name = 'Waxing';
  END IF;

  INSERT INTO service_categories (id, name, sort_order)
  VALUES (gen_random_uuid(), 'Little Angel', 10)
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_little_angel_id;

  IF v_little_angel_id IS NULL THEN
    SELECT id INTO v_little_angel_id FROM service_categories WHERE name = 'Little Angel';
  END IF;

  -- Foot Care services
  INSERT INTO services (id, category_id, name, price, duration_minutes, is_active)
  VALUES
    (gen_random_uuid(), v_foot_care_id, 'Mini Spa', 45, 30, true),
    (gen_random_uuid(), v_foot_care_id, 'Dream Spa', 58, 40, true),
    (gen_random_uuid(), v_foot_care_id, 'Deluxe Spa', 68, 50, true),
    (gen_random_uuid(), v_foot_care_id, 'Golden Spa', 78, 55, true),
    (gen_random_uuid(), v_foot_care_id, 'Ultimate Spa', 98, 65, true)
  ON CONFLICT DO NOTHING;

  -- Hand Care services
  INSERT INTO services (id, category_id, name, price, duration_minutes, is_active)
  VALUES
    (gen_random_uuid(), v_hand_care_id, 'Regular Manicure', 17, 20, true),
    (gen_random_uuid(), v_hand_care_id, 'Gel Manicure', 38, 30, true),
    (gen_random_uuid(), v_hand_care_id, 'Powder Manicure', 48, 35, true),
    (gen_random_uuid(), v_hand_care_id, 'Uv Gel New Set', 90, 50, true),
    (gen_random_uuid(), v_hand_care_id, 'Uv Gel Refill', 65, 40, true),
    (gen_random_uuid(), v_hand_care_id, 'Gel X New Set', 75, 45, true)
  ON CONFLICT DO NOTHING;

  -- Waxing services
  INSERT INTO services (id, category_id, name, price, duration_minutes, is_active)
  VALUES
    (gen_random_uuid(), v_waxing_id, 'Eyebrow', 12, 10, true),
    (gen_random_uuid(), v_waxing_id, 'Lip', 12, 10, true),
    (gen_random_uuid(), v_waxing_id, 'Chin', 12, 10, true),
    (gen_random_uuid(), v_waxing_id, 'Full Face', 40, 25, true),
    (gen_random_uuid(), v_waxing_id, 'Half Arm', 25, 20, true),
    (gen_random_uuid(), v_waxing_id, 'Half Leg', 35, 25, true)
  ON CONFLICT DO NOTHING;

  -- Little Angel services (kids)
  INSERT INTO services (id, category_id, name, price, duration_minutes, is_active)
  VALUES
    (gen_random_uuid(), v_little_angel_id, 'Kids Manicure', 10, 15, true),
    (gen_random_uuid(), v_little_angel_id, 'Kids Pedicure', 18, 20, true)
  ON CONFLICT DO NOTHING;

END $$;
