'use client';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AuthShell } from '@/components/auth-shell';
import { Alert, Button, Field, Input } from '@/components/ui';
import { useSubmit } from '@/components/use-form';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n';

export default function ForgotPage() {
  const { d } = useI18n();
  const { busy, error, run } = useSubmit();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [review, setReview] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = await run(() => api<{ reviewMode?: boolean }>('/auth/forgot-password', { method: 'POST', json: { email } }));
    if (r !== undefined) {
      setReview(Boolean(r.reviewMode));
      setSent(true);
    }
  }
  return (
    <AuthShell title={d.auth.forgotTitle} footer={<Link href="/ingresar" className="text-brand-600 hover:underline">{d.common.back}</Link>}>
      {sent ? (
        <Alert kind={review ? 'info' : 'success'}>{review ? d.review.forgotNotice : d.auth.forgotSent}</Alert>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-slate-600">{d.auth.forgotHelp}</p>
          {error && <Alert>{error}</Alert>}
          <Field label={d.auth.email}>{(id) => <Input id={id} type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
          <Button type="submit" busy={busy} className="w-full">{d.auth.sendLink}</Button>
        </form>
      )}
    </AuthShell>
  );
}
