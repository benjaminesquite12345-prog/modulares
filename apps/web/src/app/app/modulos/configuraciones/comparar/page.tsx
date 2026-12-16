'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { ConfigurationDetail } from '@modulares/contracts';
import { Alert, Button, Card } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { formatDimensions } from '@/lib/catalog';
import { useConfigCompare } from '@/lib/configs';
import { errorMessage, useI18n } from '@/i18n';

/** Comparador de hasta 4 configuraciones (Documento 04 §6). Resalta las filas con valores distintos. */
export default function CompareConfigurationsPage() {
  const { d, f, locale } = useI18n();
  const t = d.configs;
  const compare = useConfigCompare();
  const [ids, setIds] = useState<string[] | null>(null);
  const [rows, setRows] = useState<ConfigurationDetail[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nf = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-GT', { maximumFractionDigits: 3 });

  useEffect(() => {
    setIds((new URLSearchParams(window.location.search).get('ids') ?? '').split(',').filter(Boolean));
  }, []);
  useEffect(() => {
    if (!ids) return;
    if (ids.length < 2) return setRows([]);
    api<ConfigurationDetail[]>(`/configurations/compare?ids=${ids.join(',')}`)
      .then(setRows)
      .catch((e) => setError(errorMessage(d, e instanceof ApiError ? e.code : undefined)));
  }, [ids, d]);

  function remove(id: string) {
    compare.remove(id);
    const next = (ids ?? []).filter((x) => x !== id);
    window.history.replaceState(null, '', `?ids=${next.join(',')}`);
    setRows((rs) => rs?.filter((r) => r.id !== id) ?? null);
    if (next.length < 2) setIds(next);
  }

  const back = <Link href="/app/modulos/configuraciones" className="text-sm text-brand-700 hover:underline">← {t.back}</Link>;
  if (error) return <div className="space-y-4">{back}<Alert>{error}</Alert></div>;
  if (!rows) return <Card className="p-6 text-sm text-slate-500">{d.common.loading}</Card>;
  if (rows.length < 2) return <div className="space-y-4">{back}<Alert kind="info">{t.compareNeedTwo}</Alert></div>;

  // Componentes de todas, para comparar su total línea por línea.
  const allComps = new Map<string, string>();
  for (const r of rows) for (const b of r.bom) allComps.set(b.component.id, `${b.component.modularCode} · ${b.component.name}`);
  const allMods = new Map<string, string>();
  for (const r of rows) for (const m of r.modules) allMods.set(m.module.id, `${m.module.moduleCode ?? '—'} · ${m.module.name}`);

  const lines: Array<{ label: string; value: (c: ConfigurationDetail) => string; mono?: boolean; group?: string }> = [
    { label: t.code, value: (c) => c.configurationCode ?? '—', mono: true },
    { label: d.modules.version, value: (c) => String(c.versionNumber) },
    { label: t.arrangement, value: (c) => t.arrangements[c.arrangementType] },
    { label: d.modules.family, value: (c) => c.family?.name ?? '—' },
    { label: t.dimensions, value: (c) => formatDimensions(c.dimensions, d.catalog.dims, locale) || '—' },
    { label: d.modules.seats, value: (c) => (c.seatCount ?? '—').toString() },
    { label: t.sectionModules, value: (c) => f(t.moduleCount, { n: c.moduleCount }) },
    ...[...allMods].map(([mid, label]) => ({
      label,
      group: t.modules,
      value: (c: ConfigurationDetail) => {
        const m = c.modules.filter((x) => x.module.id === mid);
        return m.length ? m.map((x) => `${x.quantity} × v${x.versionNumber}`).join(', ') : '—';
      },
    })),
    ...[...allComps].map(([cid, label]) => ({
      label,
      group: t.bom,
      value: (c: ConfigurationDetail) => {
        const b = c.bom.find((x) => x.component.id === cid);
        return b ? nf.format(b.quantity) : '—';
      },
    })),
    { label: d.modules.materials, value: (c) => c.materials.map((m) => m.name).join(', ') || '—' },
    { label: d.modules.totalPrice, value: () => d.modules.noPrice },
  ];
  let lastGroup: string | undefined;

  return (
    <div className="space-y-4">
      {back}
      <h2 className="text-base font-semibold">{t.compareTitle}</h2>
      <p className="text-xs text-slate-500">
        <span className="mr-1 inline-block h-3 w-3 rounded-sm bg-amber-100 align-middle" aria-hidden /> {t.compareLegend}
      </p>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[760px] table-fixed text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="w-52 px-4 py-3" />
              {rows.map((c) => (
                <th key={c.id} scope="col" className="px-4 py-3 align-top font-normal">
                  {c.thumbnailUrl ? (
                    <img src={c.thumbnailUrl} alt={c.name} className="mb-2 h-28 w-full rounded border border-slate-200 bg-slate-50 object-contain" />
                  ) : (
                    <div className="mb-2 flex h-28 w-full items-center justify-center rounded border border-dashed border-slate-200 text-xs text-slate-400">{d.catalog.noPhoto}</div>
                  )}
                  <Link href={`/app/modulos/configuraciones/${c.id}`} className="font-semibold text-brand-700 hover:underline">{c.name}</Link>
                  <div className="mt-1"><Button variant="ghost" onClick={() => remove(c.id)}>{t.remove}</Button></div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.flatMap((l) => {
              const vals = rows.map((c) => l.value(c));
              const differs = new Set(vals).size > 1;
              const out = [];
              if (l.group && l.group !== lastGroup) {
                out.push(
                  <tr key={`g-${l.group}`} className="bg-slate-50">
                    <th colSpan={rows.length + 1} className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{l.group}</th>
                  </tr>,
                );
              }
              lastGroup = l.group;
              out.push(
                <tr key={`${l.group ?? ''}-${l.label}`} className={`border-b border-slate-100 ${differs ? 'bg-amber-50' : ''}`} data-differs={differs || undefined}>
                  <th scope="row" className="px-4 py-2.5 font-medium text-slate-600">{l.label}</th>
                  {vals.map((v, i) => <td key={i} className={`px-4 py-2.5 ${l.mono ? 'font-mono text-xs' : ''}`}>{v}</td>)}
                </tr>,
              );
              return out;
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
