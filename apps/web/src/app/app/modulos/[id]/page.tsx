'use client';
import Link from 'next/link';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MODULE_FILE_MIME, MODULE_FILE_TYPES, type ModuleDetail, type ModuleFileType } from '@modulares/contracts';
import { Alert, Badge, Button, Card, Field, Input } from '@/components/ui';
import { Model3DSection } from '@/components/model-viewer';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { formatDimensions } from '@/lib/catalog';
import { errorMessage, useI18n } from '@/i18n';

type Msg = { kind: 'error' | 'success'; text: string } | null;

/** Ficha y detalle de un módulo: imagen, medidas, puestos, precio, componentes, materiales, archivos y versiones. */
export default function ModuleSheet({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can, me } = useSession();
  const { d, f, locale } = useI18n();
  const t = d.modules;
  const router = useRouter();
  const manage = can('modules.manage');
  const design = can('modules.design');
  const [src, setSrc] = useState<ModuleDetail | null>(null);
  const [approveAs, setApproveAs] = useState<'NEW_VERSION' | 'NEW_MODULE'>('NEW_VERSION');
  const [newCode, setNewCode] = useState('');
  const [note, setNote] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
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

  // Para comparar un borrador con la versión de la que se duplicó.
  const source = m?.source;
  useEffect(() => {
    setSrc(null);
    if (source) api<ModuleDetail>(`/modules/${source.moduleId}?version=${source.versionNumber}`).then(setSrc).catch(() => setSrc(null));
  }, [source?.moduleId, source?.versionNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Acciones del flujo de borradores; `done` es el mensaje de éxito. */
  async function act(path: string, done: string, json: object = {}, after?: (r: ModuleDetail | undefined) => void) {
    setBusy(path);
    setMsg(null);
    try {
      const r = await api<ModuleDetail | undefined>(`/modules/${id}/${path}`, { method: 'POST', json });
      if (after) after(r);
      else load();
      setMsg({ kind: 'success', text: done });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  async function duplicate() {
    setBusy('duplicate');
    setMsg(null);
    try {
      const r = await api<ModuleDetail>(`/modules/${id}/duplicate`, { method: 'POST', json: {} });
      router.push(`/app/modulos/${r.id}/borrador`);
    } catch (e) {
      fail(e);
      setBusy(null);
    }
  }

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
  const official = m.publicationStatus === 'PUBLISHED' || m.publicationStatus === 'ARCHIVED';
  const mine = m.createdBy.id === me.user.id;
  const changes = src ? diff(src, m, { name: d.catalog.name, seats: t.seats, dims: d.catalog.dims }) : [];
  const btn = 'inline-flex items-center rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-slate-50';

  return (
    <div className="space-y-5">
      <Link href="/app/modulos" className="text-sm text-brand-700 hover:underline">← {t.back}</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">
            {m.name} {m.publicationStatus !== 'PUBLISHED' && <Badge tone={official ? 'slate' : 'amber'}>{t.statuses[m.publicationStatus]}</Badge>}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {official ? (
              <>
                <span className="font-mono">{m.moduleCode}</span> · {t.version} {m.versionNumber}
              </>
            ) : (
              <>
                {t.draft}
                {m.source && (
                  <>
                    {' · '}
                    <Link href={`/app/modulos/${m.source.moduleId}`} className="text-brand-700 hover:underline">{f(t.draftOf, { code: m.source.moduleCode ?? '—', n: m.source.versionNumber })}</Link>
                  </>
                )}
                {' · '}{t.author}: {m.createdBy.fullName}
              </>
            )}
            {m.version.versionLabel ? ` (${m.version.versionLabel})` : ''}
            {m.family ? ` · ${m.family.name}` : ''}
          </p>
        </div>
        {design && official && m.publicationStatus === 'PUBLISHED' && m.isCurrentVersion && (
          <Button variant="secondary" busy={busy === 'duplicate'} onClick={duplicate} title={t.duplicateHelp}>{t.duplicate}</Button>
        )}
        {!official && mine && m.publicationStatus === 'PRIVATE' && (
          <div className="flex flex-wrap gap-2">
            <Link href={`/app/modulos/${m.id}/borrador`} className={btn}>{t.editDraft}</Link>
            <Button busy={busy === 'submit'} onClick={() => act('submit', t.submitted)}>{t.submit}</Button>
            <Button
              variant="danger"
              busy={busy === 'discard'}
              onClick={() => (confirmDiscard ? act('discard', t.discarded, {}, () => router.push('/app/modulos')) : setConfirmDiscard(true))}
            >
              {t.discard}
            </Button>
          </div>
        )}
        {manage && official && (
          <div className="flex flex-wrap gap-2">
            {editable && <Link href={`/app/modulos/${m.id}/editar`} className={btn}>{t.editInfo}</Link>}
            {editable && <Link href={`/app/modulos/${m.id}/nueva-version`} className={btn}>{t.newVersion}</Link>}
            {m.isCurrentVersion && official && (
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
      {!manage && official && <Alert kind="info">{t.readOnly}</Alert>}
      {m.publicationStatus === 'PRIVATE' && m.reviewNote && (
        <Alert>
          {t.rejectedBanner} <strong>{m.reviewNote}</strong>
        </Alert>
      )}
      {m.publicationStatus === 'PRIVATE' && <Alert kind="info">{t.privateBanner}</Alert>}
      {m.publicationStatus === 'PENDING' && <Alert kind="info">{mine ? t.pendingBannerOwner : f(t.pendingBannerAdmin, { name: m.createdBy.fullName })}</Alert>}
      {m.publicationStatus === 'MERGED' && <Alert kind="info">{t.mergedBanner}</Alert>}
      {confirmDiscard && m.publicationStatus === 'PRIVATE' && <Alert>{t.confirmDiscard}</Alert>}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      {src && m.source && !official && (
        <Card className="p-5">
          <h3 className="font-semibold">{f(t.changesTitle, { code: m.source.moduleCode ?? '—', n: m.source.versionNumber })}</h3>
          {changes.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">{t.noChanges}</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {changes.map((c, i) => (
                <li key={i} className="flex gap-2">
                  <Badge tone={c.kind === 'added' ? 'green' : c.kind === 'removed' ? 'red' : 'amber'}>
                    {c.kind === 'added' ? t.changeAdded : c.kind === 'removed' ? t.changeRemoved : '≠'}
                  </Badge>
                  <span>
                    {c.label}
                    {c.from !== undefined && `: ${c.kind === 'qty' ? f(t.changeQty, { from: c.from, to: c.to ?? '' }) : `${c.from} → ${c.to}`}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {manage && m.publicationStatus === 'PENDING' && (
        <Card className="space-y-4 p-5">
          <h3 className="font-semibold">{t.reviewTitle}</h3>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700">{t.approveAs}</legend>
            {m.source && (
              <label className="flex items-start gap-2 text-sm">
                <input type="radio" name="approveAs" className="mt-1" checked={approveAs === 'NEW_VERSION'} onChange={() => setApproveAs('NEW_VERSION')} />
                <span>
                  <span className="font-medium">{f(t.approveNewVersion, { code: m.source.moduleCode ?? '—' })}</span>
                  <span className="block text-slate-600">{f(t.approveNewVersionHelp, { code: m.source.moduleCode ?? '—' })}</span>
                </span>
              </label>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="approveAs" className="mt-1" checked={approveAs === 'NEW_MODULE' || !m.source} onChange={() => setApproveAs('NEW_MODULE')} />
              <span>
                <span className="font-medium">{t.approveNewModule}</span>
                <span className="block text-slate-600">{t.approveNewModuleHelp}</span>
              </span>
            </label>
          </fieldset>
          {(approveAs === 'NEW_MODULE' || !m.source) && (
            <div className="max-w-xs">
              <Field label={t.code} hint={t.autoCodeHint}>
                {(fid, desc) => <Input id={fid} aria-describedby={desc} maxLength={40} value={newCode} onChange={(e) => setNewCode(e.target.value)} />}
              </Field>
            </div>
          )}
          <Button
            busy={busy === 'approve'}
            onClick={() =>
              act('approve', approveAs === 'NEW_MODULE' || !m.source ? t.approvedNew : t.approvedVersion, approveAs === 'NEW_MODULE' || !m.source ? { as: 'NEW_MODULE', moduleCode: newCode } : { as: 'NEW_VERSION' }, (r) => {
                if (r && r.id !== id) router.push(`/app/modulos/${r.id}`);
                else if (r) setM(r);
              })
            }
          >
            {t.approve}
          </Button>
          <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
            <div className="min-w-72 flex-1">
              <Field label={t.rejectNote}>
                {(fid) => <Input id={fid} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}
              </Field>
            </div>
            <Button variant="danger" disabled={!note.trim()} busy={busy === 'reject'} onClick={() => act('reject', t.rejected, { note }, () => router.push('/app/modulos'))}>{t.reject}</Button>
          </div>
        </Card>
      )}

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

      <Card className="p-5">
        <Model3DSection files={m.files} title={m.name} urlFor={(linkId) => api<{ url: string }>(`/modules/${id}/files/${linkId}/url`).then((r) => r.url)} />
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
                    accept={[...MODULE_FILE_MIME[type], ...(type === 'MODEL_3D' ? ['.skp', '.glb'] : [])].join(',')}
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

      {official && <Card className="p-5">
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
      </Card>}
    </div>
  );
}

type Change = { kind: 'added' | 'removed' | 'qty' | 'field'; label: string; from?: string; to?: string };

/** Lista lo que cambió el borrador respecto a la versión oficial de origen (solo muestra; no calcula nada). */
function diff(a: ModuleDetail, b: ModuleDetail, labels: { name: string; seats: string; dims: Record<'lengthMm' | 'widthMm' | 'heightMm', string> }): Change[] {
  const out: Change[] = [];
  const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));
  if (a.name !== b.name) out.push({ kind: 'field', label: labels.name, from: a.name, to: b.name });
  for (const k of ['lengthMm', 'widthMm', 'heightMm'] as const) {
    if ((a.dimensions[k] ?? null) !== (b.dimensions[k] ?? null)) out.push({ kind: 'field', label: `${labels.dims[k]} (mm)`, from: show(a.dimensions[k]), to: show(b.dimensions[k]) });
  }
  if (a.seatCount !== b.seatCount) out.push({ kind: 'field', label: labels.seats, from: show(a.seatCount), to: show(b.seatCount) });
  const name = (l: ModuleDetail['components'][number]) => `${l.component.modularCode} · ${l.component.name}`;
  for (const l of b.components) {
    const o = a.components.find((x) => x.component.id === l.component.id);
    if (!o) out.push({ kind: 'added', label: `${name(l)} × ${l.quantity}` });
    else if (o.quantity !== l.quantity) out.push({ kind: 'qty', label: name(l), from: String(o.quantity), to: String(l.quantity) });
  }
  for (const o of a.components) if (!b.components.some((x) => x.component.id === o.component.id)) out.push({ kind: 'removed', label: `${name(o)} × ${o.quantity}` });
  return out;
}
