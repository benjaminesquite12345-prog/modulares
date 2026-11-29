'use client';
import { type FormEvent, useState } from 'react';
import { DIMENSION_KEYS, type ComponentDetail, type ComponentRequestView, type DimensionKey } from '@modulares/contracts';
import { Alert, Button, Card, Field, Input, Select } from '@/components/ui';
import { useSubmit } from '@/components/use-form';
import { api } from '@/lib/api';
import { asTree, useCategories, useMaterials } from '@/lib/catalog';
import { useI18n } from '@/i18n';

/**
 * Formulario de alta/edición de un componente oficial (solo administrador).
 * Con `request`, parte de los datos de una solicitud y al guardar la aprueba.
 */
export function ComponentForm({
  initial,
  request,
  onSaved,
  onCancel,
}: {
  initial?: ComponentDetail;
  request?: ComponentRequestView;
  onSaved: (c: ComponentDetail) => void;
  onCancel: () => void;
}) {
  const { d } = useI18n();
  const cats = useCategories('ACTIVE');
  const mats = useMaterials();
  const form = useSubmit();
  const [modularCode, setModularCode] = useState(initial?.modularCode ?? '');
  const [manufacturingCode, setManufacturingCode] = useState(initial?.manufacturingCode ?? '');
  const [name, setName] = useState(initial?.name ?? request?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? request?.description ?? '');
  const [materialId, setMaterialId] = useState(initial?.material?.id ?? request?.proposedMaterial?.id ?? '');
  const [categoryIds, setCategoryIds] = useState<string[]>(initial?.categories.map((c) => c.id) ?? ['']);
  const [dims, setDims] = useState<Record<DimensionKey, string>>(
    Object.fromEntries(DIMENSION_KEYS.map((k) => [k, (initial?.dimensions ?? request?.dimensions)?.[k]?.toString() ?? ''])) as Record<DimensionKey, string>,
  );
  const tree = cats.data ? asTree(cats.data) : [];
  // Conserva en la lista las categorías y el material actuales aunque estén archivados.
  const extraCats = initial?.categories.filter((c) => !tree.some((t) => t.id === c.id)) ?? [];
  const current = initial?.material ?? request?.proposedMaterial ?? null;
  const extraMat = current && mats && !mats.some((m) => m.id === current.id) ? [current] : [];

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = {
      modularCode,
      manufacturingCode,
      name,
      description,
      materialId: materialId || null,
      categoryIds: categoryIds.filter(Boolean),
      dimensions: dims,
    };
    const saved = await form.run(() =>
      initial
        ? api<ComponentDetail>(`/catalog/components/${initial.id}`, { method: 'PATCH', json: body })
        : request
          ? api<ComponentDetail>(`/catalog/component-requests/${request.id}/approve`, { method: 'POST', json: body })
          : api<ComponentDetail>('/catalog/components', { method: 'POST', json: body }),
    );
    if (saved) onSaved(saved);
  }

  const err = (k: string) => (Object.keys(form.fieldErrors).some((f) => f === k || f.startsWith(`${k}.`)) ? d.errors.VALIDATION_ERROR : undefined);

  return (
    <Card className="p-5">
      <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2">
          <h2 className="text-base font-semibold">{initial ? d.catalog.editComponent : request ? d.catalog.approveRequestTitle : d.catalog.newComponent}</h2>
          {request && <p className="mt-1 text-sm text-slate-600">{d.catalog.approveRequestHelp}</p>}
        </div>
        <Field label={d.catalog.modularCode} hint={d.catalog.autoCodeHint} error={err('modularCode')}>
          {(id, desc) => <Input id={id} aria-describedby={desc} maxLength={40} value={modularCode} onChange={(e) => setModularCode(e.target.value)} />}
        </Field>
        <Field label={`${d.catalog.manufacturingCode} (${d.common.optional})`} hint={d.catalog.manufacturingHint} error={err('manufacturingCode')}>
          {(id, desc) => <Input id={id} aria-describedby={desc} maxLength={60} value={manufacturingCode} onChange={(e) => setManufacturingCode(e.target.value)} />}
        </Field>
        <Field label={d.catalog.name} error={err('name')}>
          {(id, desc) => <Input id={id} aria-describedby={desc} required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <Field label={`${d.catalog.material} (${d.common.optional})`}>
          {(id) => (
            <Select id={id} value={materialId} onChange={(e) => setMaterialId(e.target.value)}>
              <option value="">{d.catalog.noMaterial}</option>
              {[...extraMat, ...(mats ?? [])].map((m) => <option key={m.id} value={m.id}>{m.code} · {m.name}</option>)}
            </Select>
          )}
        </Field>
        <div className="sm:col-span-2">
          <Field label={`${d.catalog.description} (${d.common.optional})`}>
            {(id) => <Input id={id} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />}
          </Field>
        </div>

        <fieldset className="space-y-2 sm:col-span-2">
          <legend className="text-sm font-medium text-slate-700">{d.catalog.categories}</legend>
          <p className="text-xs text-slate-500">{d.catalog.categoriesHint}</p>
          {categoryIds.map((cid, i) => (
            <div key={i} className="flex items-center gap-2">
              <Select
                aria-label={`${d.catalog.categories} ${i + 1}`}
                value={cid}
                onChange={(e) => setCategoryIds(categoryIds.map((x, j) => (j === i ? e.target.value : x)))}
              >
                <option value="">—</option>
                {extraCats.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
                {tree.map((c) => (
                  <option key={c.id} value={c.id} disabled={categoryIds.includes(c.id) && cid !== c.id}>{c.path}</option>
                ))}
              </Select>
              {i === 0 && <span className="whitespace-nowrap text-xs font-medium text-brand-700">{d.catalog.primaryTag}</span>}
              {categoryIds.length > 1 && (
                <Button type="button" variant="ghost" onClick={() => setCategoryIds(categoryIds.filter((_, j) => j !== i))}>{d.catalog.remove}</Button>
              )}
            </div>
          ))}
          {err('categoryIds') && <p className="text-xs text-red-700">{err('categoryIds')}</p>}
          <Button type="button" variant="secondary" onClick={() => setCategoryIds([...categoryIds, ''])}>{d.catalog.addCategory}</Button>
        </fieldset>

        <fieldset className="space-y-2 sm:col-span-2">
          <legend className="text-sm font-medium text-slate-700">{d.catalog.dimensions}</legend>
          <p className="text-xs text-slate-500">{d.catalog.dimensionsHint}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {DIMENSION_KEYS.map((k) => (
              <Field key={k} label={d.catalog.dims[k]} error={err(`dimensions.${k}`)}>
                {(id, desc) => (
                  <Input id={id} aria-describedby={desc} type="number" inputMode="decimal" min={0} step="0.01" value={dims[k]} onChange={(e) => setDims({ ...dims, [k]: e.target.value })} />
                )}
              </Field>
            ))}
          </div>
        </fieldset>

        {form.error && <div className="sm:col-span-2"><Alert>{form.error}</Alert></div>}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" busy={form.busy}>{d.common.save}</Button>
          <Button type="button" variant="secondary" onClick={onCancel}>{d.common.cancel}</Button>
        </div>
      </form>
    </Card>
  );
}
