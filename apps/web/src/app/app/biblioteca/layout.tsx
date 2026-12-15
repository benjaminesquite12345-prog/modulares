'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Alert, PageHeader } from '@/components/ui';
import { useSession } from '@/components/session';
import { useI18n } from '@/i18n';

/** Biblioteca: pestañas comunes a componentes, categorías, materiales, familias, solicitudes y propuestas. */
export default function LibraryLayout({ children }: { children: ReactNode }) {
  const { can } = useSession();
  const { d } = useI18n();
  const path = usePathname();
  if (!can('catalog.read')) return <Alert>{d.errors.FORBIDDEN}</Alert>;
  const tabs = [
    { href: '/app/biblioteca', label: d.catalog.tabs.components },
    { href: '/app/biblioteca/categorias', label: d.catalog.tabs.categories },
    { href: '/app/biblioteca/materiales', label: d.catalog.tabs.materials },
    { href: '/app/biblioteca/familias', label: d.catalog.tabs.families },
    ...(can('catalog.manage') || can('catalog.propose')
      ? [
          { href: '/app/biblioteca/solicitudes', label: d.catalog.tabs.requests },
          { href: '/app/biblioteca/propuestas', label: d.catalog.tabs.proposals },
        ]
      : []),
  ];
  return (
    <>
      <PageHeader title={d.catalog.title} subtitle={d.catalog.subtitle} />
      <nav aria-label={d.catalog.title} className="mb-5 flex flex-wrap gap-1 border-b border-slate-200">
        {tabs.map((t) => {
          const on = path === t.href || (t.href !== '/app/biblioteca' && path.startsWith(`${t.href}/`)) || (t.href === '/app/biblioteca' && (path.startsWith('/app/biblioteca/componentes') || path.startsWith('/app/biblioteca/comparar')));
          return (
            <Link
              key={t.href}
              href={t.href}
              aria-current={on ? 'page' : undefined}
              className={`-mb-px border-b-2 px-3 py-2 text-sm ${on ? 'border-brand-600 font-medium text-brand-700' : 'border-transparent text-slate-600 hover:text-ink'}`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>
      {children}
    </>
  );
}
