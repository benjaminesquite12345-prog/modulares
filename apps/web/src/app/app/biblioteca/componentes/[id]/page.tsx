'use client';
import Link from 'next/link';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import {
  COMPONENT_FILE_MIME,
  COMPONENT_FILE_TYPES,
  DIMENSION_KEYS,
  type CompatibilityView,
  type ComponentDetail,
  type ComponentFileType,
  type ComponentFileView,
} from '@modulares/contracts';
import { Alert, Badge, Button, Card, Select } from '@/components/ui';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { useCompare, useFamilies } from '@/lib/catalog';
import { FavoriteButton } from '@/components/favorite-button';
import { errorMessage, useI18n } from '@/i18n';

type Msg = { kind: 'error' | 'success'; text: string } | null;

/** URL temporal (5 min) de un archivo de la ficha; se pide solo tras validar permisos en el servidor. */
function fileUrl(componentId: string, linkId: string) {
  return api<{ url: string }>(`/catalog/components/${componentId}/files/${linkId}/url`).then((r) => r.url);
}

function Photo({ componentId, f, alt }: { componentId: string; f: ComponentFileView; alt: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    fileUrl(componentId, f.id).then(setSrc).catch(() => setSrc(null));
  }, [componentId, f.id]);
  return src ? (
    <img src={src} alt={alt} className="h-40 w-full rounded-md border border-slate-200 bg-slate-50 object-contain" />
  ) : (
    <div className="h-40 w-full animate-pulse rounded-md bg-slate-100" />
  );
}

