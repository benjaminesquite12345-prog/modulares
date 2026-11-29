'use client';
import Link from 'next/link';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { DIMENSION_KEYS, type ComponentRequestView, type DimensionKey, type RequestStatus } from '@modulares/contracts';
import { Alert, Badge, Button, Card, Field, Input, Select } from '@/components/ui';
import { useSession } from '@/components/session';
import { useSubmit } from '@/components/use-form';
import { api, ApiError } from '@/lib/api';
import { formatDimensions, useMaterials } from '@/lib/catalog';
import { errorMessage, useI18n } from '@/i18n';

const TONES: Record<RequestStatus, 'amber' | 'green' | 'slate'> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'slate' };
const NO_DIMS = Object.fromEntries(DIMENSION_KEYS.map((k) => [k, ''])) as Record<DimensionKey, string>;

/**
 * Solicitudes de componentes faltantes (Documento 04 §5). El diseñador
 * solicita; el administrador revisa y, al aprobar, crea el componente oficial.
 */
export default function RequestsPage() {
  const { can } = useSession();
  const { d, locale } = useI18n();
  const manage = can('catalog.manage');
  const mats = useMaterials();
  const [tab, setTab] = useState<RequestStatus | 'ALL'>(manage ? 'PENDING' : 'ALL');
  const [rows, setRows] = useState<ComponentRequestView[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const [draft, setDraft] = useState<{ name: string; description: string; materialId: string; dims: Record<DimensionKey, string> } | null>(null);
  const form = useSubmit();
  const fmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-GT', { dateStyle: 'medium' });

  const load = useCallback(() => {
    setRows(null);
    api<ComponentRequestView[]>(`/catalog/component-requests${tab === 'ALL' ? '' : `?status=${tab}`}`)
      .then(setRows)
      .catch((e) => {
        setRows([]);
        setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) });
      });
  }, [tab, d]);
  useEffect(load, [load]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const ok = await form.run(() =>
      api('/catalog/component-requests', {
        method: 'POST',
        json: { name: draft.name, description: draft.description, proposedMaterialId: draft.materialId || null, dimensions: draft.dims },
      }),
    );
    if (ok) {
      setDraft(null);
      setMsg({ kind: 'success', text: d.catalog.requestSent });
      load();
    }
  }

  async function reject(r: ComponentRequestView) {
    setBusy(r.id);
    setMsg(null);
    try {
      await api(`/catalog/component-requests/${r.id}/reject`, { method: 'POST', json: { note: notes[r.id] ?? '' } });
      setMsg({ kind: 'success', text: d.catalog.requestRejected });
      load();
    } catch (e) {
      setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) });
    } finally {
      setBusy(null);
    }
  }

  if (!manage && !can('catalog.propose')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  const err = (k: string) => (Object.keys(form.fieldErrors).some((f) => f === k || f.startsWith(`${k}.`)) ? d.errors.VALIDATION_ERROR : undefined);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold">{manage ? d.catalog.requestsTitle : d.catalog.myRequests}</h2>
        {can('catalog.propose') && !draft && (
          <Button onClick={() => setDraft({ name: '', description: '', materialId: '', dims: NO_DIMS })}>{d.catalog.requestComponent}</Button>
        )}
      </div>

      {draft && (
        <Card className="p-5">
          <form onSubmit={send} className="grid gap-4 sm:grid-cols-2" noValidate>
            <div className="sm:col-span-2">
              <h3 className="font-semibold">{d.catalog.requestComponent}</h3>
              <p className="mt-1 text-sm text-slate-600">{d.catalog.requestHelp}</p>
            </div>
            <Field label={d.catalog.name} error={err('name')}>
              {(id, desc) => <Input id={id} aria-describedby={desc} required maxLength={200} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
            </Field>
            <Field label={`${d.catalog.suggestedMaterial} (${d.common.optional})`}>
              {(id) => (
                <Select id={id} value={draft.materialId} onChange={(e) => setDraft({ ...draft, materialId: e.target.value })}>
                  <option value="">{d.catalog.noMaterial}</option>
                  {(mats ?? []).map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
                </Select>
              )}
            </Field>
            <div className="sm:col-span-2">
              <Field label={`${d.catalog.description} (${d.common.optional})`}>
                {(id) => <Input id={id} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />}
              </Field>
            </div>
            <fieldset className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium text-slate-700">{d.catalog.dimensions}</legend>
              <p className="text-xs text-slate-500">{d.catalog.requestDimsHint}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {DIMENSION_KEYS.map((k) => (
                  <Field key={k} label={d.catalog.dims[k]} error={err(`dimensions.${k}`)}>
                    {(id, desc) => (
                      <Input
                        id={id}
                        aria-describedby={desc}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="0.01"
                        value={draft.dims[k]}
                        onChange={(e) => setDraft({ ...draft, dims: { ...draft.dims, [k]: e.target.value } })}
                      />
                    )}
                  </Field>
                ))}
              </div>
            </fieldset>
            {form.error && <div className="sm:col-span-2"><Alert>{form.error}</Alert></div>}
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" busy={form.busy}>{d.catalog.sendRequest}</Button>
              <Button type="button" variant="secondary" onClick={() => setDraft(null)}>{d.common.cancel}</Button>
            </div>
          </form>
        </Card>
      )}

      <div role="tablist" className="flex flex-wrap gap-1">
        {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((s) => (
          <Button key={s} role="tab" aria-selected={tab === s} variant={tab === s ? 'primary' : 'secondary'} onClick={() => setTab(s)}>
            {s === 'ALL' ? d.catalog.all : d.catalog.proposalStatuses[s]}
          </Button>
        ))}
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {rows === null && <Card className="p-6 text-center text-sm text-slate-500">{d.common.loading}</Card>}
      {rows?.length === 0 && <Card className="p-6 text-center text-sm text-slate-500">{d.catalog.requestsEmpty}</Card>}
      {rows?.map((r) => {
        const dims = formatDimensions(r.dimensions, d.catalog.dims, locale);
        return (
          <Card key={r.id} className="space-y-3 p-5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-medium">{r.name}</h3>
              <Badge tone={TONES[r.status]}>{d.catalog.proposalStatuses[r.status]}</Badge>
            </div>
            <dl className="grid gap-1 text-sm text-slate-600 sm:grid-cols-2">
              <div><dt className="inline font-medium text-slate-700">{d.catalog.requestedBy}: </dt><dd className="inline">{r.requestedBy.fullName} · {fmt.format(new Date(r.createdAt))}</dd></div>
              <div><dt className="inline font-medium text-slate-700">{d.catalog.suggestedMaterial}: </dt><dd className="inline">{r.proposedMaterial ? `${r.proposedMaterial.name} (${r.proposedMaterial.code})` : '—'}</dd></div>
              <div className="sm:col-span-2"><dt className="inline font-medium text-slate-700">{d.catalog.suggestedDims}: </dt><dd className="inline">{dims || '—'}</dd></div>
            </dl>
            {r.description && <p className="text-sm text-slate-600">{r.description}</p>}
            {r.reviewNote && <p className="text-sm"><span className="font-medium">{d.catalog.reviewNote}: </span>{r.reviewNote}</p>}
            {r.createdComponent && (
              <p className="text-sm">
                <span className="font-medium">{d.catalog.createdComponent}: </span>
                <Link href={`/app/biblioteca/componentes/${r.createdComponent.id}`} className="font-mono text-brand-700 hover:underline">{r.createdComponent.modularCode}</Link>
              </p>
            )}
            {manage && r.status === 'PENDING' && (
              <div className="grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2">
                <div className="flex items-end">
                  <Link
                    href={`/app/biblioteca/solicitudes/${r.id}`}
                    className="inline-flex items-center justify-center rounded-md bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
                  >
                    {d.catalog.reviewAndCreate}
                  </Link>
                </div>
                <div className="space-y-2">
                  <Field label={d.catalog.rejectNote}>
                    {(id) => <Input id={id} maxLength={500} value={notes[r.id] ?? ''} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} />}
                  </Field>
                  <Button variant="danger" disabled={busy === r.id || (notes[r.id] ?? '').trim().length < 3} onClick={() => reject(r)}>{d.catalog.reject}</Button>
                </div>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
