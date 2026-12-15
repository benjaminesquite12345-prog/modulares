'use client';
import Link from 'next/link';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { MODULE_FILE_MIME, MODULE_FILE_TYPES, type ModuleDetail, type ModuleFileType } from '@modulares/contracts';
import { Alert, Badge, Button, Card } from '@/components/ui';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { formatDimensions } from '@/lib/catalog';
import { errorMessage, useI18n } from '@/i18n';

type Msg = { kind: 'error' | 'success'; text: string } | null;

/** Ficha y detalle de un módulo: imagen, medidas, puestos, precio, componentes, materiales, archivos y versiones. */
export default function ModuleSheet({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const { d, f, locale } = useI18n();
  const t = d.modules;
  const manage = can('modules.manage');
  const [version, setVersion] = useState<number | undefined>(undefined);
  const [m, setM] = useState<ModuleDetail | null>(null);
  const [img, setImg] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const inputs = useRef<Partial<Record<ModuleFileType, HTMLInputElement | null>>>({});
  const nf = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-GT', { maximumFractionDigits: 3 });
  const dfmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-GT', { dateStyle: 'medium' });
  const fail = useCallback((e: unknown) => setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) }), [d]);

  const load = useCallback(() => {
    api<ModuleDetail>(`/modules/${id}${version ? `?version=${version}` : ''}`).then(setM).catch(fail);
  }, [id, version, fail]);
  useEffect(load, [load]);

  const imageId = m?.files.find((x) => x.fileType === 'IMAGE')?.id;
  useEffect(() => {
    setImg(null);
    if (imageId) api<{ url: string }>(`/modules/${id}/files/${imageId}/url`).then((r) => setImg(r.url)).catch(() => setImg(null));
  }, [id, imageId]);

  async function upload(type: ModuleFileType, file: File) {
    setBusy(type);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const up = await api<{ id: string }>('/files', { method: 'POST', body: fd });
      setM(await api<ModuleDetail>(`/modules/${id}/files`, { method: 'POST', json: { fileId: up.id, fileType: type } }));
      setMsg({ kind: 'success', text: d.catalog.fileAdded });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
      const el = inputs.current[type];
      if (el) el.value = '';
    }
  }

  async function toggle() {
    if (!m) return;
    try {
      setM(await api<ModuleDetail>(`/modules/${id}/${m.publicationStatus === 'PUBLISHED' ? 'archive' : 'restore'}`, { method: 'POST', json: {} }));
      setMsg({ kind: 'success', text: d.common.saved });
    } catch (e) {
      fail(e);
    }
  }

  async function open(linkId: string) {
    try {
      window.open((await api<{ url: string }>(`/modules/${id}/files/${linkId}/url`)).url, '_blank', 'noopener');
    } catch (e) {
      fail(e);
    }
  }

  if (!m) return msg ? <Alert>{msg.text}</Alert> : <Card className="p-6 text-sm text-slate-500">{d.common.loading}</Card>;
  const editable = manage && m.publicationStatus === 'PUBLISHED' && m.isCurrentVersion;
  const btn = 'inline-flex items-center rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-slate-50';

  return (
    <div className="space-y-5">
      <Link href="/app/modulos" className="text-sm text-brand-700 hover:underline">← {t.back}</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">
            {m.name} {m.publicationStatus === 'ARCHIVED' && <Badge>{t.statuses.ARCHIVED}</Badge>}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            <span className="font-mono">{m.moduleCode}</span> · {t.version} {m.versionNumber}
            {m.version.versionLabel ? ` (${m.version.versionLabel})` : ''}
            {m.family ? ` · ${m.family.name}` : ''}
          </p>
        </div>
        {manage && (
          <div className="flex flex-wrap gap-2">
            {editable && <Link href={`/app/modulos/${m.id}/editar`} className={btn}>{t.editInfo}</Link>}
            {editable && <Link href={`/app/modulos/${m.id}/nueva-version`} className={btn}>{t.newVersion}</Link>}
            {m.isCurrentVersion && (
              <Button variant={m.publicationStatus === 'PUBLISHED' ? 'danger' : 'secondary'} onClick={toggle}>
                {m.publicationStatus === 'PUBLISHED' ? d.catalog.archive : d.catalog.restore}
              </Button>
            )}
          </div>
        )}
      </div>
      {!m.isCurrentVersion && (
        <Alert kind="info">
          {f(t.viewing, { n: m.versionNumber })}{' '}
          <button className="font-medium underline" onClick={() => setVersion(undefined)}>{t.seeCurrent}</button>
        </Alert>
      )}
      {!manage && <Alert kind="info">{t.readOnly}</Alert>}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <Card className="overflow-hidden">
          {img ? <img src={img} alt={m.name} className="h-64 w-full bg-slate-50 object-contain" /> : <div className="flex h-64 items-center justify-center bg-slate-50 text-sm text-slate-400">{d.catalog.noPhoto}</div>}
        </Card>
        <Card className="p-5">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-slate-500">{t.dimensions}</dt><dd className="font-medium">{formatDimensions(m.dimensions, d.catalog.dims, locale) || '—'}</dd></div>
            <div><dt className="text-slate-500">{t.seats}</dt><dd className="font-medium">{m.seatCount ?? '—'}</dd></div>
            <div><dt className="text-slate-500">{t.materials}</dt><dd className="font-medium">{m.materials.map((x) => x.name).join(', ') || '—'}</dd></div>
            <div><dt className="text-slate-500">{t.totalPrice}</dt><dd className="text-amber-800">{t.noPrice}</dd></div>
            {m.description && <div><dt className="text-slate-500">{d.catalog.description}</dt><dd>{m.description}</dd></div>}
          </dl>
          <p className="mt-4 text-xs text-slate-500">{t.rulesPending}</p>
        </Card>
      </div>

      <Card className="overflow-x-auto">
        <h3 className="px-5 pt-4 font-semibold">{t.components}</h3>
        <table className="mt-2 w-full min-w-[640px] text-left text-sm">
          <thead className="border-y border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-2.5 font-medium">{d.catalog.modularCode}</th>
              <th className="px-5 py-2.5 font-medium">{d.catalog.name}</th>
              <th className="px-5 py-2.5 font-medium">{d.catalog.material}</th>
              <th className="px-5 py-2.5 font-medium">{d.catalog.dimensions}</th>
              <th className="px-5 py-2.5 text-right font-medium">{t.quantity}</th>
              <th className="px-5 py-2.5 font-medium">{t.price}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {m.components.map((l) => (
              <tr key={l.component.id}>
                <td className="px-5 py-2.5 font-mono text-xs">
                  <Link href={`/app/biblioteca/componentes/${l.component.id}`} className="text-brand-700 hover:underline">{l.component.modularCode}</Link>
                </td>
                <td className="px-5 py-2.5">
                  {l.component.name} {l.isAccessory && <Badge tone="slate">{t.accessory}</Badge>}{' '}
                  {l.component.status === 'ARCHIVED' && <Badge tone="amber">{t.archivedComponent}</Badge>}
                </td>
                <td className="px-5 py-2.5">{l.component.material?.name ?? '—'}</td>
                <td className="px-5 py-2.5 text-slate-600">{formatDimensions(l.component.dimensions, d.catalog.dims, locale) || '—'}</td>
                <td className="px-5 py-2.5 text-right font-medium">{nf.format(l.quantity)}</td>
                <td className="px-5 py-2.5 text-amber-800">{t.noPrice}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {MODULE_FILE_TYPES.map((type) => {
        const list = m.files.filter((x) => x.fileType === type);
        return (
          <Card key={type} className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">{t.files[type]}</h3>
                <p className="text-xs text-slate-500">{t.fileHints[type]}</p>
              </div>
              {editable && (
                <>
                  <input
                    ref={(el) => {
                      inputs.current[type] = el;
                    }}
                    type="file"
                    accept={[...MODULE_FILE_MIME[type], ...(type === 'MODEL_3D' ? ['.skp'] : [])].join(',')}
                    className="sr-only"
                    aria-label={`${d.catalog.upload}: ${t.files[type]}`}
                    onChange={(e) => e.target.files?.[0] && upload(type, e.target.files[0])}
                  />
                  <Button variant="secondary" busy={busy === type} onClick={() => inputs.current[type]?.click()}>{d.catalog.upload}</Button>
                </>
              )}
            </div>
            {list.length === 0 ? (
              <p className="text-sm text-slate-500">{d.catalog.noFiles}</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {list.map((x) => (
                  <li key={x.id} className="flex items-center gap-3 py-2">
                    <span className="font-medium">{x.originalName}</span>
                    <span className="ml-auto"><Button variant="secondary" onClick={() => open(x.id)}>{d.catalog.download}</Button></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}

      <Card className="p-5">
        <h3 className="font-semibold">{t.versions}</h3>
        <ul className="mt-2 divide-y divide-slate-100 text-sm">
          {m.versions.map((v, i) => (
            <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
              <button className="font-medium text-brand-700 hover:underline" onClick={() => setVersion(i === 0 ? undefined : v.versionNumber)}>
                {t.version} {v.versionNumber}{v.versionLabel ? ` (${v.versionLabel})` : ''}
              </button>
              {i === 0 && <Badge tone="green">{t.current}</Badge>}
              {v.versionNumber === m.versionNumber && <Badge tone="brand">✓</Badge>}
              <span className="text-slate-600">{v.changeNote ?? ''}</span>
              <span className="ml-auto text-xs text-slate-500">
                {t.approvedBy} {v.approvedBy ?? '—'}{v.approvedAt ? ` · ${dfmt.format(new Date(v.approvedAt))}` : ''}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
