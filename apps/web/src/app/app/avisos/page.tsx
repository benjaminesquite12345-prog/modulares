'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { NotificationItem } from '@modulares/contracts';
import { Badge, Button, Card, PageHeader } from '@/components/ui';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n';

/** Avisos de la persona (Fase 3: configuraciones de prueba publicadas por un diseñador). */
export default function NoticesPage() {
  const { d, f, locale } = useI18n();
  const t = d.notifications;
  const [data, setData] = useState<{ unread: number; items: NotificationItem[] } | null>(null);
  const dfmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-GT', { dateStyle: 'medium', timeStyle: 'short' });
  const load = useCallback(() => {
    api<{ unread: number; items: NotificationItem[] }>('/notifications').then(setData).catch(() => setData({ unread: 0, items: [] }));
  }, []);
  useEffect(load, [load]);
  const href = (n: NotificationItem) => (n.entityType === 'configuration' && n.entityId ? `/app/modulos/configuraciones/${n.entityId}` : null);
  async function read(n: NotificationItem) {
    if (!n.readAt) await api(`/notifications/${n.id}/read`, { method: 'POST', json: {} }).catch(() => undefined);
    window.dispatchEvent(new Event('modulares-notifications'));
  }
  async function readAll() {
    await api('/notifications/read-all', { method: 'POST', json: {} }).catch(() => undefined);
    window.dispatchEvent(new Event('modulares-notifications'));
    load();
  }
  return (
    <>
      <PageHeader title={t.title} subtitle={data ? f(t.unread, { n: data.unread }) : undefined}>
        {data && data.unread > 0 && <Button variant="secondary" onClick={readAll}>{t.markAll}</Button>}
      </PageHeader>
      {!data ? (
        <Card className="p-6 text-sm text-slate-500">{d.common.loading}</Card>
      ) : data.items.length === 0 ? (
        <Card className="p-6 text-center text-sm text-slate-500">{t.empty}</Card>
      ) : (
        <Card>
          <ul className="divide-y divide-slate-100">
            {data.items.map((n) => (
              <li key={n.id} className={`flex flex-wrap items-center gap-3 px-5 py-3 text-sm ${n.readAt ? '' : 'bg-brand-50/50'}`}>
                {!n.readAt && <Badge tone="brand">●</Badge>}
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{n.title}</p>
                  {n.body && <p className="text-slate-600">{n.body}</p>}
                  <p className="text-xs text-slate-500">{dfmt.format(new Date(n.createdAt))}</p>
                </div>
                {href(n) && <Link href={href(n)!} onClick={() => read(n)} className="rounded-md border border-slate-300 px-3 py-1.5 hover:bg-slate-50">{t.open}</Link>}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
