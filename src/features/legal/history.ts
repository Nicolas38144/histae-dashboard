import type { LegalEvent } from '../../api/legal-documents';

export const eventKey = (item: LegalEvent) => 'id' in item ? item.id : item.document_version;
