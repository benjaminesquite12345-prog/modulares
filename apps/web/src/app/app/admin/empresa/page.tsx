'use client';
import { useEffect, useState, type FormEvent } from 'react';
import { DATE_FORMATS, type CompanySettingsInput } from '@modulares/contracts';
import { Alert, Button, Card, Field, Input, PageHeader, Select } from '@/components/ui';
import { useSession } from '@/components/session';
import { useSubmit } from '@/components/use-form';
import { api } from '@/lib/api';
import { useI18n } from '@/i18n';

type Settings = CompanySettingsInput & { slug: string; isDemo: boolean };
const TIMEZONES = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['America/Guatemala'];

export default function CompanyPage() {
  const { can } = useSession();
  const { d } = useI18n();
  const { busy, error, run } = useSubmit();
  const [s, setS] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  const editable = can('company.settings.update');

  useEffect(() => {
    void run(() => api<Settings>('/company/settings').then(setS));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!s) return;
    setSaved(false);
    const { tradeName, defaultLocale, timezone, dateFormat, defaultCurrency } = s;
    const r = await run(() => api<Settings>('/company/settings', { method: 'PATCH', json: { tradeName, defaultLocale, timezone, dateFormat, defaultCurrency } }));
    if (r) {
      setS(r);
      setSaved(true);
    }
  }

  return (
    <>
      <PageHeader title={d.settings.title} subtitle={d.settings.subtitle} />
      {error && <div className="mb-4"><Alert>{error}</Alert></div>}
      {saved && <div className="mb-4"><Alert kind="success">{d.common.saved}</Alert></div>}
      {!s ? (
        <p className="text-sm text-slate-500">{d.common.loading}</p>
      ) : (
        <Card className="max-w-2xl p-6">
          <form onSubmit={submit} className="space-y-5">
            <fieldset disabled={!editable} className="space-y-5">
              <Field label={d.settings.identifier} hint={d.settings.identifierHelp}>
                {(id, desc) => <Input id={id} aria-describedby={desc} value={s.slug} readOnly className="bg-slate-50 font-mono" />}
              </Field>
              <Field label={d.settings.tradeName}>
                {(id) => <Input id={id} required minLength={2} value={s.tradeName} onChange={(e) => setS({ ...s, tradeName: e.target.value })} />}
              </Field>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={d.settings.defaultLocale}>
                  {(id) => (
                    <Select id={id} value={s.defaultLocale} onChange={(e) => setS({ ...s, defaultLocale: e.target.value as 'es' | 'en' })}>
                      <option value="es">Español</option>
                      <option value="en">English</option>
                    </Select>
                  )}
                </Field>
                <Field label={d.settings.currency}>
                  {(id) => (
                    <Select id={id} value={s.defaultCurrency} onChange={(e) => setS({ ...s, defaultCurrency: e.target.value })}>
                      <option value="GTQ">GTQ — Quetzal</option>
                      <option value="USD">USD — Dólar estadounidense</option>
                    </Select>
                  )}
                </Field>
                <Field label={d.settings.timezone}>
                  {(id) => (
                    <Select id={id} value={s.timezone} onChange={(e) => setS({ ...s, timezone: e.target.value })}>
                      {TIMEZONES.map((t) => <option key={t} value={t}>{t}</option>)}
                    </Select>
                  )}
                </Field>
                <Field label={d.settings.dateFormat}>
                  {(id) => (
                    <Select id={id} value={s.dateFormat} onChange={(e) => setS({ ...s, dateFormat: e.target.value as Settings['dateFormat'] })}>
                      {DATE_FORMATS.map((f) => <option key={f} value={f}>{f}</option>)}
                    </Select>
                  )}
                </Field>
              </div>
            </fieldset>
            {editable && <Button type="submit" busy={busy}>{d.common.save}</Button>}
          </form>
        </Card>
      )}
    </>
  );
}
