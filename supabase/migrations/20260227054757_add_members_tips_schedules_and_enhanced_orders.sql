/*
  # Phase 1: Members, Tips, Schedules, Enhanced Orders

  1. New Tables
    - `members`
      - `id` (uuid, primary key)
      - `name` (text, required)
      - `phone` (text, unique, required)
      - `notes` (text) - preferences, allergies, regular services
      - `balance` (numeric) - stored value balance
      - `bonus_balance` (numeric) - gifted/bonus amount
      - `points` (integer) - loyalty points ($1 = 10 points)
      - `is_active` (boolean)
      - `created_at` (timestamptz)

    - `member_transactions`
      - `id` (uuid, primary key)
      - `member_id` (uuid, FK -> members)
      - `type` (text) - 'topup', 'spend', 'bonus', 'refund', 'points_earn', 'points_redeem'
      - `amount` (numeric) - transaction amount
      - `balance_after` (numeric) - balance snapshot after transaction
      - `points_change` (integer) - points earned or spent
      - `points_after` (integer) - points snapshot
      - `order_id` (uuid, nullable, FK -> orders)
      - `description` (text)
      - `created_by` (text) - who performed the action
      - `created_at` (timestamptz)

    - `staff_schedules`
      - `id` (uuid, primary key)
      - `staff_id` (uuid, FK -> staff)
      - `work_date` (date, required)
      - `start_time` (time)
      - `end_time` (time)
      - `station` (text) - work station assignment
      - `created_at` (timestamptz)

  2. Modified Tables
    - `orders` - add columns:
      - `member_id` (uuid, nullable, FK -> members)
      - `tip_amount` (numeric, default 0)
      - `tip_to_staff` (boolean, default true) - whether tip counts toward staff commission
      - `assistant_staff_id` (uuid, nullable, FK -> staff) - secondary technician
      - `split_ratio` (numeric, default 100) - primary tech gets this %, assistant gets remainder
      - `payment_details` (jsonb) - for split payment tracking

    - `order_items` - add columns:
      - `staff_id` (uuid, nullable, FK -> staff) - technician who performed this specific item

    - `staff` - add columns:
      - `commission_rate` (numeric, default 0) - commission percentage
      - `station` (text) - default station

  3. Security
    - Enable RLS on all new tables
    - Add anon access policies for POS operation (no auth in this system)

  4. Indexes
    - members.phone for quick lookup
    - member_transactions.member_id for history
    - staff_schedules (staff_id, work_date) for schedule queries
    - orders.member_id for member history
*/

-- Members table
CREATE TABLE IF NOT EXISTS members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  phone text UNIQUE NOT NULL,
  notes text DEFAULT '',
  balance numeric DEFAULT 0,
  bonus_balance numeric DEFAULT 0,
  points integer DEFAULT 0,
  is_active boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE members ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon read members"
  ON members FOR SELECT TO anon USING (is_active = true);

CREATE POLICY "Allow anon insert members"
  ON members FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "Allow anon update members"
  ON members FOR UPDATE TO anon
  USING (true) WITH CHECK (true);

-- Member transactions table
CREATE TABLE IF NOT EXISTS member_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id uuid NOT NULL REFERENCES members(id),
  type text NOT NULL DEFAULT 'spend',
  amount numeric NOT NULL DEFAULT 0,
  balance_after numeric DEFAULT 0,
  points_change integer DEFAULT 0,
  points_after integer DEFAULT 0,
  order_id uuid REFERENCES orders(id),
  description text DEFAULT '',
  created_by text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE member_transactions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon read member_transactions"
  ON member_transactions FOR SELECT TO anon USING (true);

CREATE POLICY "Allow anon insert member_transactions"
  ON member_transactions FOR INSERT TO anon WITH CHECK (true);

-- Staff schedules table
CREATE TABLE IF NOT EXISTS staff_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES staff(id),
  work_date date NOT NULL,
  start_time time DEFAULT '09:00',
  end_time time DEFAULT '21:00',
  station text DEFAULT '',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE staff_schedules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon read staff_schedules"
  ON staff_schedules FOR SELECT TO anon USING (true);

CREATE POLICY "Allow anon insert staff_schedules"
  ON staff_schedules FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "Allow anon update staff_schedules"
  ON staff_schedules FOR UPDATE TO anon
  USING (true) WITH CHECK (true);

CREATE POLICY "Allow anon delete staff_schedules"
  ON staff_schedules FOR DELETE TO anon USING (true);

-- Add columns to orders
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'member_id'
  ) THEN
    ALTER TABLE orders ADD COLUMN member_id uuid REFERENCES members(id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'tip_amount'
  ) THEN
    ALTER TABLE orders ADD COLUMN tip_amount numeric DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'tip_to_staff'
  ) THEN
    ALTER TABLE orders ADD COLUMN tip_to_staff boolean DEFAULT true;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'assistant_staff_id'
  ) THEN
    ALTER TABLE orders ADD COLUMN assistant_staff_id uuid REFERENCES staff(id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'split_ratio'
  ) THEN
    ALTER TABLE orders ADD COLUMN split_ratio numeric DEFAULT 100;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'payment_details'
  ) THEN
    ALTER TABLE orders ADD COLUMN payment_details jsonb DEFAULT '{}';
  END IF;
END $$;

-- Add columns to order_items
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'order_items' AND column_name = 'staff_id'
  ) THEN
    ALTER TABLE order_items ADD COLUMN staff_id uuid REFERENCES staff(id);
  END IF;
END $$;

-- Add columns to staff
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'staff' AND column_name = 'commission_rate'
  ) THEN
    ALTER TABLE staff ADD COLUMN commission_rate numeric DEFAULT 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'staff' AND column_name = 'station'
  ) THEN
    ALTER TABLE staff ADD COLUMN station text DEFAULT '';
  END IF;
END $$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_members_phone ON members(phone);
CREATE INDEX IF NOT EXISTS idx_member_transactions_member_id ON member_transactions(member_id);
CREATE INDEX IF NOT EXISTS idx_member_transactions_created_at ON member_transactions(created_at);
CREATE INDEX IF NOT EXISTS idx_staff_schedules_staff_date ON staff_schedules(staff_id, work_date);
CREATE INDEX IF NOT EXISTS idx_orders_member_id ON orders(member_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);

-- Unique constraint for one schedule per staff per day
CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_schedules_unique_day
  ON staff_schedules(staff_id, work_date);