/** Familias compatibles: solo las que marca una persona (diseñador o administrador). */
function Compatibilities({ c }: { c: ComponentDetail }) {
  const { can } = useSession();
  const { d } = useI18n();
  const edit = can('catalog.compatibility.manage') && c.status === 'ACTIVE';
  const families = useFamilies();
  const [list, setList] = useState<CompatibilityView[] | null>(null);
  const [familyId, setFamilyId] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  const base = `/catalog/components/${c.id}/compatibilities`;
  useEffect(() => {
    api<CompatibilityView[]>(base).then(setList).catch(() => setList([]));
  }, [base]);

  async function run(path: string, body: unknown, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      setList(await api<CompatibilityView[]>(path, { method: 'POST', json: body }));
      setFamilyId('');
      setMsg({ kind: 'success', text: ok });
    } catch (e) {
      setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) });
    } finally {
      setBusy(false);
    }
  }

  const available = (families ?? []).filter((f) => !list?.some((k) => k.family.id === f.id));
  return (
    <Card className="space-y-3 p-5">
      <div>
        <h3 className="font-semibold">{d.catalog.compatibility}</h3>
        <p className="text-xs text-slate-500">{d.catalog.compatibilityHelp}</p>
      </div>
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}
      {list?.length === 0 && <p className="text-sm text-slate-500">{d.catalog.noCompatibility}</p>}
      {list && list.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {list.map((k) => (
            <li key={k.id} className="flex items-center gap-2 rounded-md border border-slate-200 px-2.5 py-1.5 text-sm" title={`${d.catalog.markedBy}: ${k.createdBy.fullName}`}>
              <span className="font-medium">{k.family.name}</span>
              <span className="font-mono text-xs text-slate-500">{k.family.code}</span>
              {k.family.status === 'ARCHIVED' && <Badge>{d.catalog.statuses.ARCHIVED}</Badge>}
              {edit && (
                <button className="text-xs text-red-700 hover:underline" disabled={busy} onClick={() => run(`${base}/${k.id}/remove`, {}, d.catalog.compatibilityRemoved)}>
                  {d.catalog.remove}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {edit && families && (
        families.length === 0 ? (
          <p className="text-sm text-amber-800">{d.catalog.noFamiliesYet}</p>
        ) : (
          available.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <div className="w-64">
                <Select aria-label={d.catalog.chooseFamily} value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
                  <option value="">{d.catalog.chooseFamily}</option>
                  {available.map((f) => <option key={f.id} value={f.id}>{f.name} ({f.code})</option>)}
                </Select>
              </div>
              <Button variant="secondary" busy={busy} disabled={!familyId} onClick={() => run(base, { familyId }, d.catalog.compatibilityAdded)}>
                {d.catalog.markCompatible}
              </Button>
            </div>
          )
        )
      )}
    </Card>
  );
}

export default function ComponentSheet({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can } = useSession();
  const { d, locale } = useI18n();
  const manage = can('catalog.manage');
  const [c, setC] = useState<ComponentDetail | null>(null);
  const compare = useCompare();
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const inputs = useRef<Partial<Record<ComponentFileType, HTMLInputElement | null>>>({});
  const nf = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-GT', { maximumFractionDigits: 2 });
  const fail = useCallback((e: unknown) => setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) }), [d]);

  const load = useCallback(() => {
    api<ComponentDetail>(`/catalog/components/${id}`).then(setC).catch(fail);
  }, [id, fail]);
  useEffect(load, [load]);

  async function upload(type: ComponentFileType, file: File) {
    setBusy(type);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const up = await api<{ id: string }>('/files', { method: 'POST', body: fd });
      await api(`/catalog/components/${id}/files`, { method: 'POST', json: { fileId: up.id, fileType: type } });
      setMsg({ kind: 'success', text: d.catalog.fileAdded });
      load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
      const el = inputs.current[type];
      if (el) el.value = '';
    }
  }

  async function act(path: string, success: string, body: unknown = {}) {
    setMsg(null);
    try {
      await api(`/catalog/components/${id}/${path}`, { method: 'POST', json: body });
      setMsg({ kind: 'success', text: success });
      load();
    } catch (e) {
      fail(e);
    }
  }

  async function open(f: ComponentFileView) {
    try {
      window.open(await fileUrl(id, f.id), '_blank', 'noopener');
    } catch (e) {
      fail(e);
    }
  }

  if (!c) return msg ? <Alert>{msg.text}</Alert> : <Card className="p-6 text-sm text-slate-500">{d.common.loading}</Card>;
  const dims = DIMENSION_KEYS.filter((k) => c.dimensions[k] !== undefined);

  return (
    <div className="space-y-5">
      <Link href="/app/biblioteca" className="text-sm text-brand-700 hover:underline">← {d.catalog.backToList}</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <FavoriteButton c={c} onChange={(on) => setC({ ...c, isFavorite: on })} />
            {c.name} {c.status === 'ARCHIVED' && <Badge>{d.catalog.statuses.ARCHIVED}</Badge>}
          </h2>
          <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <div><dt className="inline text-slate-500">{d.catalog.modularCode}: </dt><dd className="inline font-mono font-medium">{c.modularCode}</dd></div>
            <div>
              <dt className="inline text-slate-500">{d.catalog.manufacturingCode}: </dt>
              <dd className="inline font-mono font-medium">{c.manufacturingCode ?? <span className="font-sans text-amber-700">{d.catalog.pending}</span>}</dd>
            </div>
          </dl>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            aria-pressed={compare.has(c.id)}
            disabled={!compare.has(c.id) && compare.full}
            onClick={() => compare.toggle({ id: c.id, modularCode: c.modularCode })}
          >
            {compare.has(c.id) ? d.catalog.removeFromCompare : d.catalog.addToCompare}
          </Button>
        {manage && (
          <div className="flex gap-2">
            {c.status === 'ACTIVE' && (
              <Link href={`/app/biblioteca/componentes/${c.id}/editar`} className="inline-flex items-center rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-slate-50">
                {d.catalog.edit}
              </Link>
            )}
            <Button variant={c.status === 'ACTIVE' ? 'danger' : 'secondary'} onClick={() => act(c.status === 'ACTIVE' ? 'archive' : 'restore', d.common.saved)}>
              {c.status === 'ACTIVE' ? d.catalog.archive : d.catalog.restore}
            </Button>
          </div>
        )}
        </div>
      </div>
      {!manage && <Alert kind="info">{d.catalog.readOnly}</Alert>}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="p-5">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-slate-500">{d.catalog.material}</dt><dd className="font-medium">{c.material ? `${c.material.name} (${c.material.code})` : '—'}</dd></div>
            <div>
              <dt className="text-slate-500">{d.catalog.categories}</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {c.categories.map((k) => <Badge key={k.id} tone={k.isPrimary ? 'brand' : 'slate'}>{k.name}{k.isPrimary ? ` · ${d.catalog.primaryTag}` : ''}</Badge>)}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">{d.catalog.dimensions}</dt>
              <dd>
                {dims.length === 0 ? <span className="text-slate-500">{d.catalog.noDimensions}</span> : (
                  <ul className="mt-1 grid grid-cols-2 gap-1">
                    {dims.map((k) => <li key={k}><span className="text-slate-500">{d.catalog.dims[k]}:</span> <span className="font-medium">{nf.format(c.dimensions[k]!)} mm</span></li>)}
                  </ul>
                )}
              </dd>
            </div>
            {c.description && <div><dt className="text-slate-500">{d.catalog.description}</dt><dd>{c.description}</dd></div>}
          </dl>
        </Card>
        <Card className="p-5">
          <h3 className="text-sm text-slate-500">{d.catalog.price}</h3>
          <p className="mt-2 text-sm text-amber-800">{d.catalog.priceSoon}</p>
        </Card>
      </div>

      <Compatibilities c={c} />

      {COMPONENT_FILE_TYPES.map((type) => {
        const list = c.files.filter((f) => f.fileType === type);
        const accepts = COMPONENT_FILE_MIME[type];
        return (
          <Card key={type} className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">{d.catalog.fileSections[type]}</h3>
                <p className="text-xs text-slate-500">{d.catalog.fileHints[type]}</p>
              </div>
              {manage && accepts.length > 0 && (
                <>
                  <input
                    ref={(el) => {
                      inputs.current[type] = el;
                    }}
                    type="file"
                    accept={[...accepts, ...(type === 'MODEL_3D' ? ['.skp'] : [])].join(',')}
                    className="sr-only"
                    aria-label={`${d.catalog.upload}: ${d.catalog.fileSections[type]}`}
                    onChange={(e) => e.target.files?.[0] && upload(type, e.target.files[0])}
                  />
                  <Button variant="secondary" busy={busy === type} onClick={() => inputs.current[type]?.click()}>{d.catalog.upload}</Button>
                </>
              )}
            </div>
            {list.length === 0 && <p className="text-sm text-slate-500">{d.catalog.noFiles}</p>}
            {type === 'PHOTO' && list.length > 0 && (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {list.map((f) => (
                  <li key={f.id} className="space-y-1.5">
                    <Photo componentId={c.id} f={f} alt={`${c.name}: ${f.originalName}`} />
                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      {f.isPrimary && <Badge tone="brand">{d.catalog.primaryTag}</Badge>}
                      {manage && !f.isPrimary && (
                        <button className="text-brand-700 hover:underline" onClick={() => act('files', d.common.saved, { fileId: f.fileId, fileType: type, isPrimary: true })}>
                          {d.catalog.makePrimary}
                        </button>
                      )}
                      {manage && <button className="text-red-700 hover:underline" onClick={() => act(`files/${f.id}/remove`, d.catalog.fileRemoved)}>{d.catalog.remove}</button>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {type !== 'PHOTO' && list.length > 0 && (
              <ul className="divide-y divide-slate-100 text-sm">
                {list.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 py-2">
                    <span className="font-medium">{f.originalName}</span>
                    {f.versionLabel && <span className="text-slate-500">{f.versionLabel}</span>}
                    {f.isPrimary && <Badge tone="brand">{d.catalog.primaryTag}</Badge>}
                    <span className="ml-auto flex gap-2">
                      <Button variant="secondary" onClick={() => open(f)}>{d.catalog.download}</Button>
                      {manage && <Button variant="ghost" onClick={() => act(`files/${f.id}/remove`, d.catalog.fileRemoved)}>{d.catalog.remove}</Button>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}
    </div>
  );
}
