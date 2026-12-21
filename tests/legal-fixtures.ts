const slugs: Record<string, string> = {
  terms_of_service_acceptance: 'terms-of-use', privacy_notice_acknowledgement: 'privacy-policy',
  sensitive_data_consent: 'sensitive-data-consent', location_consent: 'location-consent',
};
export const documents = [
  'terms_of_service_acceptance', 'privacy_notice_acknowledgement', 'sensitive_data_consent', 'location_consent',
].map(consent_type => ({
  editions: ['ed-1111111111111111111111111111111111111111','ed-2222222222222222222222222222222222222222','ed-dddddddddddddddddddddddddddddddddddddddd'].map(version => ({ version, consent_type,
    translations: ['fr','en','es','it'].map(language => ({ language,
      url: 'https://www.histae.com/' + language + '/legal/' + slugs[consent_type] + '/' + version + '/', sha256: 'a'.repeat(64) })) })),
  consent_type, require_explicit: true, required_document_version: 'ed-1111111111111111111111111111111111111111', review_reference: null, document_date: null,
  document_language: 'fr', document_url: 'https://example.org/' + consent_type,
}));

type DocumentFixture = Omit<typeof documents[number], 'required_document_version' | 'review_reference' | 'document_date'> & {
  required_document_version: string | null; review_reference: string | null; document_date: string | null;
};

export function catalog({ documents: docs }: { documents: DocumentFixture[] }) {
  const policies = ['acceptable-use-policy', 'law-enforcement-policy'].map(slug => ({
    slug, consent_type: null, active_version: 'ed-' + '3'.repeat(40), content_version: 'ed-' + '3'.repeat(40),
    verified: true, draft_status: 'none', published_at: null, document_date: null, publishable_versions: [],
  }));
  const overview = docs.map(doc => ({
    slug: slugs[doc.consent_type], consent_type: doc.consent_type, active_version: doc.required_document_version,
    content_version: doc.required_document_version ?? doc.editions[0].version, verified: !!doc.required_document_version,
    published_at: null, document_date: doc.document_date, draft_status: 'none',
    publishable_versions: doc.editions.map(e => e.version).filter(v => v !== doc.required_document_version),
  }));
  return { documents: docs, overview: [...overview, ...policies] };
}
