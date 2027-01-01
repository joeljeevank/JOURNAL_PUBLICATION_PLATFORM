import type { Metadata } from 'next';
import { SITE_INFO } from '@/data/journalContent';
import { BoardView } from '@/components/BoardView';

export const metadata: Metadata = {
  title: `Editorial Board — ${SITE_INFO.journalName}`,
  description: `Editorial governance and board roles for ${SITE_INFO.journalName} at ${SITE_INFO.collegeName}.`,
};

export default function EditorialBoardPage() {
  return <BoardView />;
}
