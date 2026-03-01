/*
  # Create audit logs table

  1. New Tables
    - `audit_logs`
      - `id` (uuid, primary key)
      - `action` (text) - Type of action: price_change, discount, custom_discount, refund, void, balance_adjustment
      - `operator` (text) - Display name of the person performing the action
      - `operator_id` (text) - Account ID of the operator
      - `store_name` (text) - Store name at time of action
      - `order_id` (uuid, nullable) - Related order if applicable
      - `order_number` (integer, nullable) - Human-readable order number
      - `member_id` (uuid, nullable) - Related member if applicable
      - `member_name` (text) - Member name for display
      - `reason` (text) - Explanation or notes for the action
      - `before_value` (text) - Value before the change
      - `after_value` (text) - Value after the change
      - `diff` (numeric) - Numeric difference (after - before)
      - `metadata` (jsonb) - Additional context data
      - `created_at` (timestamptz) - When the action occurred

  2. Security
    - Enable RLS on `audit_logs` table
    - Anon can read and insert (POS system uses anon key)

  3. Indexes
    - action type for filtering
    - created_at for date range queries
    - order_id for order-related lookups

  4. Notes
    - Audit logs are append-only; no update or delete policies
    - Captures all sensitive financial operations for accountability
*/

CREATE TABLE IF NOT EXISTS audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL DEFAULT '',
  operator text NOT NULL DEFAULT '',
  operator_id text DEFAULT '',
  store_name text DEFAULT '',
  order_id uuid,
  order_number integer,
  member_id uuid,
  member_name text DEFAULT '',
  reason text DEFAULT '',
  before_value text DEFAULT '',
  after_value text DEFAULT '',
  diff numeric DEFAULT 0,
  metadata jsonb DEFAULT '{}',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anon read audit_logs"
  ON audit_logs FOR SELECT TO anon USING (true);

CREATE POLICY "Allow anon insert audit_logs"
  ON audit_logs FOR INSERT TO anon WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_order_id ON audit_logs(order_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_operator_id ON audit_logs(operator_id);
