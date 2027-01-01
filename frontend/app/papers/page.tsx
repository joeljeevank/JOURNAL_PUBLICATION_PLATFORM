import type { Metadata } from 'next';
import { SITE_INFO } from '@/data/journalContent';
import { PapersArchiveView } from '@/components/PapersArchiveView';

export const metadata: Metadata = {
  title: `Papers — ${SITE_INFO.journalName}`,
  description: `Browse peer-reviewed papers published in ${SITE_INFO.journalName} at ${SITE_INFO.collegeName}.`,
};

export default function PapersPage() {
  return <PapersArchiveView />;
}
