'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ComponentSummary } from '@modulares/contracts';
import { Alert, Badge, Button, Card, Input, Select } from '@/components/ui';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { asTree, formatDimensions, useCategories, useFamilies, useMaterials } from '@/lib/catalog';
import { errorMessage, useI18n } from '@/i18n';

/** Lista de componentes con búsqueda básica (la biblioteca completa llega en la Parte 4). */
export default function ComponentsPage() {
  const { can } = useSession();
  const { d, locale } = useI18n();
  const manage = can('catalog.manage');
  const cats = useCategories('ACTIVE');
  const mats = useMaterials();
  const fams = useFamilies();
  const [q, setQ] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [materialId, setMaterialId] = useState('');
  const [status, setStatus] = useState<'ACTIVE' | 'ARCHIVED'>('ACTIVE');
  const [rows, setRows] = useState<ComponentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Enlace desde Familias: /app/biblioteca?familyId=…
  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get('familyId');
    if (f) setFamilyId(f);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ status });
    if (q.trim()) params.set('q', q.trim());
    if (categoryId) params.set('categoryId', categoryId);
    if (materialId) params.set('materialId', materialId);
    if (familyId) params.set('familyId', familyId);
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
  }, [q, categoryId, materialId, familyId, status, d]);

  const filtered = q || categoryId || materialId || familyId || status === 'ARCHIVED';

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[2fr_1fr_1fr_1fr_auto_auto]">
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
        <div role="group" aria-label={d.catalog.status} className="flex gap-1">
          {(['ACTIVE', 'ARCHIVED'] as const).map((s) => (
            <Button key={s} variant={status === s ? 'primary' : 'secondary'} aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === 'ACTIVE' ? d.catalog.active : d.catalog.archived}
            </Button>
          ))}
        </div>
        {manage && (
          <Link href="/app/biblioteca/componentes/nuevo" className="inline-flex items-center justify-center rounded-md bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700">
            {d.catalog.newComponent}
          </Link>
        )}
      </div>
      {error && <Alert>{error}</Alert>}
      {can('catalog.propose') && !manage && (
        <p className="text-sm">
          <Link href="/app/biblioteca/solicitudes" className="text-brand-700 hover:underline">{d.catalog.missingComponent} →</Link>
        </p>
      )}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">{d.catalog.modularCode}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.manufacturingCode}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.name}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.material}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.categories}</th>
              <th className="px-4 py-3 font-medium">{d.catalog.dimensions}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows === null && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{d.common.loading}</td></tr>}
            {rows?.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">{filtered ? d.common.empty : d.catalog.componentsEmpty}</td></tr>}
            {rows?.map((c) => (
              <tr key={c.id} className="hover:bg-slate-50">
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
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
