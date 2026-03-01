/*
  # IP-Based Session Tracking

  1. New Tables
    - `account_sessions`
      - `id` (uuid, primary key)
      - `account_id` (uuid, FK to accounts) - the logged-in account
      - `ip_address` (text) - the IP address of the client
      - `session_token` (text, unique) - random token stored in localStorage
      - `created_at` (timestamptz) - when the session was created
      - `expires_at` (timestamptz) - when the session expires

  2. Purpose
    - Track which IP addresses are logged in
    - Each IP/browser must authenticate with an account
    - Sessions expire after 24 hours by default

  3. Security
    - RLS enabled
    - Anon access for session management
*/

CREATE TABLE IF NOT EXISTS account_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  ip_address text NOT NULL DEFAULT '',
  session_token text UNIQUE NOT NULL,
  created_at timestamptz DEFAULT now(),
  expires_at timestamptz DEFAULT (now() + interval '24 hours')
);

CREATE INDEX IF NOT EXISTS idx_account_sessions_token ON account_sessions(session_token);
CREATE INDEX IF NOT EXISTS idx_account_sessions_account ON account_sessions(account_id);

ALTER TABLE account_sessions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read sessions"
  ON account_sessions FOR SELECT
  TO anon
  USING (true);

CREATE POLICY "Anyone can create sessions"
  ON account_sessions FOR INSERT
  TO anon
  WITH CHECK (true);

CREATE POLICY "Anyone can delete sessions"
  ON account_sessions FOR DELETE
  TO anon
  USING (true);

CREATE OR REPLACE FUNCTION login_account(
  p_username text,
  p_password text,
  p_ip_address text DEFAULT '',
  p_session_token text DEFAULT gen_random_uuid()::text
) RETURNS TABLE(
  session_token text,
  account_id uuid,
  username text,
  display_name text,
  role text
) AS $$
DECLARE
  v_account_id uuid;
  v_username text;
  v_display_name text;
  v_role text;
BEGIN
  SELECT a.id, a.username, a.display_name, a.role
  INTO v_account_id, v_username, v_display_name, v_role
  FROM accounts a
  WHERE a.username = p_username
    AND a.password_hash = crypt(p_password, a.password_hash)
    AND a.is_active = true;

  IF v_account_id IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO account_sessions (account_id, ip_address, session_token, expires_at)
  VALUES (v_account_id, p_ip_address, p_session_token, now() + interval '24 hours');

  UPDATE accounts SET last_login = now() WHERE id = v_account_id;

  RETURN QUERY SELECT p_session_token, v_account_id, v_username, v_display_name, v_role;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION validate_session(
  p_session_token text
) RETURNS TABLE(
  account_id uuid,
  username text,
  display_name text,
  role text
) AS $$
BEGIN
  RETURN QUERY
  SELECT s.account_id, a.username, a.display_name, a.role
  FROM account_sessions s
  JOIN accounts a ON a.id = s.account_id
  WHERE s.session_token = p_session_token
    AND s.expires_at > now()
    AND a.is_active = true;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION logout_session(
  p_session_token text
) RETURNS void AS $$
BEGIN
  DELETE FROM account_sessions WHERE session_token = p_session_token;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
