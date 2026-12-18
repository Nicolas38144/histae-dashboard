import type { LegalDocument } from '../../api/legal-documents';
import type { CursorPage } from '../../utils/cursor-pages';

// Presentation model, not an HTTP contract. No inference from current editions.
type Entry = { id: string; document: LegalDocument['consent_type']; version: string };
export type LegalEvent = Entry & (
  | { kind: 'reservation' }
  | { kind: 'publication'; previous: string | null; date: string | null; at: string | null; actor: string | null; reference: string | null }
  | { kind: 'correction'; at: string | null; actor: string | null; previousReference: string | null; reference: string | null }
);

export type HistoryReader = (cursor: string | undefined, signal: AbortSignal) => Promise<CursorPage<LegalEvent>>;

// Wire the superadmin reader here once the API exposes an audited history.
export const legalCapabilities: { history?: HistoryReader } = {};
