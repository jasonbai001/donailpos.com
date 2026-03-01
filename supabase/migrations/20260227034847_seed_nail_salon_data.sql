/*
  # Seed Data for Nail Salon POS

  1. Initial Data
    - Service categories: Manicure, Pedicure, Nail Art, Extensions, Care
    - Common nail salon services with prices
    - Sample staff members
*/

-- Seed service categories
INSERT INTO service_categories (name, sort_order) VALUES
  ('美甲基础', 1),
  ('美甲进阶', 2),
  ('美甲艺术', 3),
  ('美足', 4),
  ('护理保养', 5)
ON CONFLICT DO NOTHING;

-- Seed services
INSERT INTO services (category_id, name, price, duration_minutes) VALUES
  ((SELECT id FROM service_categories WHERE name = '美甲基础'), '基础修甲', 38, 20),
  ((SELECT id FROM service_categories WHERE name = '美甲基础'), '纯色甲油胶', 68, 30),
  ((SELECT id FROM service_categories WHERE name = '美甲基础'), '法式美甲', 88, 40),
  ((SELECT id FROM service_categories WHERE name = '美甲基础'), '渐变美甲', 98, 40),
  ((SELECT id FROM service_categories WHERE name = '美甲进阶'), '猫眼胶美甲', 128, 45),
  ((SELECT id FROM service_categories WHERE name = '美甲进阶'), '闪粉美甲', 108, 40),
  ((SELECT id FROM service_categories WHERE name = '美甲进阶'), '大理石纹美甲', 138, 50),
  ((SELECT id FROM service_categories WHERE name = '美甲进阶'), '晕染美甲', 148, 50),
  ((SELECT id FROM service_categories WHERE name = '美甲艺术'), '手绘花卉', 168, 60),
  ((SELECT id FROM service_categories WHERE name = '美甲艺术'), '3D立体雕花', 198, 70),
  ((SELECT id FROM service_categories WHERE name = '美甲艺术'), '镶钻美甲', 158, 50),
  ((SELECT id FROM service_categories WHERE name = '美甲艺术'), '彩绘定制款', 238, 80),
  ((SELECT id FROM service_categories WHERE name = '美足'), '基础修脚', 48, 25),
  ((SELECT id FROM service_categories WHERE name = '美足'), '足部甲油胶', 78, 35),
  ((SELECT id FROM service_categories WHERE name = '美足'), '足部护理套餐', 128, 50),
  ((SELECT id FROM service_categories WHERE name = '护理保养'), '卸甲', 28, 15),
  ((SELECT id FROM service_categories WHERE name = '护理保养'), '甲面修复', 58, 25),
  ((SELECT id FROM service_categories WHERE name = '护理保养'), '手部SPA护理', 98, 40),
  ((SELECT id FROM service_categories WHERE name = '护理保养'), '指甲加固', 48, 20);

-- Seed staff
INSERT INTO staff (name, phone) VALUES
  ('小美', '13800001111'),
  ('小丽', '13800002222'),
  ('小芳', '13800003333'),
  ('小雪', '13800004444');
