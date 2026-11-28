'use client';
import Link from 'next/link';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthShell } from '@/components/auth-shell';
import { Alert } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { errorMessage, useI18n } from '@/i18n';

function Verify() {
  const { d } = useI18n();
  const token = useSearchParams().get('token') ?? '';
  const [state, setState] = useState<'loading' | 'ok' | string>('loading');
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    api('/auth/verify-email', { method: 'POST', json: { token } })
      .then(() => setState('ok'))
      .catch((e) => setState(e instanceof ApiError ? errorMessage(d, e.code === 'VALIDATION_ERROR' ? 'INVALID_OR_EXPIRED_TOKEN' : e.code) : d.errors.UNKNOWN));
  }, [token, d]);
  return (
    <AuthShell title={d.auth.email}>
      {state === 'loading' && <p className="text-sm text-slate-600">{d.auth.verifyingEmail}</p>}
      {state === 'ok' && <Alert kind="success">{d.auth.emailVerified}</Alert>}
      {state !== 'loading' && state !== 'ok' && <Alert>{state}</Alert>}
      <Link href="/ingresar" className="mt-6 block text-center text-sm font-medium text-brand-600 hover:underline">
        {d.auth.goLogin}
      </Link>
    </AuthShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Verify />
    </Suspense>
  );
}
