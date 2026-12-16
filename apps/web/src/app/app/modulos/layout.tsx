'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Alert, PageHeader } from '@/components/ui';
import { useSession } from '@/components/session';
import { useI18n } from '@/i18n';

/** Sección «Módulos y configuraciones»: pestañas Módulos / Configuraciones. */
export default function ModulesLayout({ children }: { children: ReactNode }) {
  const { can } = useSession();
  const { d } = useI18n();
  const path = usePathname();
  if (!can('modules.read')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  const inConfigs = path.startsWith('/app/modulos/configuraciones');
  const tabs = [
    { href: '/app/modulos', label: d.configs.sectionModules, on: !inConfigs },
    { href: '/app/modulos/configuraciones', label: d.configs.sectionConfigs, on: inConfigs },
  ];
  return (
    <>
      <PageHeader title={d.nav.modules} subtitle={inConfigs ? undefined : d.modules.subtitle} />
      <nav aria-label={d.configs.sections} className="mb-5 flex flex-wrap gap-1 border-b border-slate-200">
        {tabs.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={t.on ? 'page' : undefined}
            className={`-mb-px border-b-2 px-3 py-2 text-sm ${t.on ? 'border-brand-600 font-medium text-brand-700' : 'border-transparent text-slate-600 hover:text-ink'}`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {children}
    </>
  );
}
