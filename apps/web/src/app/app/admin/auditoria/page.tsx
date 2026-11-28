'use client';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, PageHeader, Select } from '@/components/ui';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { errorMessage, useI18n } from '@/i18n';

interface Entry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  ip: string | null;
  occurredAt: string;
  actor: { fullName: string; username: string } | null;
}

const PAGE = 50;

export default function AuditPage() {
  const { can } = useSession();
  const { d, locale } = useI18n();
  const [action, setAction] = useState('');
  const [rows, setRows] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchPage = useCallback(
    async (before?: string) => {
      setLoading(true);
      setError(null);
      const q = new URLSearchParams({ limit: String(PAGE) });
      if (action) q.set('action', action);
      if (before) q.set('before', before);
      try {
        const page = await api<Entry[]>(`/admin/audit?${q}`);
        setRows((prev) => (before ? [...prev, ...page] : page));
        setHasMore(page.length === PAGE);
      } catch (e) {
        setError(errorMessage(d, e instanceof ApiError ? e.code : undefined));
      } finally {
        setLoading(false);
      }
    },
    [action, d],
  );
  useEffect(() => {
    void fetchPage();
  }, [fetchPage]);

  if (!can('audit.read')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  const fmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-GT', { dateStyle: 'short', timeStyle: 'medium' });
  const detail = (e: Entry) => {
    const parts = [e.before ? `${JSON.stringify(e.before)} →` : '', e.after ? JSON.stringify(e.after) : '', e.reason ? `(${e.reason})` : ''];
    return parts.filter(Boolean).join(' ');
  };

  return (
    <>
      <PageHeader title={d.audit.title} subtitle={d.audit.subtitle}>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-slate-600">{d.audit.filter}</span>
          <Select value={action} onChange={(e) => setAction(e.target.value)} className="w-56">
            <option value="">{d.audit.all}</option>
            {Object.entries(d.auditActions).map(([a, label]) => <option key={a} value={a}>{label}</option>)}
          </Select>
        </label>
      </PageHeader>
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">{d.audit.when}</th>
              <th className="px-4 py-3 font-medium">{d.audit.who}</th>
              <th className="px-4 py-3 font-medium">{d.audit.action}</th>
              <th className="px-4 py-3 font-medium">{d.audit.entity}</th>
              <th className="px-4 py-3 font-medium">{d.audit.detail}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((e) => (
              <tr key={e.id} className="align-top">
                <td className="whitespace-nowrap px-4 py-2.5 text-slate-600">{fmt.format(new Date(e.occurredAt))}</td>
                <td className="px-4 py-2.5">{e.actor ? e.actor.fullName : <span className="text-slate-400">{d.audit.system}</span>}</td>
                <td className="px-4 py-2.5">
                  <div>{(d.auditActions as Record<string, string>)[e.action] ?? e.action}</div>
                  <div className="font-mono text-[11px] text-slate-400">{e.action}</div>
                </td>
                <td className="px-4 py-2.5 text-slate-600">{e.entityType}</td>
                <td className="max-w-md truncate px-4 py-2.5 font-mono text-xs text-slate-600" title={detail(e)}>{detail(e)}</td>
              </tr>
            ))}
            {!loading && rows.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">{d.common.empty}</td></tr>}
            {loading && <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-500">{d.common.loading}</td></tr>}
          </tbody>
        </table>
      </Card>
      {hasMore && !loading && (
        <div className="mt-4 text-center">
          <Button variant="secondary" onClick={() => fetchPage(rows[rows.length - 1]?.occurredAt)}>{d.audit.more}</Button>
        </div>
      )}
    </>
  );
}
