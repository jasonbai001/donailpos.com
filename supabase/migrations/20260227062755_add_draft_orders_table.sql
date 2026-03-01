/*
  # Add draft orders table for hold/save order functionality

  1. New Tables
    - `draft_orders`
      - `id` (uuid, primary key)
      - `staff_id` (uuid, nullable, references staff)
      - `assistant_staff_id` (uuid, nullable, references staff)
      - `split_ratio` (integer, default 70)
      - `member_id` (uuid, nullable, references members)
      - `customer_name` (text, default '')
      - `items` (jsonb, stores cart items as JSON)
      - `discount_percent` (numeric, default 0)
      - `tip_amount` (numeric, default 0)
      - `tip_to_staff` (boolean, default true)
      - `payment_method` (text, default 'cash')
      - `notes` (text, default '')
      - `created_at` (timestamptz, default now())

  2. Security
    - Enable RLS on `draft_orders` table
    - Add policy for anon users (single-store POS, no auth)
*/

CREATE TABLE IF NOT EXISTS draft_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid REFERENCES staff(id) ON DELETE SET NULL,
  assistant_staff_id uuid REFERENCES staff(id) ON DELETE SET NULL,
  split_ratio integer DEFAULT 70,
  member_id uuid REFERENCES members(id) ON DELETE SET NULL,
  customer_name text DEFAULT '',
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  discount_percent numeric DEFAULT 0,
  tip_amount numeric DEFAULT 0,
  tip_to_staff boolean DEFAULT true,
  payment_method text DEFAULT 'cash',
  notes text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE draft_orders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon select draft_orders"
  ON draft_orders FOR SELECT TO anon USING (created_at > now() - interval '7 days');

CREATE POLICY "Allow anon insert draft_orders"
  ON draft_orders FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "Allow anon update draft_orders"
  ON draft_orders FOR UPDATE TO anon
  USING (created_at > now() - interval '7 days')
  WITH CHECK (created_at > now() - interval '7 days');

CREATE POLICY "Allow anon delete draft_orders"
  ON draft_orders FOR DELETE TO anon USING (created_at > now() - interval '7 days');

CREATE INDEX IF NOT EXISTS idx_draft_orders_created ON draft_orders(created_at DESC);
