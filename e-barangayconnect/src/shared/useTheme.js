import { useCallback, useEffect, useState } from 'react';

const THEME_STORAGE_KEY = 'theme';

function getSystemTheme() {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

function getSavedTheme() {
  try {
    const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
    return savedTheme === 'dark' || savedTheme === 'light' ? savedTheme : null;
  } catch (error) {
    console.error('Unable to read the saved theme preference.', error);
    return null;
  }
}

export function initializeTheme() {
  const theme = getSavedTheme() || getSystemTheme();
  document.documentElement.setAttribute('data-theme', theme);
  return theme;
}

function saveTheme(theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (error) {
    console.error('Unable to save the theme preference.', error);
  }
}

function useTheme() {
  const [theme, setTheme] = useState(
    () => document.documentElement.getAttribute('data-theme') || initializeTheme()
  );

  const toggleTheme = useCallback(() => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', nextTheme);
    saveTheme(nextTheme);
    setTheme(nextTheme);
  }, [theme]);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;

    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const updateSystemTheme = (event) => {
      if (!getSavedTheme()) {
        const nextTheme = event.matches ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', nextTheme);
        setTheme(nextTheme);
      }
    };

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', updateSystemTheme);
      return () => mediaQuery.removeEventListener('change', updateSystemTheme);
    }

    mediaQuery.addListener(updateSystemTheme);
    return () => mediaQuery.removeListener(updateSystemTheme);
  }, []);

  return { theme, toggleTheme };
}

export default useTheme;
