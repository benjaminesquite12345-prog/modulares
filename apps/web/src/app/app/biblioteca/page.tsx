'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DIMENSION_KEYS, MAX_COMPARE, type ComponentSummary, type DimensionKey } from '@modulares/contracts';
import { Alert, Badge, Button, Card, Input, Select } from '@/components/ui';
import { FavoriteButton } from '@/components/favorite-button';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { asTree, formatDimensions, useCategories, useCompare, useFamilies, useMaterials } from '@/lib/catalog';
import { errorMessage, useI18n } from '@/i18n';

type Range = Record<`${'min' | 'max'}_${DimensionKey}`, string>;
const NO_RANGE = Object.fromEntries(DIMENSION_KEYS.flatMap((k) => [[`min_${k}`, ''], [`max_${k}`, '']])) as Range;

/** Biblioteca de componentes (Documento 04 §5): búsqueda, filtros, favoritos y comparador de hasta 4. */
export default function ComponentsPage() {
  const { can } = useSession();
  const { d, locale } = useI18n();
  const manage = can('catalog.manage');
  const cats = useCategories('ACTIVE');
  const mats = useMaterials();
  const fams = useFamilies();
  const compare = useCompare();
  const [q, setQ] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE');
  const [favorites, setFavorites] = useState(false);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [range, setRange] = useState<Range>(NO_RANGE);
  const [more, setMore] = useState(false);
  const [rows, setRows] = useState<ComponentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Enlace desde Familias: /app/biblioteca?familyId=…
  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get('familyId');
    if (f) setFamilyId(f);
  }, []);

  const rangeCount = Object.values(range).filter((v) => v.trim()).length;

  useEffect(() => {
    const params = new URLSearchParams({ status });
    if (q.trim()) params.set('q', q.trim());
    if (categoryId) params.set('categoryId', categoryId);
    if (materialId) params.set('materialId', materialId);
    if (familyId) params.set('familyId', familyId);
    if (favorites) params.set('favorites', 'true');
    if (hasPhoto) params.set('hasPhoto', 'true');
    for (const [k, v] of Object.entries(range)) if (v.trim()) params.set(k, v.trim());
    const t = setTimeout(() => {
      api<ComponentSummary[]>(`/catalog/components?${params}`)
        .then((r) => {
          setRows(r);
          setError(null);
        })
        .catch((e) => {
          setRows([]);
          setError(errorMessage(d, e instanceof ApiError ? e.code : undefined));
        });
    }, 250);
    return () => clearTimeout(t);
  }, [q, categoryId, materialId, familyId, status, favorites, hasPhoto, range, d]);

  const filtered = q || categoryId || materialId || familyId || favorites || hasPhoto || rangeCount > 0 || status === 'ARCHIVED';
  const clearAll = () => {
    setQ('');
    setCategoryId('');
    setMaterialId('');
    setFamilyId('');
    setFavorites(false);
    setHasPhoto(false);
    setRange(NO_RANGE);
    setStatus('ACTIVE');
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <Input type="search" aria-label={d.catalog.searchComponents} placeholder={d.catalog.searchComponents} value={q} onChange={(e) => setQ(e.target.value)} />
        <Select aria-label={d.catalog.categories} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">{d.catalog.allCategories}</option>
          {(cats.data ? asTree(cats.data) : []).map((c) => <option key={c.id} value={c.id}>{c.path}</option>)}
        </Select>
        <Select aria-label={d.catalog.material} value={materialId} onChange={(e) => setMaterialId(e.target.value)}>
          <option value="">{d.catalog.allMaterials}</option>
          {(mats ?? []).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
        <Select aria-label={d.catalog.family} value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
          <option value="">{d.catalog.allFamilies}</option>
          {(fams ?? []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant={favorites ? 'primary' : 'secondary'} aria-pressed={favorites} onClick={() => setFavorites(!favorites)}>★ {d.catalog.onlyFavorites}</Button>
        <Button variant={hasPhoto ? 'primary' : 'secondary'} aria-pressed={hasPhoto} onClick={() => setHasPhoto(!hasPhoto)}>{d.catalog.onlyWithPhoto}</Button>
        <Button variant="secondary" aria-expanded={more} onClick={() => setMore(!more)}>
          {d.catalog.dimensionFilters}{rangeCount > 0 ? ` (${rangeCount})` : ''}
        </Button>
        <div role="group" aria-label={d.catalog.status} className="flex gap-1">
          {(['ACTIVE', 'ARCHIVED'] as const).map((s) => (
            <Button key={s} variant={status === s ? 'primary' : 'secondary'} aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === 'ACTIVE' ? d.catalog.active : d.catalog.archived}
            </Button>
          ))}
        </div>
        {filtered && <Button variant="ghost" onClick={clearAll}>{d.catalog.clearFilters}</Button>}
        <div className="flex-1" />
        {manage && (
          <Link href="/app/biblioteca/componentes/nuevo" className="inline-flex items-center justify-center rounded-md bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700">
            {d.catalog.newComponent}
          </Link>
        )}
      </div>
      {more && (
        <Card className="p-4">
          <p className="mb-3 text-xs text-slate-500">{d.catalog.dimensionFiltersHint}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {DIMENSION_KEYS.map((k) => (
              <fieldset key={k} className="space-y-1">
                <legend className="text-sm font-medium text-slate-700">{d.catalog.dims[k]} (mm)</legend>
                <div className="flex gap-2">
                  {(['min', 'max'] as const).map((m) => (
                    <Input
                      key={m}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      aria-label={`${d.catalog.dims[k]} ${m === 'min' ? d.catalog.from : d.catalog.to}`}
                      placeholder={m === 'min' ? d.catalog.from : d.catalog.to}
                      value={range[`${m}_${k}`]}
                      onChange={(e) => setRange({ ...range, [`${m}_${k}`]: e.target.value })}
                    />
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        </Card>
      )}
      {error && <Alert>{error}</Alert>}
      {can('catalog.propose') && !manage && (
        <p className="text-sm">
          <Link href="/app/biblioteca/solicitudes" className="text-brand-700 hover:underline">{d.catalog.missingComponent} →</Link>
        </p>
      )}
      {compare.items.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border border-brand-100 bg-brand-50 px-4 py-2.5 text-sm" role="status">
          <span>
            {d.catalog.compareSelected} ({compare.items.length}/{MAX_COMPARE}): <span className="font-mono">{compare.items.map((i) => i.modularCode).join(', ')}</span>
          </span>
          <div className="flex-1" />
          <Button variant="ghost" onClick={compare.clear}>{d.catalog.clearCompare}</Button>
          {compare.items.length >= 2 ? (
            <Link
              href={`/app/biblioteca/comparar?ids=${compare.items.map((i) => i.id).join(',')}`}
              className="inline-flex items-center justify-center rounded-md bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              {d.catalog.compareNow}
            </Link>
          ) : (
            <span className="text-slate-600">{d.catalog.compareNeedTwo}</span>
          )}
        </div>
      )}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-10 px-3 py-3 font-medium"><span className="sr-only">{d.catalog.favorite}</span></th>
              <th className="px-3 py-3 font-medium"><span className="sr-only">{d.catalog.photo}</span></th>
              <th className="px-4 py-3 font-medium">{d.catalog.modularCode}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.manufacturingCode}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.name}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.material}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.categories}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.dimensions}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.compare}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows === null && <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-500">{d.common.loading}</td></tr>}
            {rows?.length === 0 && (
              <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-500">{favorites && !q ? d.catalog.noFavorites : filtered ? d.common.empty : d.catalog.componentsEmpty}</td></tr>
            )}
            {rows?.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
                <td className="px-3 py-2 text-center">
                  <FavoriteButton
                    c={c}
                    onChange={(on) => setRows((rs) => (favorites && !on ? rs?.filter((x) => x.id !== c.id) : rs?.map((x) => (x.id === c.id ? { ...x, isFavorite: on } : x))) ?? null)}
                  />
                </td>
                <td className="px-3 py-2">
                  {c.thumbnailUrl ? (
                    <img src={c.thumbnailUrl} alt="" loading="lazy" className="h-10 w-14 rounded border border-slate-200 bg-slate-50 object-contain" />
                  ) : (
                    <div className="h-10 w-14 rounded border border-dashed border-slate-200" aria-hidden />
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-xs">
                  <Link href={`/app/biblioteca/componentes/${c.id}`} className="font-medium text-brand-700 hover:underline">{c.modularCode}</Link>
                </td>
                <td className="px-4 py-3 font-mono text-xs">{c.manufacturingCode ?? <span className="font-sans text-amber-700">{d.catalog.pending}</span>}</td>
                <td className="px-4 py-3 font-medium">
                  {c.name} {c.status === 'ARCHIVED' && <Badge>{d.catalog.statuses.ARCHIVED}</Badge>}
                </td>
                <td className="px-4 py-3">{c.material?.name ?? '—'}</td>
                <td className="px-4 py-3">{c.categories.map((k) => k.name).join(', ')}</td>
                <td className="px-4 py-3 text-slate-600">{formatDimensions(c.dimensions, d.catalog.dims, locale) || '—'}</td>
                <td className="px-4 py-3">
                  <label className="inline-flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={compare.has(c.id)}
                      disabled={!compare.has(c.id) && compare.full}
                      onChange={() => compare.toggle({ id: c.id, modularCode: c.modularCode })}
                      aria-label={`${d.catalog.compare}: ${c.modularCode}`}
                    />
                    {d.catalog.compare}
                  </label>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {compare.full && <p className="text-xs text-slate-500">{d.catalog.compareMax}</p>}
    </div>
  );
}
