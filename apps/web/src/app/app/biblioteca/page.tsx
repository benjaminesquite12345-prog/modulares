'use client';
import { Card } from '@/components/ui';
import { useI18n } from '@/i18n';

/** Las fichas de componentes llegan en la Parte 2 de la Fase 2; sin datos simulados. */
export default function ComponentsPage() {
  const { d } = useI18n();
  return <Card className="p-8 text-center text-sm text-slate-600">{d.catalog.componentsSoon}</Card>;
}
