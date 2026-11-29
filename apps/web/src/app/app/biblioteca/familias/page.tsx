'use client';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { INITIAL_FAMILY_NAMES, type FamilyView } from '@modulares/contracts';
import { Alert, Badge, Button, Card, Field, Input } from '@/components/ui';
import { useSession } from '@/components/session';
import { useSubmit } from '@/components/use-form';
import { api, ApiError } from '@/lib/api';
import { errorMessage, useI18n } from '@/i18n';

type Draft = { id?: string; code: string; name: string; description: string };
const EMPTY: Draft = { code: '', name: '', description: '' };

/** Familias de mobiliario (Documento 03 §5): el administrador las crea; todos con acceso a la biblioteca las consultan. */
export default function FamiliesPage() {
  const { can } = useSession();
  const { d } = useI18n();
  const manage = can('catalog.manage');
  const [status, setStatus] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<FamilyView[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const form = useSubmit();

  const load = useCallback(() => {
    const params = new URLSearchParams({ status });
    if (q.trim()) params.set('q', q.trim());
    api<FamilyView[]>(`/catalog/families?${params}`)
      .then(setRows)
      .catch((e) => {
        setRows([]);
        setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) });
      });
  }, [status, q, d]);
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const body = { code: draft.code, name: draft.name, description: draft.description };
    const ok = await form.run(() =>
      draft.id ? api(`/catalog/families/${draft.id}`, { method: 'PATCH', json: body }) : api('/catalog/families', { method: 'POST', json: body }),
    );
    if (ok) {
      setDraft(null);
      setMsg({ kind: 'success', text: d.common.saved });
      load();
    }
  }

  async function toggle(m: FamilyView) {
    setMsg(null);
    try {
      await api(`/catalog/families/${m.id}/${m.status === 'ACTIVE' ? 'archive' : 'restore'}`, { method: 'POST', json: {} });
      setMsg({ kind: 'success', text: d.common.saved });
      load();
    } catch (e) {
      setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) });
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full max-w-xs">
          <Input type="search" aria-label={d.catalog.search} placeholder={d.catalog.search} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div role="group" aria-label={d.catalog.status} className="flex gap-1">
          {(['ACTIVE', 'ARCHIVED'] as const).map((s) => (
            <Button key={s} variant={status === s ? 'primary' : 'secondary'} aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === 'ACTIVE' ? d.catalog.active : d.catalog.archived}
            </Button>
          ))}
        </div>
        <div className="flex-1" />
        {manage && !draft && <Button onClick={() => setDraft(EMPTY)}>{d.catalog.newFamily}</Button>}
      </div>
      {!manage && <Alert kind="info">{d.catalog.readOnly}</Alert>}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      {manage && !draft && rows && status === 'ACTIVE' && !q && (() => {
        const missing = INITIAL_FAMILY_NAMES.filter((n) => !rows.some((r) => r.name.toLowerCase() === n.toLowerCase()));
        return missing.length > 0 ? (
          <Card className="space-y-2 p-4">
            <h2 className="text-sm font-semibold">{d.catalog.initialFamilies}</h2>
            <p className="text-xs text-slate-500">{d.catalog.initialFamiliesHelp}</p>
            <div className="flex flex-wrap gap-2">
              {missing.map((n) => (
                <Button key={n} variant="secondary" onClick={() => setDraft({ ...EMPTY, name: n })}>+ {n}</Button>
              ))}
            </div>
          </Card>
        ) : null;
      })()}

      {draft && (
        <Card className="p-5">
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2" noValidate>
            <h2 className="text-base font-semibold sm:col-span-2">{draft.id ? d.catalog.editFamily : d.catalog.newFamily}</h2>
            <Field label={d.catalog.code} hint={d.catalog.codeHint} error={form.fieldErrors.code ? d.errors.VALIDATION_ERROR : undefined}>
              {(id, desc) => <Input id={id} aria-describedby={desc} required maxLength={20} value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />}
            </Field>
            <Field label={d.catalog.name} error={form.fieldErrors.name ? d.errors.VALIDATION_ERROR : undefined}>
              {(id, desc) => <Input id={id} aria-describedby={desc} required maxLength={150} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
            </Field>
            <div className="sm:col-span-2">
              <Field label={`${d.catalog.description} (${d.common.optional})`}>
                {(id) => <Input id={id} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />}
              </Field>
            </div>
            {form.error && <div className="sm:col-span-2"><Alert>{form.error}</Alert></div>}
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" busy={form.busy}>{d.common.save}</Button>
              <Button type="button" variant="secondary" onClick={() => setDraft(null)}>{d.common.cancel}</Button>
            </div>
          </form>
        </Card>
      )}

      <Card className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">{d.catalog.code}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.name}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.description}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.compatibleComponents}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.status}</th>
              {manage && <th className="px-4 py-3 text-right font-medium">{d.common.actions}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows === null && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{d.common.loading}</td></tr>}
            {rows?.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{q || status === 'ARCHIVED' ? d.common.empty : d.catalog.familiesEmpty}</td></tr>}
            {rows?.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3 font-mono text-xs">{m.code}</td>
                <td className="px-4 py-3 font-medium">{m.name}</td>
                <td className="px-4 py-3 text-slate-600">{m.description ?? '—'}</td>
                <td className="px-4 py-3">
                  {m.componentCount > 0 ? (
                    <Link href={`/app/biblioteca?familyId=${m.id}`} className="text-brand-700 hover:underline">
                      {m.componentCount} · {d.catalog.seeComponents}
                    </Link>
                  ) : (
                    <span className="text-slate-500">0</span>
                  )}
                </td>
                <td className="px-4 py-3"><Badge tone={m.status === 'ACTIVE' ? 'green' : 'slate'}>{d.catalog.statuses[m.status]}</Badge></td>
                {manage && (
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      {m.status === 'ACTIVE' && (
                        <Button variant="secondary" onClick={() => setDraft({ id: m.id, code: m.code, name: m.name, description: m.description ?? '' })}>
                          {d.catalog.edit}
                        </Button>
                      )}
                      <Button variant={m.status === 'ACTIVE' ? 'danger' : 'secondary'} onClick={() => toggle(m)}>
                        {m.status === 'ACTIVE' ? d.catalog.archive : d.catalog.restore}
                      </Button>
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
