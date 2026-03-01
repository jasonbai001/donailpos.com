/*
  # Create Appointments Module

  1. New Tables
    - `appointments`
      - `id` (uuid, primary key)
      - `customer_name` (text) - customer name
      - `customer_phone` (text) - customer phone number
      - `member_id` (uuid, nullable) - link to members table
      - `staff_id` (uuid, nullable) - assigned technician
      - `start_time` (timestamptz) - scheduled start
      - `end_time` (timestamptz) - scheduled end
      - `actual_start_time` (timestamptz, nullable) - actual start after check-in
      - `actual_end_time` (timestamptz, nullable) - actual end after checkout
      - `actual_amount` (numeric, nullable) - actual amount charged
      - `status` (text) - pending/confirmed/checked_in/completed/cancelled/no_show/late_cancel
      - `notes` (text) - booking notes / preferences
      - `order_id` (uuid, nullable) - linked order after checkout
      - `draft_order_id` (uuid, nullable) - linked draft order after check-in
      - `party_size` (int) - number of people (default 1)
      - `created_at` (timestamptz)
      - `updated_at` (timestamptz)

    - `appointment_services`
      - `id` (uuid, primary key)
      - `appointment_id` (uuid) - parent appointment
      - `service_id` (uuid) - service reference
      - `service_name` (text) - snapshot of service name
      - `price` (numeric) - snapshot of price
      - `duration_minutes` (int) - snapshot of duration
      - `is_addon` (boolean) - whether this is an add-on service
      - `created_at` (timestamptz)

    - `customer_risk_records`
      - `id` (uuid, primary key)
      - `customer_phone` (text) - phone as the identifier
      - `customer_name` (text) - latest known name
      - `incident_type` (text) - no_show / late_cancel / late_arrival
      - `appointment_id` (uuid) - the appointment that triggered this
      - `notes` (text) - optional notes
      - `created_at` (timestamptz)

    - `appointment_settings`
      - `id` (uuid, primary key)
      - `key` (text, unique) - setting key
      - `value` (text) - setting value as text/json
      - `updated_at` (timestamptz)

  2. Security
    - Enable RLS on all tables
    - Add anon policies for offline POS usage (no auth required for local system)

  3. Indexes
    - appointments: start_time, staff_id, status, customer_phone
    - customer_risk_records: customer_phone, incident_type

  4. Default Settings
    - business_hours_start: 09:00
    - business_hours_end: 19:00
    - slot_duration: 30
    - noshow_threshold_minutes: 15
    - late_cancel_hours: 2
    - risk_observe_noshow: 1
    - risk_observe_late_cancel: 2
    - risk_restrict_noshow: 2
    - risk_blacklist_noshow: 3
*/

CREATE TABLE IF NOT EXISTS appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name text NOT NULL DEFAULT '',
  customer_phone text NOT NULL DEFAULT '',
  member_id uuid REFERENCES members(id) ON DELETE SET NULL,
  staff_id uuid REFERENCES staff(id) ON DELETE SET NULL,
  start_time timestamptz NOT NULL,
  end_time timestamptz NOT NULL,
  actual_start_time timestamptz,
  actual_end_time timestamptz,
  actual_amount numeric DEFAULT 0,
  status text NOT NULL DEFAULT 'pending',
  notes text NOT NULL DEFAULT '',
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  draft_order_id uuid REFERENCES draft_orders(id) ON DELETE SET NULL,
  party_size int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Appointments are accessible for POS operations (select)"
  ON appointments FOR SELECT TO anon USING (true);
CREATE POLICY "Appointments are accessible for POS operations (insert)"
  ON appointments FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Appointments are accessible for POS operations (update)"
  ON appointments FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Appointments are accessible for POS operations (delete)"
  ON appointments FOR DELETE TO anon USING (true);

CREATE INDEX IF NOT EXISTS idx_appointments_start_time ON appointments(start_time);
CREATE INDEX IF NOT EXISTS idx_appointments_staff_id ON appointments(staff_id);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status);
CREATE INDEX IF NOT EXISTS idx_appointments_customer_phone ON appointments(customer_phone);

CREATE TABLE IF NOT EXISTS appointment_services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id uuid NOT NULL REFERENCES appointments(id) ON DELETE CASCADE,
  service_id uuid REFERENCES services(id) ON DELETE SET NULL,
  service_name text NOT NULL DEFAULT '',
  price numeric NOT NULL DEFAULT 0,
  duration_minutes int NOT NULL DEFAULT 0,
  is_addon boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE appointment_services ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Appointment services accessible for POS (select)"
  ON appointment_services FOR SELECT TO anon USING (true);
CREATE POLICY "Appointment services accessible for POS (insert)"
  ON appointment_services FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Appointment services accessible for POS (update)"
  ON appointment_services FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Appointment services accessible for POS (delete)"
  ON appointment_services FOR DELETE TO anon USING (true);

CREATE INDEX IF NOT EXISTS idx_appointment_services_appointment ON appointment_services(appointment_id);

CREATE TABLE IF NOT EXISTS customer_risk_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_phone text NOT NULL DEFAULT '',
  customer_name text NOT NULL DEFAULT '',
  incident_type text NOT NULL DEFAULT 'no_show',
  appointment_id uuid REFERENCES appointments(id) ON DELETE CASCADE,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE customer_risk_records ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Risk records accessible for POS (select)"
  ON customer_risk_records FOR SELECT TO anon USING (true);
CREATE POLICY "Risk records accessible for POS (insert)"
  ON customer_risk_records FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Risk records accessible for POS (update)"
  ON customer_risk_records FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Risk records accessible for POS (delete)"
  ON customer_risk_records FOR DELETE TO anon USING (true);

CREATE INDEX IF NOT EXISTS idx_risk_records_phone ON customer_risk_records(customer_phone);
CREATE INDEX IF NOT EXISTS idx_risk_records_type ON customer_risk_records(incident_type);

CREATE TABLE IF NOT EXISTS appointment_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  value text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE appointment_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Settings accessible for POS (select)"
  ON appointment_settings FOR SELECT TO anon USING (true);
CREATE POLICY "Settings accessible for POS (insert)"
  ON appointment_settings FOR INSERT TO anon WITH CHECK (true);
CREATE POLICY "Settings accessible for POS (update)"
  ON appointment_settings FOR UPDATE TO anon USING (true) WITH CHECK (true);
CREATE POLICY "Settings accessible for POS (delete)"
  ON appointment_settings FOR DELETE TO anon USING (true);

INSERT INTO appointment_settings (key, value) VALUES
  ('business_hours_start', '09:00'),
  ('business_hours_end', '19:00'),
  ('slot_duration', '30'),
  ('noshow_threshold_minutes', '15'),
  ('late_cancel_hours', '2'),
  ('risk_observe_noshow', '1'),
  ('risk_observe_late_cancel', '2'),
  ('risk_restrict_noshow', '2'),
  ('risk_blacklist_noshow', '3')
ON CONFLICT (key) DO NOTHING;
