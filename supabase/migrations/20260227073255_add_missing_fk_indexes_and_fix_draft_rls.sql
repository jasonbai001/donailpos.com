/*
  # Add missing foreign key indexes and tighten draft_orders RLS

  1. New Indexes
    - `idx_draft_orders_staff_id` on draft_orders(staff_id)
    - `idx_draft_orders_assistant_staff_id` on draft_orders(assistant_staff_id)
    - `idx_draft_orders_member_id` on draft_orders(member_id)
    - `idx_member_transactions_order_id` on member_transactions(order_id)
    - `idx_order_items_service_id` on order_items(service_id)
    - `idx_order_items_staff_id` on order_items(staff_id)
    - `idx_orders_assistant_staff_id` on orders(assistant_staff_id)

  2. Security Changes
    - Replace overly permissive draft_orders INSERT policy with one
      that requires items to be non-empty JSON array
*/

CREATE INDEX IF NOT EXISTS idx_draft_orders_staff_id ON draft_orders(staff_id);
CREATE INDEX IF NOT EXISTS idx_draft_orders_assistant_staff_id ON draft_orders(assistant_staff_id);
CREATE INDEX IF NOT EXISTS idx_draft_orders_member_id ON draft_orders(member_id);
CREATE INDEX IF NOT EXISTS idx_member_transactions_order_id ON member_transactions(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_service_id ON order_items(service_id);
CREATE INDEX IF NOT EXISTS idx_order_items_staff_id ON order_items(staff_id);
CREATE INDEX IF NOT EXISTS idx_orders_assistant_staff_id ON orders(assistant_staff_id);

DROP POLICY IF EXISTS "Allow anon insert draft_orders" ON draft_orders;
CREATE POLICY "Allow anon insert draft_orders with items"
  ON draft_orders FOR INSERT TO anon
  WITH CHECK (jsonb_array_length(items) > 0);
