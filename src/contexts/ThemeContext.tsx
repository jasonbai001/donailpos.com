import { createContext, useContext, useEffect, useState } from 'react';
import { useStoreSettings } from '../hooks/useStoreSettings';

interface ThemeColors {
  bg: string;
  bgHover: string;
  text: string;
  border: string;
  shadow: string;
  light: string;
  lighter: string;
}

const THEME_COLORS: Record<string, ThemeColors> = {
  rose: {
    bg: 'bg-rose-500',
    bgHover: 'hover:bg-rose-600',
    text: 'text-rose-500',
    border: 'border-rose-500',
    shadow: 'shadow-rose-200',
    light: 'bg-rose-50',
    lighter: 'bg-rose-100',
  },
  blue: {
    bg: 'bg-blue-500',
    bgHover: 'hover:bg-blue-600',
    text: 'text-blue-500',
    border: 'border-blue-500',
    shadow: 'shadow-blue-200',
    light: 'bg-blue-50',
    lighter: 'bg-blue-100',
  },
  emerald: {
    bg: 'bg-emerald-500',
    bgHover: 'hover:bg-emerald-600',
    text: 'text-emerald-500',
    border: 'border-emerald-500',
    shadow: 'shadow-emerald-200',
    light: 'bg-emerald-50',
    lighter: 'bg-emerald-100',
  },
  amber: {
    bg: 'bg-amber-500',
    bgHover: 'hover:bg-amber-600',
    text: 'text-amber-500',
    border: 'border-amber-500',
    shadow: 'shadow-amber-200',
    light: 'bg-amber-50',
    lighter: 'bg-amber-100',
  },
  purple: {
    bg: 'bg-purple-500',
    bgHover: 'hover:bg-purple-600',
    text: 'text-purple-500',
    border: 'border-purple-500',
    shadow: 'shadow-purple-200',
    light: 'bg-purple-50',
    lighter: 'bg-purple-100',
  },
};

interface ThemeContextValue {
  themeColor: string;
  colors: ThemeColors;
}

const ThemeContext = createContext<ThemeContextValue>({
  themeColor: 'rose',
  colors: THEME_COLORS.rose,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const { settings } = useStoreSettings();
  const [themeColor, setThemeColor] = useState('rose');

  useEffect(() => {
    const color = settings.theme_color || 'rose';
    setThemeColor(color);
    document.documentElement.setAttribute('data-theme', color);
  }, [settings.theme_color]);

  const colors = THEME_COLORS[themeColor] || THEME_COLORS.rose;

  return (
    <ThemeContext.Provider value={{ themeColor, colors }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}

export { THEME_COLORS };
