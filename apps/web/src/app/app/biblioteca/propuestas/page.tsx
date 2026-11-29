'use client';
import { useCallback, useEffect, useState } from 'react';
import type { CategoryProposalView } from '@modulares/contracts';
import { Alert, Badge, Button, Card, Field, Input } from '@/components/ui';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { errorMessage, useI18n } from '@/i18n';

type Status = CategoryProposalView['status'];
const TONES: Record<Status, 'amber' | 'green' | 'slate'> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'slate' };

export default function ProposalsPage() {
  const { can } = useSession();
  const { d, locale } = useI18n();
  const manage = can('catalog.manage');
  const [tab, setTab] = useState<Status | 'ALL'>(manage ? 'PENDING' : 'ALL');
  const [rows, setRows] = useState<CategoryProposalView[] | null>(null);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const fmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-GT', { dateStyle: 'medium' });

  const load = useCallback(() => {
    setRows(null);
    api<CategoryProposalView[]>(`/catalog/category-proposals${tab === 'ALL' ? '' : `?status=${tab}`}`)
      .then(setRows)
      .catch((e) => {
        setRows([]);
        setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) });
      });
  }, [tab, d]);
  useEffect(load, [load]);

  async function review(p: CategoryProposalView, action: 'approve' | 'reject') {
    setBusy(p.id);
    setMsg(null);
    try {
      const json = action === 'approve' ? { code: codes[p.id] ?? '' } : { note: notes[p.id] ?? '' };
      await api(`/catalog/category-proposals/${p.id}/${action}`, { method: 'POST', json });
      setMsg({ kind: 'success', text: action === 'approve' ? d.catalog.approved : d.catalog.rejected });
      load();
    } catch (e) {
      setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) });
    } finally {
      setBusy(null);
    }
  }

  if (!manage && !can('catalog.propose')) return <Alert>{d.errors.FORBIDDEN}</Alert>;

  return (
    <div className="space-y-4">
      <h2 className="text-base font-semibold">{manage ? d.catalog.proposalsTitle : d.catalog.myProposals}</h2>
      <div role="tablist" className="flex flex-wrap gap-1">
        {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((s) => (
          <Button key={s} role="tab" aria-selected={tab === s} variant={tab === s ? 'primary' : 'secondary'} onClick={() => setTab(s)}>
            {s === 'ALL' ? d.catalog.all : d.catalog.proposalStatuses[s]}
          </Button>
        ))}
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {rows === null && <Card className="p-6 text-center text-sm text-slate-500">{d.common.loading}</Card>}
      {rows?.length === 0 && <Card className="p-6 text-center text-sm text-slate-500">{d.catalog.proposalsEmpty}</Card>}
      {rows?.map((p) => (
        <Card key={p.id} className="space-y-3 p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-medium">{p.name}</h3>
            <Badge tone={TONES[p.status]}>{d.catalog.proposalStatuses[p.status]}</Badge>
          </div>
          <dl className="grid gap-1 text-sm text-slate-600 sm:grid-cols-3">
            <div><dt className="inline font-medium text-slate-700">{d.catalog.location}: </dt><dd className="inline">{p.parentName ?? d.catalog.none}</dd></div>
            <div><dt className="inline font-medium text-slate-700">{d.catalog.proposedBy}: </dt><dd className="inline">{p.proposedBy.fullName}</dd></div>
            <div><dd>{fmt.format(new Date(p.createdAt))}</dd></div>
          </dl>
          {p.description && <p className="text-sm text-slate-600">{p.description}</p>}
          {p.reviewNote && <p className="text-sm"><span className="font-medium">{d.catalog.reviewNote}: </span>{p.reviewNote}</p>}
          {manage && p.status === 'PENDING' && (
            <div className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Field label={d.catalog.approveCode} hint={d.catalog.categoryCodeHint}>
                  {(id, desc) => <Input id={id} aria-describedby={desc} maxLength={20} value={codes[p.id] ?? ''} onChange={(e) => setCodes({ ...codes, [p.id]: e.target.value })} />}
                </Field>
                <Button busy={busy === p.id} disabled={!(codes[p.id] ?? '').trim()} onClick={() => review(p, 'approve')}>{d.catalog.approve}</Button>
              </div>
              <div className="space-y-2">
                <Field label={d.catalog.rejectNote}>
                  {(id) => <Input id={id} maxLength={500} value={notes[p.id] ?? ''} onChange={(e) => setNotes({ ...notes, [p.id]: e.target.value })} />}
                </Field>
                <Button variant="danger" disabled={busy === p.id || (notes[p.id] ?? '').trim().length < 3} onClick={() => review(p, 'reject')}>{d.catalog.reject}</Button>
              </div>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
