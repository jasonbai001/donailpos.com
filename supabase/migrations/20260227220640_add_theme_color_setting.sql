/*
  # Add Theme Color Setting

  1. Changes
    - Add theme_color setting to store_settings table
    - Default value is 'rose' (current color scheme)
  
  2. Available Colors
    - rose (default)
    - blue
    - emerald
    - amber
    - purple
*/

-- Insert theme_color setting if it doesn't exist
INSERT INTO store_settings (key, value)
VALUES ('theme_color', 'rose')
ON CONFLICT (key) DO NOTHING;
