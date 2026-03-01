/*
  # Store Settings & Account Management

  1. New Tables
    - `store_settings`
      - `id` (uuid, primary key)
      - `key` (text, unique) - setting identifier (e.g., 'store_name', 'store_subtitle', 'logo_url')
      - `value` (text) - setting value
      - `updated_at` (timestamptz) - last update time
    - `accounts`
      - `id` (uuid, primary key)
      - `username` (text, unique) - login username
      - `display_name` (text) - display name
      - `password_hash` (text) - hashed password
      - `role` (text) - 'admin' or 'cashier'
      - `is_active` (boolean) - whether account is active
      - `last_login` (timestamptz) - last login timestamp
      - `created_at` (timestamptz)

  2. Seed Data
    - Default store settings: store_name, store_subtitle, logo_url
    - Default admin account (admin/admin123)

  3. Security
    - RLS enabled on both tables
    - Policies allow authenticated users to read/update store_settings
    - Policies allow authenticated users to manage accounts
    - Since this is a POS system without Supabase Auth (local accounts), we use anon key access
*/

CREATE TABLE IF NOT EXISTS store_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  value text NOT NULL DEFAULT '',
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read store settings"
  ON store_settings FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Anyone can update store settings"
  ON store_settings FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Anyone can insert store settings"
  ON store_settings FOR INSERT
  TO anon
  WITH CHECK (true);

INSERT INTO store_settings (key, value) VALUES
  ('store_name', '美甲工坊'),
  ('store_subtitle', '收银管理系统'),
  ('logo_url', '')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text UNIQUE NOT NULL,
  display_name text NOT NULL DEFAULT '',
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'cashier',
  is_active boolean NOT NULL DEFAULT true,
  last_login timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read accounts"
  ON accounts FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Anyone can insert accounts"
  ON accounts FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Anyone can update accounts"
  ON accounts FOR UPDATE
  TO anon
  USING (true)
  WITH CHECK (true);

CREATE POLICY "Anyone can delete accounts"
  ON accounts FOR DELETE
  TO anon
  USING (true);

CREATE EXTENSION IF NOT EXISTS pgcrypto;

INSERT INTO accounts (username, display_name, password_hash, role) VALUES
  ('admin', '管理员', crypt('admin123', gen_salt('bf')), 'admin')
ON CONFLICT (username) DO NOTHING;
