'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Locale } from '@modulares/contracts';
import { es, type Dict } from './es';
import { en } from './en';

const DICTS: Record<Locale, Dict> = { es, en };
import { LOCALE_COOKIE } from './constants';
export { LOCALE_COOKIE };

interface I18n {
  locale: Locale;
  d: Dict;
  setLocale: (l: Locale) => void;
  /** Sustituye {variables} en un texto. */
  f: (text: string, vars: Record<string, string | number>) => string;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ initial, children }: { initial: Locale; children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initial);
  const setLocale = useCallback((l: Locale) => {
    document.cookie = `${LOCALE_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`;
    setLocaleState(l);
  }, []);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  const value = useMemo<I18n>(
    () => ({
      locale,
      d: DICTS[locale],
      setLocale,
      f: (text, vars) => text.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? '')),
    }),
    [locale, setLocale],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error('useI18n fuera de I18nProvider');
  return v;
}

export function errorMessage(d: Dict, code: string | undefined): string {
  return (code && (d.errors as Record<string, string>)[code]) || d.errors.UNKNOWN;
}
