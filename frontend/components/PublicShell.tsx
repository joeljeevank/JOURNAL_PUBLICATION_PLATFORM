'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { PageTextReveal } from '@/components/PageTextReveal';

export function PublicShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isCmsRoute = pathname === '/console' || pathname.startsWith('/console/');

  if (isCmsRoute) {
    return <>{children}</>;
  }

  return (
    <>
      <SiteHeader />
      <PageTextReveal />
      <main>{children}</main>
      <SiteFooter />
    </>
  );
}
