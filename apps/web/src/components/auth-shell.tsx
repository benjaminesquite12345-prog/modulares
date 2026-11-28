'use client';
import type { ReactNode } from 'react';
import { useI18n } from '@/i18n';
import { LanguageSwitch } from './language-switch';

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 font-semibold tracking-wide ${className}`}>
      <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
        <rect x="2" y="2" width="9" height="9" rx="1.5" className="fill-brand-600" />
        <rect x="13" y="2" width="9" height="9" rx="1.5" className="fill-brand-500/60" />
        <rect x="2" y="13" width="9" height="9" rx="1.5" className="fill-brand-500/60" />
        <rect x="13" y="13" width="9" height="9" rx="1.5" className="fill-brand-600" />
      </svg>
      MODULARES
    </span>
  );
}

export function AuthShell({ title, children, footer }: { title: string; children: ReactNode; footer?: ReactNode }) {
  const { d } = useI18n();
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Logo className="text-lg" />
          <LanguageSwitch />
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-7 shadow-sm">
          <h1 className="mb-1 text-xl font-semibold">{title}</h1>
          <p className="mb-6 text-sm text-slate-500">{d.app.tagline}</p>
          {children}
        </div>
        {footer && <div className="mt-4 text-center text-sm text-slate-600">{footer}</div>}
      </div>
    </main>
  );
}
