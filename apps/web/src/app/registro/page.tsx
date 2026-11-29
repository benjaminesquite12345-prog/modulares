'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthShell } from '@/components/auth-shell';
import { Alert, Button, Field, Input } from '@/components/ui';
import { useSubmit } from '@/components/use-form';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n';

const DEFAULT_COMPANY = process.env.NEXT_PUBLIC_DEFAULT_COMPANY_SLUG ?? '';

export default function RegisterPage() {
  const { d, locale } = useI18n();
  const { busy, error, fieldErrors, run } = useSubmit();
  const [done, setDone] = useState(false);
  const [reviewLink, setReviewLink] = useState<string | null>(null);
  const [form, setForm] = useState({ companySlug: DEFAULT_COMPANY, fullName: '', username: '', email: '', password: '', phone: '' });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = await run(() => api<{ reviewLink?: string }>('/auth/register', { method: 'POST', json: { ...form, phone: form.phone || undefined, locale } }));
    if (r !== undefined) {
      setReviewLink(r.reviewLink ?? null);
      setDone(true);
    }
  }

  if (done) {
    return (
      <AuthShell title={d.auth.registeredTitle}>
        {reviewLink ? (
          <div className="space-y-3">
            <Alert kind="info">{d.review.registerNotice}</Alert>
            <Link href={reviewLink} className="block rounded-md bg-brand-600 px-3.5 py-2 text-center text-sm font-medium text-white hover:bg-brand-700">
              {d.review.confirmEmail}
            </Link>
          </div>
        ) : (
          <Alert kind="success">{d.auth.registeredText}</Alert>
        )}
        <Link href="/ingresar" className="mt-6 block text-center text-sm font-medium text-brand-600 hover:underline">
          {d.auth.goLogin}
        </Link>
      </AuthShell>
    );
  }

  const err = (k: string) => (fieldErrors[k] ? d.errors.VALIDATION_ERROR : undefined);
  return (
    <AuthShell
      title={d.auth.registerTitle}
      footer={
        <>
          {d.auth.haveAccount}{' '}
          <Link href="/ingresar" className="font-medium text-brand-600 hover:underline">
            {d.auth.loginTitle}
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <Alert>{error}</Alert>}
        <Field label={d.auth.company} error={err('companySlug')} hint={d.settings.identifierHelp}>
          {(id, desc) => <Input id={id} aria-describedby={desc} required value={form.companySlug} onChange={set('companySlug')} />}
        </Field>
        <Field label={d.auth.fullName} error={err('fullName')}>
          {(id) => <Input id={id} autoComplete="name" required minLength={2} value={form.fullName} onChange={set('fullName')} />}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={d.auth.username} error={err('username')}>
            {(id) => <Input id={id} autoComplete="username" required minLength={3} value={form.username} onChange={set('username')} />}
          </Field>
          <Field label={`${d.auth.phone} (${d.common.optional})`} error={err('phone')}>
            {(id) => <Input id={id} type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} />}
          </Field>
        </div>
        <Field label={d.auth.email} error={err('email')}>
          {(id) => <Input id={id} type="email" autoComplete="email" required value={form.email} onChange={set('email')} />}
        </Field>
        <Field label={d.auth.password} hint={d.auth.passwordHelp} error={err('password') && d.auth.passwordHelp}>
          {(id, desc) => (
            <Input id={id} aria-describedby={desc} type="password" autoComplete="new-password" required minLength={10} value={form.password} onChange={set('password')} />
          )}
        </Field>
        <Button type="submit" busy={busy} className="w-full">
          {d.auth.createAccount}
        </Button>
      </form>
    </AuthShell>
  );
}
