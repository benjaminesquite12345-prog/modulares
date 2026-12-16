'use client';
import { type FormEvent, useEffect, useState } from 'react';
import { DIMENSION_KEYS, type ComponentSummary, type DimensionKey, type ModuleDetail } from '@modulares/contracts';
import { Alert, Button, Card, Field, Input, Select } from '@/components/ui';
import { useSubmit } from '@/components/use-form';
import { api } from '@/lib/api';
import { useFamilies } from '@/lib/catalog';
import { useI18n } from '@/i18n';

/** Medidas generales de un módulo: largo, ancho y alto. */
const MODULE_DIMS = DIMENSION_KEYS.filter((k) => k !== 'thicknessMm');

type Line = { componentId: string; quantity: string; isAccessory: boolean };

/**
 * Formulario de módulo oficial (solo administrador).
 * - mode «create»: datos del módulo + contenido de la versión 1.
 * - mode «info»: código, nombre, familia y descripción (no crea versión).
 * - mode «version»: contenido de una versión nueva, partiendo de la vigente.
 * - mode «draft»: borrador privado del diseñador (datos + contenido, sin código).
 */
export function ModuleForm({ mode, initial, onSaved, onCancel }: { mode: 'create' | 'info' | 'version' | 'draft'; initial?: ModuleDetail; onSaved: (m: ModuleDetail) => void; onCancel: () => void }) {
  const { d, f } = useI18n();
  const t = d.modules;
  const fams = useFamilies();
  const form = useSubmit();
  const [comps, setComps] = useState<ComponentSummary[] | null>(null);
  const [moduleCode, setModuleCode] = useState(initial?.moduleCode ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [familyId, setFamilyId] = useState(initial?.family?.id ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [dims, setDims] = useState<Record<string, string>>(Object.fromEntries(MODULE_DIMS.map((k) => [k, initial?.dimensions[k]?.toString() ?? ''])));
  const [seatCount, setSeatCount] = useState(initial?.seatCount?.toString() ?? '');
  const [lines, setLines] = useState<Line[]>(
    initial?.components.map((c) => ({ componentId: c.component.id, quantity: String(c.quantity), isAccessory: c.isAccessory })) ?? [{ componentId: '', quantity: '', isAccessory: false }],
  );
  const [versionLabel, setVersionLabel] = useState(mode === 'draft' ? (initial?.version.versionLabel ?? '') : '');
  const [changeNote, setChangeNote] = useState(mode === 'draft' ? (initial?.version.changeNote ?? '') : '');

  useEffect(() => {
    if (mode !== 'info') api<ComponentSummary[]>('/catalog/components').then(setComps).catch(() => setComps([]));
  }, [mode]);

  const content = () => ({
    dimensions: dims,
    seatCount,
    versionLabel,
    changeNote,
    components: lines.filter((l) => l.componentId).map((l) => ({ componentId: l.componentId, quantity: l.quantity, isAccessory: l.isAccessory })),
  });
  const info = () => ({ moduleCode, name, familyId: familyId || null, description });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const saved = await form.run(() =>
      mode === 'create'
        ? api<ModuleDetail>('/modules', { method: 'POST', json: { ...info(), version: content() } })
        : mode === 'info'
          ? api<ModuleDetail>(`/modules/${initial!.id}`, { method: 'PATCH', json: info() })
          : mode === 'draft'
            ? api<ModuleDetail>(`/modules/${initial!.id}/draft`, { method: 'PUT', json: { name, familyId: familyId || null, description, version: content() } })
            : api<ModuleDetail>(`/modules/${initial!.id}/versions`, { method: 'POST', json: content() }),
    );
    if (saved) onSaved(saved);
  }

  const err = (k: string) =>
    Object.keys(form.fieldErrors).some((x) => x === k || x.startsWith(`${k}.`) || x === `version.${k}` || x.startsWith(`version.${k}.`)) ? d.errors.VALIDATION_ERROR : undefined;
  // Conserva en la lista los componentes actuales aunque estén archivados.
  const options = [...(initial?.components.map((c) => c.component).filter((c) => !comps?.some((x) => x.id === c.id)) ?? []), ...(comps ?? [])];
  const title = mode === 'draft' ? t.draftTitle : mode === 'create' ? t.newModule : mode === 'info' ? t.editInfo : `${t.newVersion} (${t.version} ${(initial?.versionNumber ?? 0) + 1})`;

  return (
    <Card className="p-5">
      <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2">
          <h2 className="text-base font-semibold">{title}</h2>
          {mode === 'version' && <p className="mt-1 text-sm text-slate-600">{f(t.versionHelp, { n: (initial?.versionNumber ?? 0) + 1 })}</p>}
          {mode === 'draft' && <p className="mt-1 text-sm text-slate-600">{t.draftHelp}</p>}
        </div>

        {mode !== 'version' && (
          <>
            {mode !== 'draft' && (
              <Field label={t.code} hint={t.autoCodeHint} error={err('moduleCode')}>
                {(id, desc) => <Input id={id} aria-describedby={desc} maxLength={40} value={moduleCode} onChange={(e) => setModuleCode(e.target.value)} />}
              </Field>
            )}
            <Field label={d.catalog.name} error={err('name')}>
              {(id, desc) => <Input id={id} aria-describedby={desc} required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />}
            </Field>
            <Field label={`${t.family} (${d.common.optional})`}>
              {(id) => (
                <Select id={id} value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
                  <option value="">{t.noFamily}</option>
                  {initial?.family && !fams?.some((x) => x.id === initial.family!.id) && <option value={initial.family.id}>{initial.family.name}</option>}
                  {(fams ?? []).map((x) => <option key={x.id} value={x.id}>{x.name} ({x.code})</option>)}
                </Select>
              )}
            </Field>
            <Field label={`${d.catalog.description} (${d.common.optional})`}>
              {(id) => <Input id={id} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />}
            </Field>
          </>
        )}

        {mode !== 'info' && (
          <>
            <div className="sm:col-span-2"><Alert kind="info">{t.rulesPending}</Alert></div>
            <fieldset className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium text-slate-700">{t.dimensions}</legend>
              <p className="text-xs text-slate-500">{t.dimensionsHint}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {MODULE_DIMS.map((k) => (
                  <Field key={k} label={d.catalog.dims[k as DimensionKey]} error={err(`dimensions.${k}`)}>
                    {(id, desc) => <Input id={id} aria-describedby={desc} type="number" inputMode="decimal" min={0} step="0.01" value={dims[k]} onChange={(e) => setDims({ ...dims, [k]: e.target.value })} />}
                  </Field>
                ))}
                <Field label={t.seats} hint={t.seatsHint} error={err('seatCount')}>
                  {(id, desc) => <Input id={id} aria-describedby={desc} type="number" inputMode="numeric" min={0} step="1" value={seatCount} onChange={(e) => setSeatCount(e.target.value)} />}
                </Field>
              </div>
            </fieldset>

            <fieldset className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium text-slate-700">{t.components}</legend>
              <p className="text-xs text-slate-500">{t.componentsHint} {t.accessoryHint}</p>
              {lines.map((l, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <div className="min-w-64 flex-1">
                    <Select aria-label={`${t.chooseComponent} ${i + 1}`} value={l.componentId} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, componentId: e.target.value } : x)))}>
                      <option value="">{t.chooseComponent}</option>
                      {options.map((c) => (
                        <option key={c.id} value={c.id} disabled={lines.some((x, j) => j !== i && x.componentId === c.id)}>{c.modularCode} · {c.name}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="w-32">
                    <Input aria-label={`${t.quantity} ${i + 1}`} placeholder={t.quantity} type="number" inputMode="decimal" min={0} step="0.001" value={l.quantity} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-sm">
                    <input type="checkbox" checked={l.isAccessory} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, isAccessory: e.target.checked } : x)))} />
                    {t.accessory}
                  </label>
                  {lines.length > 1 && <Button type="button" variant="ghost" onClick={() => setLines(lines.filter((_, j) => j !== i))}>{d.catalog.remove}</Button>}
                </div>
              ))}
              {err('components') && <p className="text-xs text-red-700">{err('components')}</p>}
              <Button type="button" variant="secondary" onClick={() => setLines([...lines, { componentId: '', quantity: '', isAccessory: false }])}>{t.addLine}</Button>
            </fieldset>

            <Field label={t.versionLabel}>
              {(id) => <Input id={id} maxLength={40} value={versionLabel} onChange={(e) => setVersionLabel(e.target.value)} />}
            </Field>
            <Field label={t.changeNote}>
              {(id) => <Input id={id} maxLength={500} value={changeNote} onChange={(e) => setChangeNote(e.target.value)} />}
            </Field>
          </>
        )}

        {form.error && <div className="sm:col-span-2"><Alert>{form.error}</Alert></div>}
        <div className="flex gap-2 sm:col-span-2">
          <Button type="submit" busy={form.busy}>{d.common.save}</Button>
          <Button type="button" variant="secondary" onClick={onCancel}>{d.common.cancel}</Button>
        </div>
      </form>
    </Card>
  );
}
