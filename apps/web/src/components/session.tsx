'use client';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import type { MeResponse } from '@modulares/contracts';
import { api, ApiError } from '@/lib/api';
import { useI18n } from '@/i18n';

interface Session {
  me: MeResponse;
  logout: () => Promise<void>;
  can: (permission: string) => boolean;
}

const Ctx = createContext<Session | null>(null);

/** Carga la sesión desde el servidor. Sin sesión válida, envía a /ingresar. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { d } = useI18n();
  const [me, setMe] = useState<MeResponse | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    api<MeResponse>('/auth/me')
      .then(setMe)
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace('/ingresar');
        else setFailed(true);
      });
  }, [router]);
  useEffect(load, [load]);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.replace('/ingresar');
  }, [router]);

  if (failed) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 text-sm text-slate-600">
        <p>{d.common.networkError}</p>
        <button className="font-medium text-brand-600 hover:underline" onClick={load}>{d.common.retry}</button>
      </div>
    );
  }
  if (!me) return <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">{d.common.loading}</div>;
  return <Ctx.Provider value={{ me, logout, can: (p) => me.permissions.includes(p) }}>{children}</Ctx.Provider>;
}

export function useSession(): Session {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession fuera de SessionProvider');
  return v;
}
