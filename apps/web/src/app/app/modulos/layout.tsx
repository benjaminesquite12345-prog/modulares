'use client';
import type { ReactNode } from 'react';
import { Alert, PageHeader } from '@/components/ui';
import { useSession } from '@/components/session';
import { useI18n } from '@/i18n';

export default function ModulesLayout({ children }: { children: ReactNode }) {
  const { can } = useSession();
  const { d } = useI18n();
  if (!can('modules.read')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  return (
    <>
      <PageHeader title={d.modules.title} subtitle={d.modules.subtitle} />
      {children}
    </>
  );
}
