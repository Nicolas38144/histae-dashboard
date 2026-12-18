import { isAxiosError } from 'axios';
import { isLocale, type Locale } from '../i18n/catalogs';
import { LocalizedError } from '../i18n/core';
import { api } from './client';

const kinds = [
  'terms_of_service_acceptance', 'privacy_notice_acknowledgement',
  'sensitive_data_consent', 'location_consent',
] as const;

export interface LegalDocument {
  consent_type: typeof kinds[number];
  required_document_version: string | null;
  review_reference: string | null;
  require_explicit?: boolean;
  document_url: string;
  document_language: Locale;
  document_date: string | null;
}

export function validDocumentDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isDocument(item: unknown): item is LegalDocument {
  if (!item || typeof item !== 'object') return false;
  const doc = item as Partial<LegalDocument>;
  if ((doc.require_explicit !== undefined && typeof doc.require_explicit !== 'boolean')
    || !doc.consent_type || !kinds.includes(doc.consent_type)
    || (doc.required_document_version !== null &&
        (typeof doc.required_document_version !== 'string' || !doc.required_document_version.trim()))
    || (doc.review_reference !== null && typeof doc.review_reference !== 'string')
    || (doc.required_document_version === null && (doc.document_date !== null || doc.review_reference !== null))
    || !isLocale(doc.document_language) || typeof doc.document_url !== 'string'
    || (doc.document_date !== null && !(typeof doc.document_date === 'string' && validDocumentDate(doc.document_date)))) {
    return false;
  }
  try {
    const url = new URL(doc.document_url);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

export async function getLegalDocuments(): Promise<LegalDocument[]> {
  const { data } = await api.get<{ documents?: unknown }>('/admin/legal/documents');
  const docs = data?.documents;
  if (!Array.isArray(docs) || docs.length !== kinds.length || !docs.every(isDocument)
    || new Set(docs.map(doc => doc.consent_type)).size !== kinds.length) {
    throw new LocalizedError('legal.invalid');
  }
  return docs;
}

export function validReviewReference(value: string) {
  return !!value && [...value].length <= 128 && !/\p{Cc}/u.test(value);
}

export async function updateReviewReference(doc: LegalDocument, reference: string) {
  if (doc.required_document_version === null || !validReviewReference(reference) || reference === doc.review_reference) {
    throw new LocalizedError('legal.invalid');
  }
  const response = await api.patch('/admin/legal/documents/review-reference', {
    consent_type: doc.consent_type,
    expected_version: doc.required_document_version,
    expected_review_reference: doc.review_reference,
    review_reference: reference,
  });
  if (response.status !== 204) throw new LocalizedError('legal.reviewUnconfirmed');
}

export async function publishDocument(doc: LegalDocument, version: string, date: string, reviewReference: string) {
  try {
    const response = await api.patch('/admin/legal/documents', {
      consent_type: doc.consent_type,
      expected_version: doc.required_document_version,
      document_version: version,
      document_date: date || null,
      review_reference: reviewReference,
    });
    if (response.status !== 204) throw new LocalizedError('legal.unconfirmed');
  } catch (error) {
    if (isAxiosError(error) && (error.response?.status === 404 || error.response?.status === 405)) {
      throw new LocalizedError('legal.unavailable');
    }
    throw error;
  }
}
