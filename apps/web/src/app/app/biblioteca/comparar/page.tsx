'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DIMENSION_KEYS, type ComparedComponent } from '@modulares/contracts';
import { Alert, Button, Card } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { useCompare } from '@/lib/catalog';
import { errorMessage, useI18n } from '@/i18n';

/** Comparador de hasta 4 componentes (Documento 04 §5). Resalta las filas con valores distintos. */
export default function ComparePage() {
  const { d, locale } = useI18n();
  const compare = useCompare();
  const [ids, setIds] = useState<string[] | null>(null);
  const [rows, setRows] = useState<ComparedComponent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const nf = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-GT', { maximumFractionDigits: 2 });

  useEffect(() => {
    setIds((new URLSearchParams(window.location.search).get('ids') ?? '').split(',').filter(Boolean));
  }, []);

  useEffect(() => {
    if (!ids) return;
    if (ids.length < 2) {
      setRows([]);
      return;
    }
    api<ComparedComponent[]>(`/catalog/components/compare?ids=${ids.join(',')}`)
      .then(setRows)
      .catch((e) => setError(errorMessage(d, e instanceof ApiError ? e.code : undefined)));
  }, [ids, d]);

  function remove(id: string) {
    const c = rows?.find((r) => r.id === id);
    if (c && compare.has(id)) compare.toggle({ id, modularCode: c.modularCode });
    const next = (ids ?? []).filter((x) => x !== id);
    window.history.replaceState(null, '', `?ids=${next.join(',')}`);
    setRows((rs) => rs?.filter((r) => r.id !== id) ?? null);
    if (next.length < 2) setIds(next);
  }

  const back = <Link href="/app/biblioteca" className="text-sm text-brand-700 hover:underline">← {d.catalog.backToList}</Link>;
  if (error) return <div className="space-y-4">{back}<Alert>{error}</Alert></div>;
  if (!rows) return <Card className="p-6 text-sm text-slate-500">{d.common.loading}</Card>;
  if (rows.length < 2) return <div className="space-y-4">{back}<Alert kind="info">{d.catalog.compareNeedTwo}</Alert></div>;

  const lines: Array<{ label: string; value: (c: ComparedComponent) => string; mono?: boolean }> = [
    { label: d.catalog.modularCode, value: (c) => c.modularCode, mono: true },
    { label: d.catalog.manufacturingCode, value: (c) => c.manufacturingCode ?? d.catalog.pending, mono: true },
    { label: d.catalog.material, value: (c) => c.material?.name ?? '—' },
    { label: d.catalog.categories, value: (c) => c.categories.map((k) => k.name).join(', ') },
    ...DIMENSION_KEYS.map((k) => ({ label: `${d.catalog.dims[k]} (mm)`, value: (c: ComparedComponent) => (c.dimensions[k] !== undefined ? nf.format(c.dimensions[k]!) : '—') })),
    { label: d.catalog.compatibility, value: (c) => c.families.map((f) => f.name).join(', ') || '—' },
    { label: d.catalog.description, value: (c) => c.description ?? '—' },
    { label: d.catalog.price, value: () => d.catalog.pricePhase4 },
  ];

  return (
    <div className="space-y-4">
      {back}
      <h2 className="text-base font-semibold">{d.catalog.compareTitle}</h2>
      <p className="text-xs text-slate-500">
        <span className="mr-1 inline-block h-3 w-3 rounded-sm bg-amber-100 align-middle" aria-hidden /> {d.catalog.compareLegend}
      </p>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[720px] table-fixed text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200">
              <th className="w-44 px-4 py-3" />
              {rows.map((c) => (
                <th key={c.id} scope="col" className="px-4 py-3 align-top font-normal">
                  {c.thumbnailUrl ? (
                    <img src={c.thumbnailUrl} alt={c.name} className="mb-2 h-28 w-full rounded border border-slate-200 bg-slate-50 object-contain" />
                  ) : (
                    <div className="mb-2 flex h-28 w-full items-center justify-center rounded border border-dashed border-slate-200 text-xs text-slate-400">{d.catalog.noPhoto}</div>
                  )}
                  <Link href={`/app/biblioteca/componentes/${c.id}`} className="font-semibold text-brand-700 hover:underline">{c.name}</Link>
                  <div className="mt-1">
                    <Button variant="ghost" onClick={() => remove(c.id)}>{d.catalog.remove}</Button>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((l) => {
              const values = rows.map(l.value);
              const differs = new Set(values).size > 1;
              return (
                <tr key={l.label} className={differs ? 'bg-amber-50' : undefined} data-differs={differs || undefined}>
                  <th scope="row" className="px-4 py-2.5 font-medium text-slate-600">{l.label}</th>
                  {values.map((v, i) => (
                    <td key={rows[i]!.id} className={`px-4 py-2.5 ${l.mono ? 'font-mono text-xs' : ''}`}>{v}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
