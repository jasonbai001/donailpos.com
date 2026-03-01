import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';

interface StoreSettings {
  store_name: string;
  store_subtitle: string;
  logo_url: string;
  theme_color: string;
}

const defaults: StoreSettings = {
  store_name: '美甲工坊',
  store_subtitle: '收银管理系统',
  logo_url: '',
  theme_color: 'rose',
};

let cachedSettings: StoreSettings | null = null;
let listeners: Array<() => void> = [];

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

export function useStoreSettings() {
  const [settings, setSettings] = useState<StoreSettings>(cachedSettings || defaults);
  const [loading, setLoading] = useState(!cachedSettings);

  useEffect(() => {
    const listener = () => {
      if (cachedSettings) setSettings({ ...cachedSettings });
    };
    listeners.push(listener);
    return () => {
      listeners = listeners.filter((l) => l !== listener);
    };
  }, []);

  useEffect(() => {
    if (cachedSettings) return;
    loadSettings();
  }, []);

  async function loadSettings() {
    setLoading(true);
    const { data } = await supabase.from('store_settings').select('key, value');
    if (data) {
      const result = { ...defaults };
      for (const row of data) {
        if (row.key in result) {
          (result as Record<string, string>)[row.key] = row.value;
        }
      }
      cachedSettings = result;
      setSettings(result);
    }
    setLoading(false);
  }

  const updateSettings = useCallback(async (updates: Partial<StoreSettings>) => {
    const promises = Object.entries(updates).map(([key, value]) =>
      supabase.from('store_settings').update({ value, updated_at: new Date().toISOString() }).eq('key', key)
    );
    await Promise.all(promises);
    cachedSettings = { ...(cachedSettings || defaults), ...updates };
    notifyListeners();
  }, []);

  const reload = useCallback(async () => {
    cachedSettings = null;
    await loadSettings();
  }, []);

  return { settings, loading, updateSettings, reload };
}
