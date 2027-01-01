import type { Metadata } from 'next';
import { SITE_INFO } from '@/data/journalContent';
import { ContactView } from '@/components/ContactView';

export const metadata: Metadata = {
  title: `Contact — ${SITE_INFO.journalName}`,
  description: `Contact the editorial office of ${SITE_INFO.journalName} at ${SITE_INFO.collegeName}.`,
};

export default function ContactPage() {
  return <ContactView />;
}
