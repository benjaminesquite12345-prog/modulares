'use client';
import { use } from 'react';
import { NAV_ITEMS } from '@modulares/permissions';
import { Card } from '@/components/ui';
import { useSession } from '@/components/session';
import { errorMessage, useI18n } from '@/i18n';

/** Secciones de fases futuras: se muestran como no disponibles, sin datos ni botones simulados. */
export default function Section({ params }: { params: Promise<{ section: string }> }) {
  const { section } = use(params);
  const { me } = useSession();
  const { d, f } = useI18n();
  const item = NAV_ITEMS.find((i) => i.href === `/app/${section}`);
  if (!item) return <Card className="p-8 text-sm text-slate-600">{errorMessage(d, 'NOT_FOUND')}</Card>;
  if (!item.roles.includes(me.membership.role)) return <Card className="p-8 text-sm text-slate-600">{errorMessage(d, 'FORBIDDEN')}</Card>;
  return (
    <Card className="mx-auto max-w-xl p-10 text-center">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{(d.nav as Record<string, string>)[item.key]}</p>
      <h1 className="mt-2 text-xl font-semibold">{f(d.comingSoon.title, { phase: item.phase })}</h1>
      <p className="mt-3 text-sm text-slate-600">{d.comingSoon.text}</p>
    </Card>
  );
}
