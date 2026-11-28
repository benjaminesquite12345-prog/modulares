'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Card, PageHeader } from '@/components/ui';
import { useSession } from '@/components/session';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n';

export default function Dashboard() {
  const { me, can } = useSession();
  const { d, f } = useI18n();
  const [pending, setPending] = useState<number | null>(null);
  useEffect(() => {
    if (can('users.read')) api<unknown[]>('/admin/memberships?status=PENDING').then((r) => setPending(r.length)).catch(() => setPending(null));
  }, [can]);

  return (
    <>
      <PageHeader
        title={f(d.dashboard.welcome, { name: me.user.fullName.split(' ')[0] ?? '' })}
        subtitle={f(d.dashboard.roleLine, { role: (d.roles as Record<string, string>)[me.membership.role] ?? '', company: me.membership.companyName })}
      />
      <div className="grid gap-4 md:grid-cols-3">
        {pending !== null && (
          <Card className="p-5">
            <p className="text-sm text-slate-600">{d.dashboard.pendingUsers}</p>
            <p className="mt-2 text-3xl font-semibold">{pending}</p>
            <Link href="/app/admin/usuarios" className="mt-3 inline-block text-sm font-medium text-brand-600 hover:underline">{d.dashboard.reviewNow} →</Link>
          </Card>
        )}
        <Card className="p-5 md:col-span-2">
          <h2 className="font-medium">{d.dashboard.phaseTitle}</h2>
          <p className="mt-2 text-sm text-slate-600">{d.dashboard.phaseText}</p>
        </Card>
        <Card className="p-5 md:col-span-3">
          <h2 className="mb-3 font-medium">{d.dashboard.yourPermissions}</h2>
          <ul className="grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
            {me.permissions.map((p) => (
              <li key={p} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand-500" aria-hidden />
                {(d.permissions as Record<string, string>)[p] ?? p}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
