/*
  # Account Management SQL Functions

  1. Functions
    - `create_account` - Creates a new account with a hashed password
    - `update_account_password` - Updates an account's password
    - `verify_account_password` - Verifies a password against stored hash

  2. Purpose
    - Keeps password hashing on the database side using pgcrypto
    - Avoids needing to hash passwords in the frontend
*/

CREATE OR REPLACE FUNCTION create_account(
  p_username text,
  p_display_name text,
  p_password text,
  p_role text DEFAULT 'cashier'
) RETURNS uuid AS $$
DECLARE
  new_id uuid;
BEGIN
  INSERT INTO accounts (username, display_name, password_hash, role)
  VALUES (p_username, p_display_name, crypt(p_password, gen_salt('bf')), p_role)
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION update_account_password(
  p_account_id uuid,
  p_new_password text
) RETURNS void AS $$
BEGIN
  UPDATE accounts
  SET password_hash = crypt(p_new_password, gen_salt('bf'))
  WHERE id = p_account_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION verify_account_password(
  p_username text,
  p_password text
) RETURNS TABLE(id uuid, username text, display_name text, role text, is_active boolean) AS $$
BEGIN
  RETURN QUERY
  SELECT a.id, a.username, a.display_name, a.role, a.is_active
  FROM accounts a
  WHERE a.username = p_username
    AND a.password_hash = crypt(p_password, a.password_hash)
    AND a.is_active = true;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
