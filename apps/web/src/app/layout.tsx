import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { I18nProvider } from '@/i18n';
import { LOCALE_COOKIE } from '@/i18n/constants';
import './globals.css';

export const metadata: Metadata = { title: 'MODULARES', description: 'Mobiliario modular de oficina' };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = (await cookies()).get(LOCALE_COOKIE)?.value === 'en' ? 'en' : 'es';
  return (
    <html lang={locale}>
      <body className="min-h-screen font-sans antialiased">
        <I18nProvider initial={locale}>{children}</I18nProvider>
      </body>
    </html>
  );
}
