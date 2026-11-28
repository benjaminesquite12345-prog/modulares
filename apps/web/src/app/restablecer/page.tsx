'use client';
import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AuthShell } from '@/components/auth-shell';
import { Alert, Button, Field, Input } from '@/components/ui';
import { useSubmit } from '@/components/use-form';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n';

function Reset() {
  const { d } = useI18n();
  const token = useSearchParams().get('token') ?? '';
  const { busy, error, run } = useSubmit();
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  return (
    <AuthShell title={d.auth.resetTitle}>
      {done ? (
        <>
          <Alert kind="success">{d.auth.resetDone}</Alert>
          <Link href="/ingresar" className="mt-6 block text-center text-sm font-medium text-brand-600 hover:underline">{d.auth.goLogin}</Link>
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            let ok = false;
            await run(async () => {
              await api('/auth/reset-password', { method: 'POST', json: { token, password } });
              ok = true;
            });
            if (ok) setDone(true);
          }}
          className="space-y-4"
        >
          {error && <Alert>{error}</Alert>}
          <Field label={d.auth.newPassword} hint={d.auth.passwordHelp}>
            {(id, desc) => <Input id={id} aria-describedby={desc} type="password" autoComplete="new-password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} />}
          </Field>
          <Button type="submit" busy={busy} className="w-full">{d.common.save}</Button>
        </form>
      )}
    </AuthShell>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Reset />
    </Suspense>
  );
}
