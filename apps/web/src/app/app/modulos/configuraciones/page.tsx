'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ARRANGEMENT_TYPES, type ConfigurationSummary } from '@modulares/contracts';
import { Alert, Badge, Button, Card, Input, Select } from '@/components/ui';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { formatDimensions, useFamilies } from '@/lib/catalog';
import { daysLeft, useConfigCompare } from '@/lib/configs';
import { errorMessage, useI18n } from '@/i18n';

type Tab = 'official' | 'mine' | 'tests' | 'pending';

/** Configuraciones completas: oficiales, borradores, pruebas y por aprobar; selección para comparar. */
export default function ConfigurationsPage() {
  const { can } = useSession();
  const { d, f, locale } = useI18n();
  const t = d.configs;
  const manage = can('modules.manage');
  const design = can('modules.design');
  const fams = useFamilies();
  const compare = useConfigCompare();
  const [tab, setTab] = useState<Tab>('official');
  const [q, setQ] = useState('');
  const [familyId, setFamilyId] = useState('');
  const [arrangement, setArrangement] = useState('');
  const [status, setStatus] = useState<'PUBLISHED' | 'ARCHIVED'>('PUBLISHED');
  const [rows, setRows] = useState<ConfigurationSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const p = new URLSearchParams({ status: tab === 'official' ? status : tab === 'mine' ? 'MINE' : tab === 'tests' ? 'TESTS' : 'PENDING' });
    if (q.trim()) p.set('q', q.trim());
    if (familyId) p.set('familyId', familyId);
    if (arrangement) p.set('arrangementType', arrangement);
    const h = setTimeout(() => {
      api<ConfigurationSummary[]>(`/configurations?${p}`)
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
  }, [q, familyId, arrangement, status, tab, d]);

  const tabs: Tab[] = ['official', ...(design ? (['mine', 'tests'] as const) : []), ...(manage ? (['pending'] as const) : [])];
  const emptyText = q || familyId || arrangement ? d.common.empty : tab === 'mine' ? t.mineEmpty : tab === 'tests' ? t.testsEmpty : tab === 'pending' ? t.pendingEmpty : status === 'ARCHIVED' ? d.common.empty : t.empty;

  return (
    <div className="space-y-4">
      {tabs.length > 1 && (
        <div role="group" aria-label={t.title} className="flex flex-wrap gap-1">
          {tabs.map((k) => (
            <Button key={k} variant={tab === k ? 'primary' : 'secondary'} aria-pressed={tab === k} onClick={() => setTab(k)}>{t.tabs[k]}</Button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-full max-w-xs"><Input type="search" aria-label={t.search} placeholder={t.search} value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div className="w-48">
          <Select aria-label={t.arrangement} value={arrangement} onChange={(e) => setArrangement(e.target.value)}>
            <option value="">{t.allArrangements}</option>
            {ARRANGEMENT_TYPES.map((a) => <option key={a} value={a}>{t.arrangements[a]}</option>)}
          </Select>
        </div>
        <div className="w-52">
          <Select aria-label={d.modules.family} value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
            <option value="">{d.modules.allFamilies}</option>
            {(fams ?? []).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
        </div>
        {tab === 'official' && (
          <div role="group" aria-label={d.catalog.status} className="flex gap-1">
            {(['PUBLISHED', 'ARCHIVED'] as const).map((s) => (
              <Button key={s} variant={status === s ? 'primary' : 'secondary'} aria-pressed={status === s} onClick={() => setStatus(s)}>
                {s === 'PUBLISHED' ? t.published : t.archived}
              </Button>
            ))}
          </div>
        )}
        <div className="flex-1" />
        {(manage || design) && (
          <Link href="/app/modulos/configuraciones/nueva" className="inline-flex items-center justify-center rounded-md bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700">{t.newConfig}</Link>
        )}
      </div>

      {compare.items.length > 0 && (
        <Card className="flex flex-wrap items-center gap-3 p-3 text-sm">
          <span className="font-medium">{t.compareSelected}:</span>
          {compare.items.map((i) => <Badge key={i.id} tone="brand">{i.label}</Badge>)}
          <span className="flex-1" />
          {compare.items.length < 2 ? (
            <span className="text-slate-500">{t.compareNeedTwo}</span>
          ) : (
            <Link href={`/app/modulos/configuraciones/comparar?ids=${compare.items.map((i) => i.id).join(',')}`} className="rounded-md bg-brand-600 px-3 py-1.5 font-medium text-white hover:bg-brand-700">
              {t.compareNow} ({compare.items.length})
            </Link>
          )}
          <Button variant="ghost" onClick={compare.clear}>{t.clearCompare}</Button>
        </Card>
      )}

      {!manage && tab === 'official' && <Alert kind="info">{t.readOnly}</Alert>}
      {error && <Alert>{error}</Alert>}
      {rows === null && <Card className="p-6 text-center text-sm text-slate-500">{d.common.loading}</Card>}
      {rows?.length === 0 && <Card className="p-6 text-center text-sm text-slate-500">{emptyText}</Card>}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {rows?.map((c) => {
          const label = c.configurationCode ?? c.name;
          const official = c.publicationStatus === 'PUBLISHED' || c.publicationStatus === 'ARCHIVED';
          return (
            <li key={c.id}>
              <Card className="flex h-full flex-col overflow-hidden">
                {c.thumbnailUrl ? (
                  <img src={c.thumbnailUrl} alt={c.name} className="h-40 w-full bg-slate-50 object-contain" />
                ) : (
                  <div className="flex h-40 items-center justify-center bg-slate-50 text-xs text-slate-400">{d.catalog.noPhoto}</div>
                )}
                <div className="flex flex-1 flex-col gap-1.5 p-4 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    {c.configurationCode ? <span className="font-mono text-xs text-slate-500">{c.configurationCode}</span> : <Badge tone="amber">{c.publicationStatus === 'TEST' ? t.test : t.draft}</Badge>}
                    {c.configurationCode && <Badge tone="slate">{d.modules.version} {c.versionNumber}</Badge>}
                    <Badge tone="brand">{t.arrangements[c.arrangementType]}</Badge>
                    {c.publicationStatus !== 'PUBLISHED' && c.publicationStatus !== 'TEST' && <Badge>{t.statuses[c.publicationStatus]}</Badge>}
                    {c.publicationStatus === 'TEST' && (c.expired ? <Badge tone="red">{t.expired}</Badge> : <Badge tone="amber">{f(t.expiresIn, { n: daysLeft(c.expiresAt) })}</Badge>)}
                  </div>
                  <Link href={`/app/modulos/configuraciones/${c.id}`} className="text-base font-semibold text-brand-700 hover:underline">{c.name}</Link>
                  {c.family && <p className="text-slate-600">{c.family.name}</p>}
                  <p className="text-slate-600">{formatDimensions(c.dimensions, d.catalog.dims, locale) || '—'}</p>
                  <p className="text-slate-600">{d.modules.seats}: {c.seatCount ?? '—'} · {f(t.moduleCount, { n: c.moduleCount })}</p>
                  {tab !== 'official' && <p className="text-slate-600">{t.author}: {c.createdBy.fullName}</p>}
                  <p className="mt-auto pt-1 text-amber-800">{d.modules.price}: {d.modules.noPrice}</p>
                  {official && (
                    <label className="inline-flex items-center gap-1.5 pt-1 text-sm">
                      <input
                        type="checkbox"
                        checked={compare.has(c.id)}
                        disabled={!compare.has(c.id) && compare.full}
                        onChange={() => compare.toggle({ id: c.id, label })}
                        aria-label={`${t.addToCompare}: ${label}`}
                      />
                      {t.compare}
                    </label>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      {compare.full && <p className="text-xs text-slate-500">{t.compareMax}</p>}
    </div>
  );
}
