/*
  # Add commission settlement tracking to orders

  1. Modified Tables
    - `orders`
      - `commission_settled` (boolean, default false) - Whether tips/commission have been paid out to staff
      - `settled_at` (timestamptz, nullable) - When the commission was settled

  2. Indexes
    - Index on commission_settled for quick unsettled queries

  3. Notes
    - This allows tracking which orders' tips and commissions have been settled with staff
    - Staff management page will show "unsettled" totals based on this flag
*/

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'commission_settled'
  ) THEN
    ALTER TABLE orders ADD COLUMN commission_settled boolean DEFAULT false;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'settled_at'
  ) THEN
    ALTER TABLE orders ADD COLUMN settled_at timestamptz;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_commission_settled ON orders(commission_settled);
