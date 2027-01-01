import type { Metadata } from 'next';
import { SITE_INFO } from '@/data/journalContent';
import { ProcessView } from '@/components/ProcessView';

export const metadata: Metadata = {
  title: `Publication Process — ${SITE_INFO.journalName}`,
  description: `Explore the five-stage editorial and double-blind peer-review workflow for ${SITE_INFO.journalName}.`,
};

export default function PublicationProcessPage() {
  return <ProcessView />;
}
