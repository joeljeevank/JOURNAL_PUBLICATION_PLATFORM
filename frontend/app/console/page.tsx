import type { Metadata } from 'next';
import { CmsDashboard } from '@/components/CmsDashboard';

export const metadata: Metadata = {
  title: 'Admin Console — The Campus Scholar',
  description: 'Content Management System for The Campus Scholar website.',
};

export default function CmsPage() {
  return <CmsDashboard />;
}
