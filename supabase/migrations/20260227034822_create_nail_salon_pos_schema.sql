/*
  # Nail Salon POS System Schema

  1. New Tables
    - `service_categories` - Categories for nail services
      - `id` (uuid, primary key)
      - `name` (text) - Category name (e.g., Manicure, Pedicure, Nail Art)
      - `sort_order` (integer) - Display order
      - `created_at` (timestamptz)

    - `services` - Nail service catalog
      - `id` (uuid, primary key)
      - `category_id` (uuid, FK to service_categories)
      - `name` (text) - Service name
      - `price` (numeric) - Service price
      - `duration_minutes` (integer) - Estimated duration
      - `is_active` (boolean) - Whether service is available
      - `created_at` (timestamptz)

    - `staff` - Nail technicians / employees
      - `id` (uuid, primary key)
      - `name` (text) - Staff name
      - `phone` (text) - Phone number
      - `is_active` (boolean) - Whether currently employed
      - `created_at` (timestamptz)

    - `orders` - Sales transactions
      - `id` (uuid, primary key)
      - `order_number` (serial) - Sequential order number
      - `staff_id` (uuid, FK to staff) - Technician who served
      - `customer_name` (text) - Optional customer name
      - `customer_phone` (text) - Optional customer phone
      - `subtotal` (numeric) - Sum before discount
      - `discount` (numeric) - Discount amount
      - `total` (numeric) - Final total
      - `payment_method` (text) - cash/card/wechat/alipay
      - `notes` (text) - Optional notes
      - `status` (text) - completed/refunded
      - `created_at` (timestamptz)

    - `order_items` - Individual services in an order
      - `id` (uuid, primary key)
      - `order_id` (uuid, FK to orders)
      - `service_id` (uuid, FK to services)
      - `service_name` (text) - Snapshot of service name at time of order
      - `price` (numeric) - Price at time of order
      - `quantity` (integer) - Quantity
      - `created_at` (timestamptz)

  2. Security
    - Enable RLS on all tables
    - Add policies for anon access (this is a single-store POS, no auth required)
*/

-- Service Categories
CREATE TABLE IF NOT EXISTS service_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  sort_order integer DEFAULT 0,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE service_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read service_categories for anon"
  ON service_categories FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow insert service_categories for anon"
  ON service_categories FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow update service_categories for anon"
  ON service_categories FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete service_categories for anon"
  ON service_categories FOR DELETE
  TO anon
  USING (true);

-- Services
CREATE TABLE IF NOT EXISTS services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid REFERENCES service_categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  price numeric NOT NULL DEFAULT 0,
  duration_minutes integer DEFAULT 30,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE services ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read services for anon"
  ON services FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow insert services for anon"
  ON services FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow update services for anon"
  ON services FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete services for anon"
  ON services FOR DELETE
  TO anon
  USING (true);

-- Staff
CREATE TABLE IF NOT EXISTS staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text DEFAULT '',
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE staff ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read staff for anon"
  ON staff FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow insert staff for anon"
  ON staff FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow update staff for anon"
  ON staff FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete staff for anon"
  ON staff FOR DELETE
  TO anon
  USING (true);

-- Orders
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number serial,
  staff_id uuid REFERENCES staff(id) ON DELETE SET NULL,
  customer_name text DEFAULT '',
  customer_phone text DEFAULT '',
  subtotal numeric NOT NULL DEFAULT 0,
  discount numeric NOT NULL DEFAULT 0,
  total numeric NOT NULL DEFAULT 0,
  payment_method text NOT NULL DEFAULT 'cash',
  notes text DEFAULT '',
  status text NOT NULL DEFAULT 'completed',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read orders for anon"
  ON orders FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow insert orders for anon"
  ON orders FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow update orders for anon"
  ON orders FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete orders for anon"
  ON orders FOR DELETE
  TO anon
  USING (true);

-- Order Items
CREATE TABLE IF NOT EXISTS order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  service_id uuid REFERENCES services(id) ON DELETE SET NULL,
  service_name text NOT NULL,
  price numeric NOT NULL DEFAULT 0,
  quantity integer NOT NULL DEFAULT 1,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow read order_items for anon"
  ON order_items FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Allow insert order_items for anon"
  ON order_items FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Allow update order_items for anon"
  ON order_items FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Allow delete order_items for anon"
  ON order_items FOR DELETE
  TO anon
  USING (true);

-- Indexes for frequently queried columns
CREATE INDEX IF NOT EXISTS idx_services_category ON services(category_id);
CREATE INDEX IF NOT EXISTS idx_services_active ON services(is_active);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_orders_staff_id ON orders(staff_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
