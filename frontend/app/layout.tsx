import type { Metadata } from 'next';
import { Figtree, Fraunces } from 'next/font/google';
import { ToastProvider } from '@/components/ToastContext';
import { ContentProvider } from '@/components/ContentContext';
import { PublicShell } from '@/components/PublicShell';
import './globals.css';

const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-heading',
  display: 'swap',
});

const figtree = Figtree({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'The Campus Scholar',
  description:
    'Official peer-reviewed multidisciplinary research journal of Madras Christian College.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${fraunces.variable} ${figtree.variable}`}>
      <body>
        <ContentProvider>
          <ToastProvider>
            <PublicShell>{children}</PublicShell>
          </ToastProvider>
        </ContentProvider>
      </body>
    </html>
  );
}
