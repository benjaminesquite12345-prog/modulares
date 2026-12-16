'use client';
import { type FormEvent, useEffect, useState } from 'react';
import { ARRANGEMENT_TYPES, DIMENSION_KEYS, type ArrangementType, type ComponentSummary, type ConfigurationDetail, type DimensionKey, type ModuleSummary } from '@modulares/contracts';
import { Alert, Button, Card, Field, Input, Select } from '@/components/ui';
import { useSubmit } from '@/components/use-form';
import { api } from '@/lib/api';
import { useFamilies } from '@/lib/catalog';
import { useI18n } from '@/i18n';

const DIMS = DIMENSION_KEYS.filter((k) => k !== 'thicknessMm');
type ModLine = { moduleVersionId: string; quantity: string };
type CompLine = { componentId: string; quantity: string };
export type ConfigurationFormMode = 'create' | 'info' | 'version' | 'draft' | 'new-draft';

/**
 * Formulario de configuración completa.
 * - create: oficial nueva (administrador). info: datos sin crear versión. version: versión nueva.
 * - draft: ajustar un borrador o prueba propios. new-draft: borrador o prueba nuevos (diseñador).
 */
export function ConfigurationForm({
  mode,
  initial,
  onSaved,
  onCancel,
}: {
  mode: ConfigurationFormMode;
  initial?: ConfigurationDetail;
  onSaved: (c: ConfigurationDetail) => void;
  onCancel: () => void;
}) {
  const { d, f } = useI18n();
  const t = d.configs;
  const fams = useFamilies();
  const form = useSubmit();
  const [mods, setMods] = useState<ModuleSummary[] | null>(null);
  const [comps, setComps] = useState<ComponentSummary[] | null>(null);
  const [kind, setKind] = useState<'PRIVATE' | 'TEST'>('PRIVATE');
  const [code, setCode] = useState(initial?.configurationCode ?? '');
  const [name, setName] = useState(initial?.name ?? '');
  const [familyId, setFamilyId] = useState(initial?.family?.id ?? '');
  const [arrangementType, setArrangement] = useState<ArrangementType | ''>(initial?.arrangementType ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [dims, setDims] = useState<Record<string, string>>(Object.fromEntries(DIMS.map((k) => [k, initial?.dimensions[k]?.toString() ?? ''])));
  const [seatCount, setSeatCount] = useState(initial?.seatCount?.toString() ?? '');
  const [modLines, setModLines] = useState<ModLine[]>(initial?.modules.map((m) => ({ moduleVersionId: m.moduleVersionId, quantity: String(m.quantity) })) ?? [{ moduleVersionId: '', quantity: '' }]);
  const [compLines, setCompLines] = useState<CompLine[]>(initial?.components.map((c) => ({ componentId: c.component.id, quantity: String(c.quantity) })) ?? []);
  const [versionLabel, setVersionLabel] = useState(mode === 'draft' ? (initial?.version.versionLabel ?? '') : '');
  const [changeNote, setChangeNote] = useState(mode === 'draft' ? (initial?.version.changeNote ?? '') : '');
  const showInfo = mode !== 'version';
  const showContent = mode !== 'info';

  useEffect(() => {
    if (!showContent) return;
    api<ModuleSummary[]>('/modules').then(setMods).catch(() => setMods([]));
    api<ComponentSummary[]>('/catalog/components').then(setComps).catch(() => setComps([]));
  }, [showContent]);

  const content = () => ({
    dimensions: dims,
    seatCount,
    versionLabel,
    changeNote,
    modules: modLines.filter((l) => l.moduleVersionId).map((l) => ({ moduleVersionId: l.moduleVersionId, quantity: l.quantity })),
    components: compLines.filter((l) => l.componentId).map((l) => ({ componentId: l.componentId, quantity: l.quantity })),
  });
  const info = () => ({ name, familyId: familyId || null, arrangementType: arrangementType || undefined, description });

  async function submit(e: FormEvent) {
    e.preventDefault();
    const saved = await form.run(() => {
      switch (mode) {
        case 'create':
          return api<ConfigurationDetail>('/configurations', { method: 'POST', json: { ...info(), configurationCode: code, version: content() } });
        case 'info':
          return api<ConfigurationDetail>(`/configurations/${initial!.id}`, { method: 'PATCH', json: { ...info(), configurationCode: code } });
        case 'version':
          return api<ConfigurationDetail>(`/configurations/${initial!.id}/versions`, { method: 'POST', json: content() });
        case 'draft':
          return api<ConfigurationDetail>(`/configurations/${initial!.id}/draft`, { method: 'PUT', json: { ...info(), version: content() } });
        case 'new-draft':
          return api<ConfigurationDetail>('/configurations/drafts', { method: 'POST', json: { ...info(), kind, version: content() } });
      }
    });
    if (saved) onSaved(saved);
  }

  const err = (k: string) =>
    Object.keys(form.fieldErrors).some((x) => x === k || x.startsWith(`${k}.`) || x === `version.${k}` || x.startsWith(`version.${k}.`)) ? d.errors.VALIDATION_ERROR : undefined;
  // Versiones de módulos que ya lleva (aunque no sean la vigente) + la vigente de cada módulo publicado.
  const modOptions = [
    ...(initial?.modules
      .filter((m) => !mods?.some((x) => x.versionId === m.moduleVersionId))
      .map((m) => ({ id: m.moduleVersionId, label: `${m.module.moduleCode ?? '—'} · ${m.module.name} (${d.modules.version} ${m.versionNumber})` })) ?? []),
    ...(mods ?? []).map((m) => ({ id: m.versionId, label: `${m.moduleCode} · ${m.name} (${d.modules.version} ${m.versionNumber})` })),
  ];
  const compOptions = [...(initial?.components.map((c) => c.component).filter((c) => !comps?.some((x) => x.id === c.id)) ?? []), ...(comps ?? [])];
  const isTest = mode === 'draft' && initial?.publicationStatus === 'TEST';
  const title =
    mode === 'create' || mode === 'new-draft'
      ? t.newConfig
      : mode === 'info'
        ? t.editInfo
        : mode === 'draft'
          ? isTest
            ? t.testTitle
            : t.draftTitle
          : `${t.newVersion} (${d.modules.version} ${(initial?.versionNumber ?? 0) + 1})`;

  return (
    <Card className="p-5">
      <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2" noValidate>
        <div className="sm:col-span-2">
          <h2 className="text-base font-semibold">{title}</h2>
          {mode === 'version' && <p className="mt-1 text-sm text-slate-600">{f(d.modules.versionHelp, { n: (initial?.versionNumber ?? 0) + 1 })}</p>}
          {mode === 'draft' && <p className="mt-1 text-sm text-slate-600">{isTest ? t.testHelp : t.draftHelp}</p>}
        </div>

        {mode === 'new-draft' && (
          <fieldset className="space-y-2 sm:col-span-2">
            <legend className="text-sm font-medium text-slate-700">{t.kind}</legend>
            {(['PRIVATE', 'TEST'] as const).map((k) => (
              <label key={k} className="flex items-start gap-2 text-sm">
                <input type="radio" name="kind" className="mt-1" checked={kind === k} onChange={() => setKind(k)} />
                <span>
                  <span className="font-medium">{k === 'PRIVATE' ? t.kindPrivate : t.kindTest}</span>
                  <span className="block text-slate-600">{k === 'PRIVATE' ? t.kindPrivateHelp : t.kindTestHelp}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {showInfo && (
          <>
            {(mode === 'create' || mode === 'info') && (
              <Field label={t.code} hint={t.autoCodeHint} error={err('configurationCode')}>
                {(id, desc) => <Input id={id} aria-describedby={desc} maxLength={40} value={code} onChange={(e) => setCode(e.target.value)} />}
              </Field>
            )}
            <Field label={d.catalog.name} error={err('name')}>
              {(id, desc) => <Input id={id} aria-describedby={desc} required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />}
            </Field>
            <Field label={t.arrangement} hint={t.arrangementHint} error={err('arrangementType')}>
              {(id, desc) => (
                <Select id={id} aria-describedby={desc} value={arrangementType} onChange={(e) => setArrangement(e.target.value as ArrangementType)}>
                  <option value="">—</option>
                  {ARRANGEMENT_TYPES.map((a) => <option key={a} value={a}>{t.arrangements[a]}</option>)}
                </Select>
              )}
            </Field>
            <Field label={`${d.modules.family} (${d.common.optional})`}>
              {(id) => (
                <Select id={id} value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
                  <option value="">{d.modules.noFamily}</option>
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

        {showContent && (
          <>
            <div className="sm:col-span-2"><Alert kind="info">{d.modules.rulesPending}</Alert></div>
            <fieldset className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium text-slate-700">{t.dimensions}</legend>
              <p className="text-xs text-slate-500">{t.dimensionsHint}</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {DIMS.map((k) => (
                  <Field key={k} label={d.catalog.dims[k as DimensionKey]} error={err(`dimensions.${k}`)}>
                    {(id, desc) => <Input id={id} aria-describedby={desc} type="number" inputMode="decimal" min={0} step="0.01" value={dims[k]} onChange={(e) => setDims({ ...dims, [k]: e.target.value })} />}
                  </Field>
                ))}
                <Field label={d.modules.seats} hint={d.modules.seatsHint} error={err('seatCount')}>
                  {(id, desc) => <Input id={id} aria-describedby={desc} type="number" inputMode="numeric" min={0} step="1" value={seatCount} onChange={(e) => setSeatCount(e.target.value)} />}
                </Field>
              </div>
            </fieldset>

            <fieldset className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium text-slate-700">{t.modules}</legend>
              <p className="text-xs text-slate-500">{t.modulesHint}</p>
              {modLines.map((l, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <div className="min-w-64 flex-1">
                    <Select aria-label={`${t.chooseModule} ${i + 1}`} value={l.moduleVersionId} onChange={(e) => setModLines(modLines.map((x, j) => (j === i ? { ...x, moduleVersionId: e.target.value } : x)))}>
                      <option value="">{t.chooseModule}</option>
                      {modOptions.map((o) => (
                        <option key={o.id} value={o.id} disabled={modLines.some((x, j) => j !== i && x.moduleVersionId === o.id)}>{o.label}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="w-28">
                    <Input aria-label={`${t.moduleQty} ${i + 1}`} placeholder={t.moduleQty} type="number" inputMode="numeric" min={1} step="1" value={l.quantity} onChange={(e) => setModLines(modLines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                  </div>
                  {modLines.length > 1 && <Button type="button" variant="ghost" onClick={() => setModLines(modLines.filter((_, j) => j !== i))}>{d.catalog.remove}</Button>}
                </div>
              ))}
              {err('modules') && <p className="text-xs text-red-700">{err('modules')}</p>}
              <Button type="button" variant="secondary" onClick={() => setModLines([...modLines, { moduleVersionId: '', quantity: '' }])}>{t.addModule}</Button>
            </fieldset>

            <fieldset className="space-y-2 sm:col-span-2">
              <legend className="text-sm font-medium text-slate-700">{t.directComponents}</legend>
              <p className="text-xs text-slate-500">{t.directHint}</p>
              {compLines.map((l, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <div className="min-w-64 flex-1">
                    <Select aria-label={`${d.modules.chooseComponent} ${i + 1}`} value={l.componentId} onChange={(e) => setCompLines(compLines.map((x, j) => (j === i ? { ...x, componentId: e.target.value } : x)))}>
                      <option value="">{d.modules.chooseComponent}</option>
                      {compOptions.map((c) => (
                        <option key={c.id} value={c.id} disabled={compLines.some((x, j) => j !== i && x.componentId === c.id)}>{c.modularCode} · {c.name}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="w-28">
                    <Input aria-label={`${d.modules.quantity} ${i + 1}`} placeholder={d.modules.quantity} type="number" inputMode="decimal" min={0} step="0.001" value={l.quantity} onChange={(e) => setCompLines(compLines.map((x, j) => (j === i ? { ...x, quantity: e.target.value } : x)))} />
                  </div>
                  <Button type="button" variant="ghost" onClick={() => setCompLines(compLines.filter((_, j) => j !== i))}>{d.catalog.remove}</Button>
                </div>
              ))}
              {err('components') && <p className="text-xs text-red-700">{err('components')}</p>}
              <Button type="button" variant="secondary" onClick={() => setCompLines([...compLines, { componentId: '', quantity: '' }])}>{t.addComponent}</Button>
            </fieldset>

            <Field label={d.modules.versionLabel}>
              {(id) => <Input id={id} maxLength={40} value={versionLabel} onChange={(e) => setVersionLabel(e.target.value)} />}
            </Field>
            <Field label={d.modules.changeNote}>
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
