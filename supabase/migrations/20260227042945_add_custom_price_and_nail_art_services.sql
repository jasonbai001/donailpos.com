/*
  # Add Custom Price Support and Nail Surface Art Category

  1. Modified Tables
    - `services` - Add `supports_custom_price` boolean column
      - When true, the cashier must manually enter a price for this service

  2. New Data
    - New category: 甲面绘画 (Nail Surface Art)
    - 15 new services under this category, all with supports_custom_price = true
      - Hand-drawn linework, decals, stamping, ombre, marble/blooming,
        3D nail art, outline, dotting, striping, French tip, cat-eye gel,
        chrome/mirror powder, glitter/rhinestones, foil/gold leaf, rhinestone application

  3. Important Notes
    - All new services default to price 0 since they require manual pricing
    - Existing services remain unaffected (supports_custom_price defaults to false)
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'services' AND column_name = 'supports_custom_price'
  ) THEN
    ALTER TABLE services ADD COLUMN supports_custom_price boolean DEFAULT false;
  END IF;
END $$;

INSERT INTO service_categories (name, sort_order) VALUES
  ('甲面绘画', 6)
ON CONFLICT DO NOTHING;

INSERT INTO services (category_id, name, price, duration_minutes, supports_custom_price) VALUES
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '手绘（线条、图案）', 0, 45, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '贴花', 0, 20, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '盖章印花', 0, 25, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '渐变', 0, 35, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '晕染/水彩感', 0, 40, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '立体浮雕', 0, 50, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '描边/勾线', 0, 30, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '点绘', 0, 25, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '拉线', 0, 25, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '法式（尖端线条）', 0, 30, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '猫眼（磁粉效果）', 0, 35, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '镜面（粉/液）', 0, 30, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '亮片/碎钻', 0, 25, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '金箔/银箔', 0, 25, true),
  ((SELECT id FROM service_categories WHERE name = '甲面绘画'), '贴钻', 0, 20, true);
