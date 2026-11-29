'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AuthShell } from '@/components/auth-shell';
import { Alert, Button, Field, Input } from '@/components/ui';
import { useSubmit } from '@/components/use-form';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n';

export default function LoginPage() {
  const { d } = useI18n();
  const router = useRouter();
  const { busy, error, run, setError } = useSubmit();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [companySlug, setCompanySlug] = useState('');
  const [needsCompany, setNeedsCompany] = useState(false);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [reviewCode, setReviewCode] = useState<string | null>(null);

  async function submitCredentials(e: FormEvent) {
    e.preventDefault();
    const r = await run(() =>
      api<{ challengeId: string; reviewCode?: string }>('/auth/login', {
        method: 'POST',
        json: { identifier, password, ...(companySlug ? { companySlug } : {}) },
      }).catch((err) => {
        if (err?.code === 'COMPANY_REQUIRED') setNeedsCompany(true);
        throw err;
      }),
    );
    if (r) {
      setChallengeId(r.challengeId);
      setReviewCode(r.reviewCode ?? null);
      setCode('');
    }
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => api('/auth/verify-code', { method: 'POST', json: { challengeId, code } }));
    if (ok !== undefined) router.replace('/app');
  }

  if (challengeId) {
    return (
      <AuthShell title={d.auth.codeTitle}>
        <form onSubmit={submitCode} className="space-y-4" noValidate>
          {reviewCode ? (
            <Alert kind="info">
              {d.review.codeNotice} <strong className="font-mono text-base tracking-widest">{reviewCode}</strong>
            </Alert>
          ) : (
            <p className="text-sm text-slate-600">{d.auth.codeHelp}</p>
          )}
          {error && <Alert>{error}</Alert>}
          <Field label={d.auth.code}>
            {(id, desc) => (
              <Input
                id={id}
                aria-describedby={desc}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                pattern="\d{6}"
                required
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                className="text-center font-mono text-2xl tracking-[0.5em]"
              />
            )}
          </Field>
          <Button type="submit" busy={busy} disabled={code.length !== 6} className="w-full">
            {d.auth.verify}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="w-full"
            onClick={() => {
              setChallengeId(null);
              setError(null);
            }}
          >
            {d.auth.useOtherAccount}
          </Button>
        </form>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={d.auth.loginTitle}
      footer={
        <>
          {d.auth.noAccount}{' '}
          <Link href="/registro" className="font-medium text-brand-600 hover:underline">
            {d.auth.register}
          </Link>
        </>
      }
    >
      <form onSubmit={submitCredentials} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label={d.auth.identifier}>
          {(id) => <Input id={id} autoComplete="username" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} />}
        </Field>
        <Field label={d.auth.password}>
          {(id) => <Input id={id} type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        {needsCompany && (
          <Field label={d.auth.company}>
            {(id) => <Input id={id} required value={companySlug} onChange={(e) => setCompanySlug(e.target.value)} />}
          </Field>
        )}
        <div className="flex justify-end">
          <Link href="/recuperar" className="text-sm text-brand-600 hover:underline">
            {d.auth.forgot}
          </Link>
        </div>
        <Button type="submit" busy={busy} className="w-full">
          {d.auth.login}
        </Button>
      </form>
    </AuthShell>
  );
}
