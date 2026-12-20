import { readFileSync } from 'node:fs';
import { http, HttpResponse } from 'msw';
import { getLegalDocuments } from '../../src/api/legal-documents';
import { server } from '../mocks/server';

const wire = JSON.parse(readFileSync('tests-contract.json', 'utf8'));

describe('shared API contract', () => {
  it('reads the archived legal catalogue and rejects a missing translation', async () => {
    server.use(http.get('http://localhost/api/admin/legal/documents', () => HttpResponse.json(wire.admin_catalog)));
    const documents = await getLegalDocuments();
    expect(documents).toHaveLength(4);
    expect(documents.every(doc => doc.editions?.[0].translations.length === 4)).toBe(true);
    const invalid = structuredClone(wire.admin_catalog);
    invalid.documents[0].editions[0].translations.pop();
    server.use(http.get('http://localhost/api/admin/legal/documents', () => HttpResponse.json(invalid)));
    await expect(getLegalDocuments()).rejects.toThrow();
  });
});
