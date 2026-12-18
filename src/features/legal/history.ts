import type { Publication, ReferenceChange } from '../../api/legal-documents';
import type { CursorPage } from '../../utils/cursor-pages';

export type LegalEvent = Publication | ReferenceChange;
export type HistoryReader = (cursor: string | undefined, signal: AbortSignal) => Promise<CursorPage<LegalEvent>>;

export const eventKey = (item: LegalEvent) => 'id' in item
  ? item.id : item.consent_type + ':' + item.document_version;
