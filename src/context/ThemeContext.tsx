import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Capacitor } from '@capacitor/core';

export type ThemePreference = 'auto' | 'light' | 'dark';
export type ResolvedTheme = 'light' | 'dark';

const STORAGE_KEY = 'ssg_app_theme_pref_v1';

interface ThemeContextValue {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
  isAppEnvironment: boolean;
  autoReason: 'system' | 'night' | 'day';
  setPreference: (next: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function detectAppEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (Capacitor.isNativePlatform() || window.location.protocol === 'capacitor:') {
      return true;
    }
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    if (isStandalone) return true;
    // Allow mobile app-shell viewports to access app appearance settings while hiding it on desktop website
    return window.innerWidth < 768;
  } catch {
    return false;
  }
}

function readStoredPreference(): ThemePreference {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'auto';
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'auto') return raw;
  } catch {
    // Ignore storage access issues
  }
  return 'auto';
}

function computeAutoResolution(): { resolved: ResolvedTheme; reason: 'system' | 'night' | 'day' } {
  if (typeof window !== 'undefined') {
    try {
      if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
        return { resolved: 'dark', reason: 'system' };
      }
    } catch {
      // Ignore media query errors
    }
  }
  const hour = new Date().getHours();
  if (hour >= 19 || hour < 6) {
    return { resolved: 'dark', reason: 'night' };
  }
  return { resolved: 'light', reason: 'day' };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [isAppEnvironment, setIsAppEnvironment] = useState<boolean>(() => detectAppEnvironment());
  const [preference, setPreferenceState] = useState<ThemePreference>(() =>
    detectAppEnvironment() ? readStoredPreference() : 'auto'
  );
  const [autoResolution, setAutoResolution] = useState<{
    resolved: ResolvedTheme;
    reason: 'system' | 'night' | 'day';
  }>(() => computeAutoResolution());

  useEffect(() => {
    const syncEnv = () => {
      setIsAppEnvironment(detectAppEnvironment());
    };
    window.addEventListener('resize', syncEnv, { passive: true });
    return () => window.removeEventListener('resize', syncEnv);
  }, []);

  useEffect(() => {
    const refreshAuto = () => {
      setAutoResolution(computeAutoResolution());
    };
    refreshAuto();

    const mq =
      typeof window !== 'undefined' && window.matchMedia
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    const onMqChange = () => refreshAuto();
    if (mq) {
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', onMqChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(onMqChange);
      }
    }

    const onVisibility = () => {
      if (!document.hidden) refreshAuto();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const interval = window.setInterval(refreshAuto, 60_000);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
      if (mq) {
        if (typeof mq.removeEventListener === 'function') {
          mq.removeEventListener('change', onMqChange);
        } else if (typeof mq.removeListener === 'function') {
          mq.removeListener(onMqChange);
        }
      }
    };
  }, []);

  // Website / Desktop always runs silently in Auto mode without exposing theme settings
  const effectivePreference: ThemePreference = isAppEnvironment ? preference : 'auto';
  const resolvedTheme: ResolvedTheme =
    effectivePreference === 'auto' ? autoResolution.resolved : effectivePreference;
  const isDark = resolvedTheme === 'dark';

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      root.style.colorScheme = 'dark';
    } else {
      root.classList.remove('dark');
      root.style.colorScheme = 'light';
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0B1120' : '#0F172A');
    }
  }, [isDark]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference: effectivePreference,
      resolvedTheme,
      isDark,
      isAppEnvironment,
      autoReason: autoResolution.reason,
      setPreference,
    }),
    [effectivePreference, resolvedTheme, isDark, isAppEnvironment, autoResolution.reason, setPreference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used inside ThemeProvider');
  }
  return ctx;
}
