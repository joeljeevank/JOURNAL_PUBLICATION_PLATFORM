import type { Metadata } from 'next';
import { SITE_INFO } from '@/data/journalContent';
import { AboutView } from '@/components/AboutView';

export const metadata: Metadata = {
  title: `About — ${SITE_INFO.journalName}`,
  description: `Learn about the mission, scope, and editorial standards of ${SITE_INFO.journalName} at ${SITE_INFO.collegeName}.`,
};

export default function AboutPage() {
  return <AboutView />;
}
