'use client';
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { errorMessage, useI18n } from '@/i18n';

/** Estado común de formularios: envío, error traducido y campos con error. */
export function useSubmit() {
  const { d } = useI18n();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, true>>({});

  async function run<T>(fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ApiError) {
        setError(e.code === 'NETWORK' ? d.common.networkError : errorMessage(d, e.code));
        const issues = (e.details as { issues?: Array<{ path: string }> } | undefined)?.issues ?? [];
        setFieldErrors(Object.fromEntries(issues.map((i) => [i.path, true])));
      } else setError(d.errors.UNKNOWN);
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, fieldErrors, run, setError };
}
