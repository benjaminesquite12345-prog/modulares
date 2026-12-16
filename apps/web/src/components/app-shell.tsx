'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { api } from '@/lib/api';
import { navForRole } from '@modulares/permissions';
import { useI18n } from '@/i18n';
import { Logo } from './auth-shell';
import { LanguageSwitch } from './language-switch';
import { useSession } from './session';
import { Badge } from './ui';

const ADMIN_KEYS = new Set(['users', 'audit', 'settings']);

export function AppShell({ children }: { children: ReactNode }) {
  const { me, logout } = useSession();
  const { d, f } = useI18n();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    const load = () => api<{ unread: number }>('/notifications').then((r) => setUnread(r.unread)).catch(() => undefined);
    load();
    window.addEventListener('modulares-notifications', load);
    return () => window.removeEventListener('modulares-notifications', load);
  }, [path]);
  const items = navForRole(me.membership.role);
  const label = (k: string) => (d.nav as Record<string, string>)[k] ?? k;

  const link = (i: (typeof items)[number]) => {
    const active = i.href === '/app' ? path === '/app' : path.startsWith(i.href);
    return (
      <li key={i.key}>
        <Link
          href={i.href}
          onClick={() => setOpen(false)}
          aria-current={active ? 'page' : undefined}
          className={`flex items-center justify-between rounded-md px-3 py-2 text-sm ${
            active ? 'bg-brand-50 font-medium text-brand-700' : i.available ? 'text-slate-700 hover:bg-slate-100' : 'text-slate-400 hover:bg-slate-50'
          }`}
        >
          <span>{label(i.key)}</span>
          {!i.available && <span className="ml-2 shrink-0 whitespace-nowrap text-[10px] font-medium uppercase tracking-wide text-slate-400">{f(d.nav.availableIn, { phase: i.phase })}</span>}
        </Link>
      </li>
    );
  };

  const nav = (
    <nav aria-label="Principal" className="flex h-full flex-col gap-6 p-4">
      <Logo />
      <ul className="space-y-0.5">{items.filter((i) => !ADMIN_KEYS.has(i.key)).map(link)}</ul>
      {items.some((i) => ADMIN_KEYS.has(i.key)) && (
        <div>
          <p className="mb-1 px-3 text-xs font-semibold uppercase tracking-wide text-slate-500">{d.nav.admin}</p>
          <ul className="space-y-0.5">{items.filter((i) => ADMIN_KEYS.has(i.key)).map(link)}</ul>
        </div>
      )}
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white lg:block">{nav}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true">
          <button className="absolute inset-0 bg-slate-900/30" aria-label={d.common.cancel} onClick={() => setOpen(false)} />
          <aside className="relative z-10 h-full w-72 bg-white shadow-xl">{nav}</aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-3 lg:px-8">
          <button className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Menú">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M4 6h16M4 12h16M4 18h16" /></svg>
          </button>
          <div className="min-w-0 text-sm">
            <span className="font-medium">{me.membership.companyName}</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/app/avisos"
              aria-label={`${d.notifications.title}${unread ? ` (${unread})` : ''}`}
              className="relative rounded-md p-2 text-slate-600 hover:bg-slate-100"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 01-3.4 0" /></svg>
              {unread > 0 && <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[10px] font-semibold leading-4 text-white">{unread}</span>}
            </Link>
            <LanguageSwitch />
            <div className="hidden text-right text-sm sm:block">
              <div className="font-medium leading-tight">{me.user.fullName}</div>
              <div className="text-xs text-slate-500">{(d.roles as Record<string, string>)[me.membership.role]}</div>
            </div>
            <button onClick={logout} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">{d.common.logout}</button>
          </div>
        </header>
        {me.membership.isDemo && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-xs text-amber-900 lg:px-8">
            <Badge tone="amber">{d.common.demo}</Badge> <span className="ml-1">{d.common.demoNotice}</span>
          </div>
        )}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
