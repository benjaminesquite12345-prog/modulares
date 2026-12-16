'use client';
import Link from 'next/link';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MODULE_FILE_MIME, MODULE_FILE_TYPES, type ConfigurationDetail, type ModuleFileType } from '@modulares/contracts';
import { Alert, Badge, Button, Card, Field, Input } from '@/components/ui';
import { Model3DSection } from '@/components/model-viewer';
import { useSession } from '@/components/session';
import { api, ApiError } from '@/lib/api';
import { formatDimensions } from '@/lib/catalog';
import { daysLeft } from '@/lib/configs';
import { errorMessage, useI18n } from '@/i18n';

type Msg = { kind: 'error' | 'success'; text: string } | null;

/** Ficha de una configuración completa: módulos, componentes sueltos, desglose total, archivos, 3D y flujo de borradores/pruebas. */
export default function ConfigurationSheet({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can, me } = useSession();
  const { d, f, locale } = useI18n();
  const t = d.configs;
  const router = useRouter();
  const manage = can('modules.manage');
  const design = can('modules.design');
  const [version, setVersion] = useState<number | undefined>(undefined);
  const [c, setC] = useState<ConfigurationDetail | null>(null);
  const [src, setSrc] = useState<ConfigurationDetail | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<'discard' | 'publish' | null>(null);
  const [approveAs, setApproveAs] = useState<'NEW_VERSION' | 'NEW_CONFIGURATION'>('NEW_VERSION');
  const [newCode, setNewCode] = useState('');
  const [note, setNote] = useState('');
  const inputs = useRef<Partial<Record<ModuleFileType, HTMLInputElement | null>>>({});
  const nf = new Intl.NumberFormat(locale === 'en' ? 'en-US' : 'es-GT', { maximumFractionDigits: 3 });
  const dfmt = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'es-GT', { dateStyle: 'medium' });
  const fail = useCallback((e: unknown) => setMsg({ kind: 'error', text: errorMessage(d, e instanceof ApiError ? e.code : undefined) }), [d]);

  const load = useCallback(() => {
    api<ConfigurationDetail>(`/configurations/${id}${version ? `?version=${version}` : ''}`).then(setC).catch(fail);
  }, [id, version, fail]);
  useEffect(load, [load]);

  const source = c?.source;
  useEffect(() => {
    setSrc(null);
    if (source) api<ConfigurationDetail>(`/configurations/${source.configurationId}?version=${source.versionNumber}`).then(setSrc).catch(() => setSrc(null));
  }, [source?.configurationId, source?.versionNumber]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(path: string, done: string, json: object = {}, after?: (r: ConfigurationDetail | undefined) => void) {
    setBusy(path);
    setMsg(null);
    try {
      const r = await api<ConfigurationDetail | undefined>(`/configurations/${id}/${path}`, { method: 'POST', json });
      setConfirm(null);
      if (after) after(r);
      else if (r) setC(r);
      else load();
      setMsg({ kind: 'success', text: done });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  }

  async function duplicate(kind: 'PRIVATE' | 'TEST') {
    setBusy(`dup-${kind}`);
    setMsg(null);
    try {
      const r = await api<ConfigurationDetail>(`/configurations/${id}/duplicate`, { method: 'POST', json: { kind } });
      router.push(`/app/modulos/configuraciones/${r.id}/borrador`);
    } catch (e) {
      fail(e);
      setBusy(null);
    }
  }

  async function upload(type: ModuleFileType, file: File) {
    setBusy(type);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const up = await api<{ id: string }>('/files', { method: 'POST', body: fd });
      setC(await api<ConfigurationDetail>(`/configurations/${id}/files`, { method: 'POST', json: { fileId: up.id, fileType: type } }));
      setMsg({ kind: 'success', text: d.catalog.fileAdded });
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
      const el = inputs.current[type];
      if (el) el.value = '';
    }
  }

  const urlFor = (linkId: string) => api<{ url: string }>(`/configurations/${id}/files/${linkId}/url`).then((r) => r.url);
  async function open(linkId: string) {
    try {
      window.open(await urlFor(linkId), '_blank', 'noopener');
    } catch (e) {
      fail(e);
    }
  }

  if (!c) return msg ? <Alert>{msg.text}</Alert> : <Card className="p-6 text-sm text-slate-500">{d.common.loading}</Card>;
  const official = c.publicationStatus === 'PUBLISHED' || c.publicationStatus === 'ARCHIVED';
  const mine = c.createdBy.id === me.user.id;
  const editable = manage && c.publicationStatus === 'PUBLISHED' && c.isCurrentVersion;
  const isTest = c.publicationStatus === 'TEST';
  const ownerEditable = mine && (c.publicationStatus === 'PRIVATE' || (isTest && !c.expired));
  const btn = 'inline-flex items-center rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium hover:bg-slate-50';
  const changes = src ? diff(src, c, { name: d.catalog.name, seats: d.modules.seats, arrangement: t.arrangement, dims: d.catalog.dims, arrangements: t.arrangements }) : [];
  const newConfig = approveAs === 'NEW_CONFIGURATION' || !c.source;

  return (
    <div className="space-y-5">
      <Link href="/app/modulos/configuraciones" className="text-sm text-brand-700 hover:underline">← {t.back}</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold">
            {c.name}{' '}
            {c.publicationStatus !== 'PUBLISHED' && <Badge tone={official ? 'slate' : c.expired ? 'red' : 'amber'}>{c.expired ? t.expired : t.statuses[c.publicationStatus]}</Badge>}{' '}
            <Badge tone="brand">{t.arrangements[c.arrangementType]}</Badge>
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {official ? (
              <>
                <span className="font-mono">{c.configurationCode}</span> · {d.modules.version} {c.versionNumber}
              </>
            ) : (
              <>
                {isTest ? t.test : t.draft}
                {c.source && (
                  <>
                    {' · '}
                    <Link href={`/app/modulos/configuraciones/${c.source.configurationId}`} className="text-brand-700 hover:underline">
                      {f(t.draftOf, { code: c.source.configurationCode ?? '—', n: c.source.versionNumber })}
                    </Link>
                  </>
                )}
                {' · '}
                {t.author}: {c.createdBy.fullName}
              </>
            )}
            {c.version.versionLabel ? ` (${c.version.versionLabel})` : ''}
            {c.family ? ` · ${c.family.name}` : ''}
          </p>
          {c.publishedFromTest && <p className="mt-1"><Badge tone="amber">{f(t.fromTestBadge, { name: c.createdBy.fullName })}</Badge></p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {design && c.publicationStatus === 'PUBLISHED' && c.isCurrentVersion && (
            <>
              <Button variant="secondary" busy={busy === 'dup-PRIVATE'} onClick={() => duplicate('PRIVATE')}>{t.duplicateDraft}</Button>
              <Button variant="secondary" busy={busy === 'dup-TEST'} onClick={() => duplicate('TEST')}>{t.duplicateTest}</Button>
            </>
          )}
          {ownerEditable && <Link href={`/app/modulos/configuraciones/${c.id}/borrador`} className={btn}>{t.edit}</Link>}
          {mine && c.publicationStatus === 'PRIVATE' && <Button busy={busy === 'submit'} onClick={() => act('submit', t.submitted)}>{t.submit}</Button>}
          {mine && isTest && !c.expired && (
            <Button busy={busy === 'publish-test'} onClick={() => (confirm === 'publish' ? act('publish-test', t.publishedTest) : setConfirm('publish'))}>{t.publishTest}</Button>
          )}
          {mine && (c.publicationStatus === 'PRIVATE' || isTest) && (
            <Button variant="danger" busy={busy === 'discard'} onClick={() => (confirm === 'discard' ? act('discard', t.discarded, {}, () => router.push('/app/modulos/configuraciones')) : setConfirm('discard'))}>
              {t.discard}
            </Button>
          )}
          {manage && official && editable && <Link href={`/app/modulos/configuraciones/${c.id}/editar`} className={btn}>{t.editInfo}</Link>}
          {manage && official && editable && <Link href={`/app/modulos/configuraciones/${c.id}/nueva-version`} className={btn}>{t.newVersion}</Link>}
          {manage && official && c.isCurrentVersion && (
            <Button variant={c.publicationStatus === 'PUBLISHED' ? 'danger' : 'secondary'} onClick={() => act(c.publicationStatus === 'PUBLISHED' ? 'archive' : 'restore', d.common.saved)}>
              {c.publicationStatus === 'PUBLISHED' ? d.catalog.archive : d.catalog.restore}
            </Button>
          )}
        </div>
      </div>

      {!c.isCurrentVersion && (
        <Alert kind="info">
          {f(d.modules.viewing, { n: c.versionNumber })}{' '}
          <button className="font-medium underline" onClick={() => setVersion(undefined)}>{d.modules.seeCurrent}</button>
        </Alert>
      )}
      {!manage && official && <Alert kind="info">{t.readOnly}</Alert>}
      {c.publicationStatus === 'PRIVATE' && c.reviewNote && (
        <Alert>
          {t.rejectedBanner} <strong>{c.reviewNote}</strong>
        </Alert>
      )}
      {c.publicationStatus === 'PRIVATE' && <Alert kind="info">{t.privateBanner}</Alert>}
      {isTest && c.expiresAt && (c.expired ? <Alert>{f(t.expiredBanner, { date: dfmt.format(new Date(c.expiresAt)) })}</Alert> : <Alert kind="info">{f(t.testBanner, { date: dfmt.format(new Date(c.expiresAt)), n: daysLeft(c.expiresAt) })}</Alert>)}
      {c.publicationStatus === 'PENDING' && <Alert kind="info">{mine ? t.pendingBannerOwner : f(t.pendingBannerAdmin, { name: c.createdBy.fullName })}</Alert>}
      {c.publicationStatus === 'MERGED' && <Alert kind="info">{t.mergedBanner}</Alert>}
      {confirm === 'discard' && <Alert>{t.confirmDiscard}</Alert>}
      {confirm === 'publish' && <Alert kind="info">{t.confirmPublish}</Alert>}
      {msg && <Alert kind={msg.kind}>{msg.text}</Alert>}

      {src && c.source && !official && (
        <Card className="p-5">
          <h3 className="font-semibold">{f(t.changesTitle, { code: c.source.configurationCode ?? '—', n: c.source.versionNumber })}</h3>
          {changes.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">{t.noChanges}</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm">
              {changes.map((x, i) => (
                <li key={i} className="flex gap-2">
                  <Badge tone={x.kind === 'added' ? 'green' : x.kind === 'removed' ? 'red' : 'amber'}>{x.kind === 'added' ? d.modules.changeAdded : x.kind === 'removed' ? d.modules.changeRemoved : '≠'}</Badge>
                  <span>
                    {x.label}
                    {x.from !== undefined && `: ${x.from} → ${x.to}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {manage && c.publicationStatus === 'PENDING' && (
        <Card className="space-y-4 p-5">
          <h3 className="font-semibold">{t.reviewTitle}</h3>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-700">{t.approveAs}</legend>
            {c.source && (
              <label className="flex items-start gap-2 text-sm">
                <input type="radio" name="approveAs" className="mt-1" checked={approveAs === 'NEW_VERSION'} onChange={() => setApproveAs('NEW_VERSION')} />
                <span>
                  <span className="font-medium">{f(t.approveVersion, { code: c.source.configurationCode ?? '—' })}</span>
                  <span className="block text-slate-600">{f(t.approveVersionHelp, { code: c.source.configurationCode ?? '—' })}</span>
                </span>
              </label>
            )}
            <label className="flex items-start gap-2 text-sm">
              <input type="radio" name="approveAs" className="mt-1" checked={newConfig} onChange={() => setApproveAs('NEW_CONFIGURATION')} />
              <span>
                <span className="font-medium">{t.approveNew}</span>
                <span className="block text-slate-600">{t.approveNewHelp}</span>
              </span>
            </label>
          </fieldset>
          {newConfig && (
            <div className="max-w-xs">
              <Field label={t.code} hint={t.autoCodeHint}>
                {(fid, desc) => <Input id={fid} aria-describedby={desc} maxLength={40} value={newCode} onChange={(e) => setNewCode(e.target.value)} />}
              </Field>
            </div>
          )}
          <Button
            busy={busy === 'approve'}
            onClick={() =>
              act('approve', newConfig ? t.approvedNew : t.approvedVersion, newConfig ? { as: 'NEW_CONFIGURATION', configurationCode: newCode } : { as: 'NEW_VERSION' }, (r) => {
                if (r && r.id !== id) router.push(`/app/modulos/configuraciones/${r.id}`);
                else if (r) setC(r);
              })
            }
          >
            {t.approve}
          </Button>
          <div className="flex flex-wrap items-end gap-2 border-t border-slate-100 pt-4">
            <div className="min-w-72 flex-1">
              <Field label={t.rejectNote}>{(fid) => <Input id={fid} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
            </div>
            <Button variant="danger" disabled={!note.trim()} busy={busy === 'reject'} onClick={() => act('reject', t.rejected, { note }, () => router.push('/app/modulos/configuraciones'))}>{t.reject}</Button>
          </div>
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <Card className="overflow-hidden">
          {c.thumbnailUrl ? <img src={c.thumbnailUrl} alt={c.name} className="h-64 w-full bg-slate-50 object-contain" /> : <div className="flex h-64 items-center justify-center bg-slate-50 text-sm text-slate-400">{d.catalog.noPhoto}</div>}
        </Card>
        <Card className="p-5">
          <dl className="space-y-3 text-sm">
            <div><dt className="text-slate-500">{t.arrangement}</dt><dd className="font-medium">{t.arrangements[c.arrangementType]}</dd></div>
            <div><dt className="text-slate-500">{t.dimensions}</dt><dd className="font-medium">{formatDimensions(c.dimensions, d.catalog.dims, locale) || '—'}</dd></div>
            <div><dt className="text-slate-500">{d.modules.seats}</dt><dd className="font-medium">{c.seatCount ?? '—'}</dd></div>
            <div><dt className="text-slate-500">{d.modules.materials}</dt><dd className="font-medium">{c.materials.map((x) => x.name).join(', ') || '—'}</dd></div>
            <div><dt className="text-slate-500">{d.modules.totalPrice}</dt><dd className="text-amber-800">{d.modules.noPrice}</dd></div>
            {c.description && <div><dt className="text-slate-500">{d.catalog.description}</dt><dd>{c.description}</dd></div>}
          </dl>
          <p className="mt-4 text-xs text-slate-500">{d.modules.rulesPending}</p>
        </Card>
      </div>

      <Card className="overflow-x-auto">
        <h3 className="px-5 pt-4 font-semibold">{t.modules}</h3>
        <table className="mt-2 w-full min-w-[640px] text-left text-sm">
          <thead className="border-y border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-2.5 font-medium">{d.modules.code}</th>
              <th className="px-5 py-2.5 font-medium">{d.catalog.name}</th>
              <th className="px-5 py-2.5 font-medium">{t.moduleVersion}</th>
              <th className="px-5 py-2.5 font-medium">{d.catalog.dimensions}</th>
              <th className="px-5 py-2.5 font-medium">{d.modules.seats}</th>
              <th className="px-5 py-2.5 text-right font-medium">{t.moduleQty}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {c.modules.map((m) => (
              <tr key={m.moduleVersionId}>
                <td className="px-5 py-2.5 font-mono text-xs">
                  <Link href={`/app/modulos/${m.module.id}`} className="text-brand-700 hover:underline">{m.module.moduleCode ?? '—'}</Link>
                </td>
                <td className="px-5 py-2.5">{m.module.name}</td>
                <td className="px-5 py-2.5">
                  {d.modules.version} {m.versionNumber} {m.newerVersion && <Badge tone="amber">{f(t.newerVersion, { n: m.newerVersion })}</Badge>}
                </td>
                <td className="px-5 py-2.5 text-slate-600">{formatDimensions(m.dimensions, d.catalog.dims, locale) || '—'}</td>
                <td className="px-5 py-2.5">{m.seatCount ?? '—'}</td>
                <td className="px-5 py-2.5 text-right font-medium">{m.quantity}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {c.components.length > 0 && (
          <>
            <h3 className="px-5 pt-4 font-semibold">{t.directComponents}</h3>
            <ul className="divide-y divide-slate-100 px-5 py-2 text-sm">
              {c.components.map((x) => (
                <li key={x.component.id} className="flex justify-between py-2">
                  <span><span className="font-mono text-xs">{x.component.modularCode}</span> · {x.component.name}</span>
                  <span className="font-medium">{nf.format(x.quantity)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>

      <Card className="overflow-x-auto">
        <h3 className="px-5 pt-4 font-semibold">{t.bom}</h3>
        <p className="px-5 text-xs text-slate-500">{t.bomHint}</p>
        <table className="mt-2 w-full min-w-[640px] text-left text-sm">
          <thead className="border-y border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-2.5 font-medium">{d.catalog.modularCode}</th>
              <th className="px-5 py-2.5 font-medium">{d.catalog.name}</th>
              <th className="px-5 py-2.5 font-medium">{d.catalog.material}</th>
              <th className="px-5 py-2.5 text-right font-medium">{t.fromModules}</th>
              <th className="px-5 py-2.5 text-right font-medium">{t.direct}</th>
              <th className="px-5 py-2.5 text-right font-medium">{t.total}</th>
              <th className="px-5 py-2.5 font-medium">{d.modules.price}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {c.bom.map((b) => (
              <tr key={b.component.id}>
                <td className="px-5 py-2.5 font-mono text-xs">
                  <Link href={`/app/biblioteca/componentes/${b.component.id}`} className="text-brand-700 hover:underline">{b.component.modularCode}</Link>
                </td>
                <td className="px-5 py-2.5">
                  {b.component.name} {b.isAccessory && <Badge tone="slate">{d.modules.accessory}</Badge>}
                </td>
                <td className="px-5 py-2.5">{b.component.material?.name ?? '—'}</td>
                <td className="px-5 py-2.5 text-right">{nf.format(b.fromModules)}</td>
                <td className="px-5 py-2.5 text-right">{nf.format(b.direct)}</td>
                <td className="px-5 py-2.5 text-right font-semibold">{nf.format(b.quantity)}</td>
                <td className="px-5 py-2.5 text-amber-800">{d.modules.noPrice}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card className="p-5">
        <Model3DSection files={c.files} title={c.name} urlFor={urlFor} />
      </Card>

      {MODULE_FILE_TYPES.map((type) => {
        const list = c.files.filter((x) => x.fileType === type);
        return (
          <Card key={type} className="space-y-3 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold">{d.modules.files[type]}</h3>
                <p className="text-xs text-slate-500">{d.modules.fileHints[type]}</p>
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
                    aria-label={`${d.catalog.upload}: ${d.modules.files[type]}`}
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

      {official && (
        <Card className="p-5">
          <h3 className="font-semibold">{d.modules.versions}</h3>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {c.versions.map((v, i) => (
              <li key={v.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <button className="font-medium text-brand-700 hover:underline" onClick={() => setVersion(i === 0 ? undefined : v.versionNumber)}>
                  {d.modules.version} {v.versionNumber}
                  {v.versionLabel ? ` (${v.versionLabel})` : ''}
                </button>
                {i === 0 && <Badge tone="green">{d.modules.current}</Badge>}
                {v.versionNumber === c.versionNumber && <Badge tone="brand">✓</Badge>}
                <span className="text-slate-600">{v.changeNote ?? ''}</span>
                <span className="ml-auto text-xs text-slate-500">
                  {d.modules.approvedBy} {v.approvedBy ?? '—'}
                  {v.approvedAt ? ` · ${dfmt.format(new Date(v.approvedAt))}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

type Change = { kind: 'added' | 'removed' | 'field'; label: string; from?: string; to?: string };

/** Lo que cambió el borrador respecto a la versión oficial de origen (solo muestra). */
function diff(
  a: ConfigurationDetail,
  b: ConfigurationDetail,
  l: { name: string; seats: string; arrangement: string; dims: Record<'lengthMm' | 'widthMm' | 'heightMm', string>; arrangements: Record<string, string> },
): Change[] {
  const out: Change[] = [];
  const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));
  if (a.name !== b.name) out.push({ kind: 'field', label: l.name, from: a.name, to: b.name });
  if (a.arrangementType !== b.arrangementType) out.push({ kind: 'field', label: l.arrangement, from: l.arrangements[a.arrangementType], to: l.arrangements[b.arrangementType] });
  for (const k of ['lengthMm', 'widthMm', 'heightMm'] as const) {
    if ((a.dimensions[k] ?? null) !== (b.dimensions[k] ?? null)) out.push({ kind: 'field', label: `${l.dims[k]} (mm)`, from: show(a.dimensions[k]), to: show(b.dimensions[k]) });
  }
  if (a.seatCount !== b.seatCount) out.push({ kind: 'field', label: l.seats, from: show(a.seatCount), to: show(b.seatCount) });
  const name = (m: ConfigurationDetail['modules'][number]) => `${m.module.moduleCode ?? '—'} · ${m.module.name}`;
  for (const m of b.modules) {
    const o = a.modules.find((x) => x.moduleVersionId === m.moduleVersionId);
    if (!o) out.push({ kind: 'added', label: `${name(m)} × ${m.quantity}` });
    else if (o.quantity !== m.quantity) out.push({ kind: 'field', label: name(m), from: String(o.quantity), to: String(m.quantity) });
  }
  for (const o of a.modules) if (!b.modules.some((x) => x.moduleVersionId === o.moduleVersionId)) out.push({ kind: 'removed', label: `${name(o)} × ${o.quantity}` });
  for (const x of b.components) {
    const o = a.components.find((y) => y.component.id === x.component.id);
    if (!o) out.push({ kind: 'added', label: `${x.component.modularCode} · ${x.component.name} × ${x.quantity}` });
    else if (o.quantity !== x.quantity) out.push({ kind: 'field', label: `${x.component.modularCode} · ${x.component.name}`, from: String(o.quantity), to: String(x.quantity) });
  }
  for (const o of a.components) if (!b.components.some((y) => y.component.id === o.component.id)) out.push({ kind: 'removed', label: `${o.component.modularCode} · ${o.component.name} × ${o.quantity}` });
  return out;
}
