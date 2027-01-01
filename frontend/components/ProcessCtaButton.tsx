import { Send } from 'lucide-react';
import { SUBMIT_PAPER_URL } from '@/lib/portalConfig';

export function ProcessCtaButton() {
  return (
    <a href={SUBMIT_PAPER_URL} className="btn btn--gold">
      <Send size={16} strokeWidth={2} />
      Submit Your Paper
    </a>
  );
}
