'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ModuleSummary } from '@modulares/contracts';
import { Alert, Badge, Button, Card, Input, Select } from '@/components/ui';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { formatDimensions, useFamilies } from '@/lib/catalog';
import { errorMessage, useI18n } from '@/i18n';

/** Biblioteca de módulos: fichas con imagen, nombre, medidas, puestos y precio (Documento 04 §6). */
export default function ModulesPage() {
  const { can } = useSession();
  const { d, f, locale } = useI18n();
  const t = d.modules;
  const manage = can('modules.manage');
  const design = can('modules.design');
  const [tab, setTab] = useState<'official' | 'mine' | 'pending'>('official');
  const fams = useFamilies();
  const [q, setQ] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [status, setStatus] = useState<'PUBLISHED' | 'ARCHIVED'>('PUBLISHED');
  const [rows, setRows] = useState<ModuleSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const p = new URLSearchParams({ status: tab === 'official' ? status : tab === 'mine' ? 'MINE' : 'PENDING' });
    if (q.trim()) p.set('q', q.trim());
    if (familyId) p.set('familyId', familyId);
    const h = setTimeout(() => {
      api<ModuleSummary[]>(`/modules?${p}`)
        .then((r) => {
          setRows(r);
          setError(null);
        })
        .catch((e) => {
          setRows([]);
          setError(errorMessage(d, e instanceof ApiError ? e.code : undefined));
        });
    }, 250);
    return () => clearTimeout(h);
  }, [q, familyId, status, tab, d]);
  const tabs: Array<'official' | 'mine' | 'pending'> = ['official', ...(design ? (['mine'] as const) : []), ...(manage ? (['pending'] as const) : [])];

  return (
    <div className="space-y-4">
      {tabs.length > 1 && (
        <nav aria-label={t.title} className="flex gap-1 border-b border-slate-200">
          {tabs.map((k) => (
            <button
              key={k}
              aria-current={tab === k ? 'page' : undefined}
              onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-600 hover:text-slate-900'}`}
            >
              {t.tabs[k]}
            </button>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full max-w-sm"><Input type="search" aria-label={t.search} placeholder={t.search} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="w-56">
          <Select aria-label={t.family} value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
            <option value="">{t.allFamilies}</option>
            {(fams ?? []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </Select>
        </div>
        {tab === 'official' && <div role="group" aria-label={d.catalog.status} className="flex gap-1">
          {(['PUBLISHED', 'ARCHIVED'] as const).map((s) => (
            <Button key={s} variant={status === s ? 'primary' : 'secondary'} aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === 'PUBLISHED' ? t.published : t.archived}
            </Button>
          ))}
        </div>}
        <div className="flex-1" />
        {manage && (
          <Link href="/app/modulos/nuevo" className="inline-flex items-center justify-center rounded-md bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700">{t.newModule}</Link>
        )}
      </div>
      {!manage && tab === 'official' && <Alert kind="info">{t.readOnly}</Alert>}
      {error && <Alert>{error}</Alert>}
      {rows === null && <Card className="p-6 text-center text-sm text-slate-500">{d.common.loading}</Card>}
      {rows?.length === 0 && <Card className="p-6 text-center text-sm text-slate-500">{q || familyId ? d.common.empty : tab === 'mine' ? t.mineEmpty : tab === 'pending' ? t.pendingEmpty : status === 'ARCHIVED' ? d.common.empty : t.empty}</Card>}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows?.map((m) => (
          <li key={m.id}>
            <Card className="flex h-full flex-col overflow-hidden">
              {m.thumbnailUrl ? (
                <img src={m.thumbnailUrl} alt={m.name} className="h-40 w-full bg-slate-50 object-contain" />
              ) : (
                <div className="flex h-40 items-center justify-center bg-slate-50 text-xs text-slate-400">{d.catalog.noPhoto}</div>
              )}
              <div className="flex flex-1 flex-col gap-1.5 p-4 text-sm">
                <div className="flex items-center gap-2">
                  {m.moduleCode ? <span className="font-mono text-xs text-slate-500">{m.moduleCode}</span> : <Badge tone="amber">{t.draft}</Badge>}
                  {m.moduleCode && <Badge tone="slate">{t.version} {m.versionNumber}</Badge>}
                  {m.publicationStatus !== 'PUBLISHED' && <Badge>{t.statuses[m.publicationStatus]}</Badge>}
                </div>
                <Link href={`/app/modulos/${m.id}`} className="text-base font-semibold text-brand-700 hover:underline">{m.name}</Link>
                {m.family && <p className="text-slate-600">{m.family.name}</p>}
                {tab !== 'official' && <p className="text-slate-600">{t.author}: {m.createdBy.fullName}</p>}
                <p className="text-slate-600">{formatDimensions(m.dimensions, d.catalog.dims, locale) || '—'}</p>
                <p className="text-slate-600">{t.seats}: {m.seatCount ?? '—'} · {f(t.componentCount, { n: m.componentCount })}</p>
                <p className="mt-auto pt-1 text-amber-800">{t.price}: {t.noPrice}</p>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
