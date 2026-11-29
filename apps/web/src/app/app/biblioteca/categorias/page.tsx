'use client';
import { type FormEvent, useState } from 'react';
import type { CategoryView } from '@modulares/contracts';
import { Alert, Badge, Button, Card, Field, Input, Select } from '@/components/ui';
import { useSession } from '@/components/session';
import { useSubmit } from '@/components/use-form';
import { api, ApiError } from '@/lib/api';
import { asTree, useCategories } from '@/lib/catalog';
import { errorMessage, useI18n } from '@/i18n';

type Draft = { id?: string; code: string; name: string; description: string; parentId: string; sortOrder: string };
const EMPTY: Draft = { code: '', name: '', description: '', parentId: '', sortOrder: '0' };

export default function CategoriesPage() {
  const { can } = useSession();
  const { d } = useI18n();
  const manage = can('catalog.manage');
  const propose = !manage && can('catalog.propose');
  const [status, setStatus] = useState<'ACTIVE' | 'ALL'>('ACTIVE');
  const { data, reload } = useCategories(status);
  const active = useCategories('ACTIVE');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);
  const form = useSubmit();
  const tree = data ? asTree(data) : null;
  const parents = active.data ? asTree(active.data) : [];

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const ok = await form.run(async () => {
      if (propose) {
        return api('/catalog/category-proposals', { method: 'POST', json: { name: draft.name, description: draft.description, parentId: draft.parentId || null } });
      }
      const body = { code: draft.code, name: draft.name, description: draft.description, parentId: draft.parentId || null, sortOrder: Number(draft.sortOrder) || 0 };
      return draft.id ? api(`/catalog/categories/${draft.id}`, { method: 'PATCH', json: body }) : api('/catalog/categories', { method: 'POST', json: body });
    });
    if (ok) {
      setDraft(null);
      setMsg({ kind: 'success', text: propose ? d.catalog.proposalSent : d.common.saved });
      reload();
      active.reload();
    }
  }

  async function toggle(c: CategoryView) {
    setMsg(null);
    try {
      await api(`/catalog/categories/${c.id}/${c.status === 'ACTIVE' ? 'archive' : 'restore'}`, { method: 'POST', json: {} });
      setMsg({ kind: 'success', text: d.common.saved });
      reload();
      active.reload();
    } catch (e) {
      setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) });
    }
  }

  const edit = (c: CategoryView) =>
    setDraft({ id: c.id, code: c.code, name: c.name, description: c.description ?? '', parentId: c.parentId ?? '', sortOrder: String(c.sortOrder) });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        {manage && (
          <div role="group" aria-label={d.catalog.status} className="flex gap-1">
            {(['ACTIVE', 'ALL'] as const).map((s) => (
              <Button key={s} variant={status === s ? 'primary' : 'secondary'} aria-pressed={status === s} onClick={() => setStatus(s)}>
                {s === 'ACTIVE' ? d.catalog.activeF : d.catalog.withArchived}
              </Button>
            ))}
          </div>
        )}
        <div className="flex-1" />
        {manage && !draft && <Button onClick={() => setDraft(EMPTY)}>{d.catalog.newCategory}</Button>}
        {propose && !draft && <Button onClick={() => setDraft(EMPTY)}>{d.catalog.propose}</Button>}
      </div>
      {!manage && <Alert kind="info">{d.catalog.readOnly}</Alert>}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      {draft && (
        <Card className="p-5">
          <form onSubmit={save} className="grid gap-4 sm:grid-cols-2" noValidate>
            <h2 className="text-base font-semibold sm:col-span-2">{propose ? d.catalog.propose : draft.id ? d.catalog.editCategory : d.catalog.newCategory}</h2>
            {propose && <p className="text-sm text-slate-600 sm:col-span-2">{d.catalog.proposeHelp}</p>}
            {!propose && (
              <Field label={d.catalog.code} hint={d.catalog.categoryCodeHint} error={form.fieldErrors.code ? d.errors.VALIDATION_ERROR : undefined}>
                {(id, desc) => <Input id={id} aria-describedby={desc} required maxLength={20} value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value })} />}
              </Field>
            )}
            <Field label={d.catalog.name} error={form.fieldErrors.name ? d.errors.VALIDATION_ERROR : undefined}>
              {(id, desc) => <Input id={id} aria-describedby={desc} required maxLength={150} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
            </Field>
            <Field label={d.catalog.parent}>
              {(id) => (
                <Select id={id} value={draft.parentId} onChange={(e) => setDraft({ ...draft, parentId: e.target.value })}>
                  <option value="">{d.catalog.none}</option>
                  {parents.filter((p) => p.id !== draft.id).map((p) => <option key={p.id} value={p.id}>{p.path}</option>)}
                </Select>
              )}
            </Field>
            {!propose && (
              <Field label={d.catalog.order}>
                {(id) => <Input id={id} type="number" min={0} value={draft.sortOrder} onChange={(e) => setDraft({ ...draft, sortOrder: e.target.value })} />}
              </Field>
            )}
            <div className="sm:col-span-2">
              <Field label={`${d.catalog.description} (${d.common.optional})`}>
                {(id) => <Input id={id} maxLength={2000} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />}
              </Field>
            </div>
            {form.error && <div className="sm:col-span-2"><Alert>{form.error}</Alert></div>}
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" busy={form.busy}>{propose ? d.catalog.send : d.common.save}</Button>
              <Button type="button" variant="secondary" onClick={() => setDraft(null)}>{d.common.cancel}</Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <ul className="divide-y divide-slate-100" aria-label={d.catalog.tabs.categories}>
          {tree === null && <li className="px-4 py-8 text-center text-sm text-slate-500">{d.common.loading}</li>}
          {tree?.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-500">{d.catalog.categoriesEmpty}</li>}
          {tree?.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm" style={{ paddingLeft: `${1 + c.depth * 1.5}rem` }}>
              {c.depth > 0 && <span aria-hidden className="text-slate-300">└</span>}
              <span className="font-mono text-xs text-slate-500">{c.code}</span>
              <span className="font-medium">{c.name}</span>
              {c.status === 'ARCHIVED' && <Badge>{d.catalog.statuses.ARCHIVED}</Badge>}
              {c.description && <span className="text-slate-500">{c.description}</span>}
              {manage && (
                <span className="ml-auto flex gap-2">
                  {c.status === 'ACTIVE' && <Button variant="secondary" onClick={() => edit(c)}>{d.catalog.edit}</Button>}
                  <Button variant={c.status === 'ACTIVE' ? 'danger' : 'secondary'} onClick={() => toggle(c)}>
                    {c.status === 'ACTIVE' ? d.catalog.archive : d.catalog.restore}
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
