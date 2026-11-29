'use client';
import { useCallback, useEffect, useState } from 'react';
import { MEMBERSHIP_STATUSES, type MembershipStatus } from '@modulares/contracts';
import { ROLE_CODES, type RoleCode } from '@modulares/permissions';
import { Alert, Badge, Button, Card, PageHeader, Select } from '@/components/ui';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { errorMessage, useI18n } from '@/i18n';

interface Row {
  id: string;
  status: MembershipStatus;
  createdAt: string;
  role: RoleCode | null;
  user: { id: string; fullName: string; username: string; email: string; phone: string | null; emailVerified: string | null };
}

const TONES: Record<MembershipStatus, 'amber' | 'green' | 'red' | 'slate'> = { PENDING: 'amber', ACTIVE: 'green', BLOCKED: 'red', DEACTIVATED: 'slate', REJECTED: 'slate' };

export default function UsersPage() {
  const { me, can } = useSession();
  const { d, locale } = useI18n();
  const [tab, setTab] = useState<MembershipStatus>('PENDING');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [roleFor, setRoleFor] = useState<Record<string, RoleCode>>({});

  const load = useCallback(() => {
    setRows(null);
    api<Row[]>(`/admin/memberships?status=${tab}`)
      .then(setRows)
      .catch((e) => {
        setRows([]);
        setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) });
      });
  }, [tab, d]);
  useEffect(load, [load]);

  async function act(row: Row, path: string, body?: unknown, success?: string) {
    setBusyId(row.id);
    setMsg(null);
    try {
      const r = await api<{ reviewLink?: string } | undefined>(`/admin/memberships/${row.id}/${path}`, { method: 'POST', json: body ?? {} });
      setMsg({
        kind: 'success',
        text: r?.reviewLink ? `${d.review.resetNotice} ${window.location.origin}${r.reviewLink}` : (success ?? d.users.done),
      });
      load();
    } catch (e) {
      setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) });
    } finally {
      setBusyId(null);
    }
  }

  const roleName = (r: string | null) => (r ? (d.roles as Record<string, string>)[r] : '—');
  const fmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-GT', { dateStyle: 'medium' });

  if (!can('users.read')) return <Alert>{d.errors.FORBIDDEN}</Alert>;

  return (
    <>
      <PageHeader title={d.users.title} subtitle={d.users.subtitle} />
      <div role="tablist" className="mb-4 flex flex-wrap gap-1 border-b border-slate-200">
        {MEMBERSHIP_STATUSES.map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={tab === s}
            onClick={() => setTab(s)}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${tab === s ? 'border-brand-600 font-medium text-brand-700' : 'border-transparent text-slate-600 hover:text-ink'}`}
          >
            {d.users.tabs[s]}
          </button>
        ))}
      </div>
      {msg && <div className="mb-4"><Alert kind={msg.kind}>{msg.text}</Alert></div>}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">{d.users.name}</th>
              <th className="px-4 py-3 font-medium">{d.users.email}</th>
              <th className="px-4 py-3 font-medium">{d.users.role}</th>
              <th className="px-4 py-3 font-medium">{d.users.status}</th>
              <th className="px-4 py-3 font-medium">{d.users.registered}</th>
              <th className="px-4 py-3 text-right font-medium">{d.common.actions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows === null && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{d.common.loading}</td></tr>
            )}
            {rows?.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{d.common.empty}</td></tr>
            )}
            {rows?.map((r) => {
              const self = r.id === me.membership.id;
              const selected = roleFor[r.id] ?? r.role ?? 'DESIGNER';
              const busy = busyId === r.id;
              return (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-3">
                    <div className="font-medium">{r.user.fullName} {self && <Badge tone="brand">{d.users.you}</Badge>}</div>
                    <div className="text-xs text-slate-500">@{r.user.username}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{r.user.email}</div>
                    <div className={`text-xs ${r.user.emailVerified ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {r.user.emailVerified ? d.users.emailVerified : d.users.emailNotVerified}
                    </div>
                  </td>
                  <td className="px-4 py-3">{roleName(r.role)}</td>
                  <td className="px-4 py-3"><Badge tone={TONES[r.status]}>{d.users.statuses[r.status]}</Badge></td>
                  <td className="px-4 py-3 text-slate-600">{fmt.format(new Date(r.createdAt))}</td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      {(r.status === 'PENDING' || (r.status !== 'REJECTED' && can('users.manage') && !self)) && (
                        <Select
                          aria-label={r.status === 'PENDING' ? d.users.approveAs : d.users.changeRole}
                          value={selected}
                          onChange={(e) => setRoleFor({ ...roleFor, [r.id]: e.target.value as RoleCode })}
                          className="w-auto py-1.5"
                        >
                          {ROLE_CODES.map((c) => <option key={c} value={c}>{roleName(c)}</option>)}
                        </Select>
                      )}
                      {r.status === 'PENDING' && can('users.approve') && (
                        <>
                          <Button busy={busy} onClick={() => act(r, 'approve', { role: selected })}>{d.users.approve}</Button>
                          <Button variant="danger" disabled={busy} onClick={() => act(r, 'reject')}>{d.users.reject}</Button>
                        </>
                      )}
                      {r.status !== 'PENDING' && r.status !== 'REJECTED' && can('users.manage') && !self && (
                        <>
                          {selected !== r.role && <Button busy={busy} onClick={() => act(r, 'role', { role: selected })}>{d.users.changeRole}</Button>}
                          {r.status === 'ACTIVE' ? (
                            <>
                              <Button variant="danger" disabled={busy} onClick={() => act(r, 'block')}>{d.users.block}</Button>
                              <Button variant="secondary" disabled={busy} onClick={() => act(r, 'deactivate')}>{d.users.deactivate}</Button>
                            </>
                          ) : (
                            <Button variant="secondary" disabled={busy} onClick={() => act(r, 'reactivate')}>{d.users.reactivate}</Button>
                          )}
                          {can('users.reset_access') && (
                            <Button variant="ghost" disabled={busy} onClick={() => act(r, 'reset-access', undefined, d.users.resetSent)}>{d.users.resetAccess}</Button>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </>
  );
}
