import { isAxiosError } from 'axios';
import { isLocale, type Locale, type MessageKey } from '../i18n/catalogs';
import { LocalizedError } from '../i18n/core';
import { api } from './client';

const kinds = [
  'terms_of_service_acceptance', 'privacy_notice_acknowledgement',
  'sensitive_data_consent', 'location_consent',
] as const;

interface Translation {
  language: Locale;
  url: string;
  sha256: string;
}

interface ArchivedEdition {
  version: string;
  consent_type: typeof kinds[number];
  translations: Translation[];
}

export const archiveSlugs = {
  terms_of_service_acceptance: 'terms-of-use',
  privacy_notice_acknowledgement: 'privacy-policy',
  sensitive_data_consent: 'sensitive-data-consent',
  location_consent: 'location-consent',
} as const satisfies Record<typeof kinds[number], string>;

export const slugs = [
  ...Object.values(archiveSlugs),
  'acceptable-use-policy', 'law-enforcement-policy',
] as const;
export type DocumentSlug = typeof slugs[number];

export const documentLabels = {
  'terms-of-use': 'editor.terms-of-use',
  'privacy-policy': 'editor.privacy-policy',
  'sensitive-data-consent': 'editor.sensitive-data-consent',
  'location-consent': 'editor.location-consent',
  'acceptable-use-policy': 'editor.acceptable-use-policy',
  'law-enforcement-policy': 'editor.law-enforcement-policy',
} satisfies Record<DocumentSlug, MessageKey>;

function validEdition(item: ArchivedEdition, kind: string) {
  if (!item || item.consent_type !== kind || typeof item.version !== 'string'
    || !/^ed-[0-9a-f]{40}$/.test(item.version)
    || !Array.isArray(item.translations) || item.translations.length !== 4) return false;
  return item.translations.every(t => {
    if (!t || !isLocale(t.language) || typeof t.sha256 !== 'string'
      || !/^[0-9a-f]{64}$/.test(t.sha256) || typeof t.url !== 'string') return false;
    const url = new URL(t.url);
    return url.origin === 'https://www.histae.com' && !url.username && !url.password
      && !url.search && !url.hash
      && url.pathname === '/' + t.language + '/legal/' + archiveSlugs[item.consent_type] + '/' + item.version + '/';
  }) && new Set(item.translations.map(t => t.language)).size === 4;
}

export interface LegalDocument {
  editions?: ArchivedEdition[];
  consent_type: typeof kinds[number];
  required_document_version: string | null;
  review_reference: string | null;
  require_explicit: boolean;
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
  if (typeof doc.require_explicit !== 'boolean'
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
    if (doc.editions !== undefined && (!Array.isArray(doc.editions)
      || !doc.editions.every(e => validEdition(e, doc.consent_type!))
      || new Set(doc.editions.map(e => e.version)).size !== doc.editions.length)) return false;
    const url = new URL(doc.document_url);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch {
    return false;
  }
}

async function readCatalog() {
  const { data, status } = await api.get<{ documents?: unknown; overview?: unknown }>('/admin/legal/documents');
  const docs = data?.documents;
  if (status !== 200 || !Array.isArray(docs) || docs.length !== kinds.length || !docs.every(isDocument)
    || new Set(docs.map(doc => doc.consent_type)).size !== kinds.length) {
    throw new LocalizedError('legal.invalid');
  }
  return { documents: docs, overview: data.overview };
}

export async function getLegalDocuments(): Promise<LegalDocument[]> {
  return (await readCatalog()).documents;
}

export type LegalCard = {
  slug: DocumentSlug;
  active_version: string | null;
  content_version: string;
  published_at: string | null;
  document_date: string | null;
  draft_status: 'none' | 'saved' | 'review' | 'stale';
  verified: boolean;
  publishable_versions: string[];
  consent?: LegalDocument;
};

const versionPattern = /^ed-[a-f0-9]{40}$/;
export function editionUrl(slug: DocumentSlug, version: string, language: Locale) {
  return 'https://www.histae.com/' + language + '/legal/' + slug + '/' + version + '/';
}

export async function getLegalCatalog(): Promise<LegalCard[]> {
  const { documents, overview } = await readCatalog();
  if (!Array.isArray(overview) || overview.length !== slugs.length) throw new LocalizedError('legal.invalid');
  return slugs.map(slug => {
    const row = overview.find(item => item?.slug === slug) as (LegalCard & { consent_type: unknown }) | undefined;
    const consent = documents.find(doc => archiveSlugs[doc.consent_type] === slug);
    if (!row || row.consent_type !== (consent?.consent_type ?? null)
      || typeof row.content_version !== 'string' || !versionPattern.test(row.content_version)
      || row.active_version !== (consent ? consent.required_document_version : row.content_version)
      || typeof row.verified !== 'boolean' || (row.verified && row.active_version !== row.content_version)
      || (row.published_at !== null && !isTimestamp(row.published_at))
      || (row.document_date !== null && (typeof row.document_date !== 'string' || !validDocumentDate(row.document_date)))
      || (consent && row.document_date !== consent.document_date)
      || typeof row.draft_status !== 'string' || !['none', 'saved', 'review', 'stale'].includes(row.draft_status)
      || !Array.isArray(row.publishable_versions)
      || new Set(row.publishable_versions).size !== row.publishable_versions.length
      || !row.publishable_versions.every(v => v !== row.active_version && consent?.editions?.some(e => e.version === v))) {
      throw new LocalizedError('legal.invalid');
    }
    return { ...row, consent };
  });
}

export function validReviewReference(value: string) {
  return !!value && [...value].length <= 128 && !/\p{Cc}/u.test(value);
}

export function validModeReason(value: string) {
  const length = [...value.trim()].length;
  return length >= 3 && length <= 1000 && !/\p{Cc}/u.test(value);
}

export async function changeExplicitMode(doc: LegalDocument, reason: string, confirmDisable: boolean) {
  if (!doc.required_document_version || !validModeReason(reason) || confirmDisable !== doc.require_explicit) {
    throw new LocalizedError('legal.invalid');
  }
  const response = await api.patch('/admin/legal/documents/explicit-mode', {
    consent_type: doc.consent_type,
    expected_version: doc.required_document_version,
    expected_require_explicit: doc.require_explicit,
    require_explicit: !doc.require_explicit,
    reason: reason.trim(),
    ...(confirmDisable ? { confirm_disable: true } : {}),
  });
  if (response.status !== 204) throw new LocalizedError('legal.reviewUnconfirmed');
}

type Edition = { consent_type: LegalDocument['consent_type']; document_version: string };
export type Publication = Edition & {
  previous_version: string | null;
  document_date: string | null;
  review_reference: string | null;
  published_by: string | null;
  published_at: string;
};
export type ReferenceChange = Edition & {
  id: string;
  previous_reference: string | null;
  review_reference: string;
  changed_by: string | null;
  changed_at: string;
};

function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(value);
}

function isTimestamp(value: unknown) {
  return typeof value === 'string' && validDocumentDate(value.slice(0, 10))
    && /^.{10}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
    && Number.isFinite(Date.parse(value));
}

function isText(value: unknown) {
  return typeof value === 'string' && !!value.trim() && !/\p{Cc}/u.test(value);
}

function isEdition(value: unknown): value is Edition & Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<Edition>;
  return !!row.consent_type && kinds.includes(row.consent_type) && isText(row.document_version);
}

function isPublication(row: unknown): row is Publication {
  return isEdition(row) && isTimestamp(row.published_at)
    && (row.published_by === null || isUuid(row.published_by))
    && (row.previous_version === null || isText(row.previous_version))
    && (row.review_reference === null || isText(row.review_reference))
    && (row.document_date === null || (typeof row.document_date === 'string' && validDocumentDate(row.document_date)));
}

function isReferenceChange(row: unknown): row is ReferenceChange {
  return isEdition(row) && isUuid(row.id) && isTimestamp(row.changed_at)
    && (row.changed_by === null || isUuid(row.changed_by))
    && (row.previous_reference === null || isText(row.previous_reference))
    && isText(row.review_reference);
}

export type ModeChange = Edition & {
  id: string; previous_mode: boolean; require_explicit: boolean;
  reason: string; changed_by: string | null; changed_at: string;
};

export type TextEdition = {
  slug: DocumentSlug; document_version: string; published_at: string | null;
  published_by: string | null; review_reference: string | null; document_date: string | null;
};

function isModeChange(row: unknown): row is ModeChange {
  return isEdition(row) && isUuid(row.id) && isTimestamp(row.changed_at)
    && (row.changed_by === null || isUuid(row.changed_by))
    && typeof row.previous_mode === 'boolean' && row.require_explicit === !row.previous_mode
    && typeof row.reason === 'string' && !!row.reason.trim();
}

function isTextEdition(item: unknown): item is TextEdition {
  const row = item as Partial<TextEdition> | null;
  return !!row?.slug && slugs.includes(row.slug) && typeof row.document_version === 'string'
    && versionPattern.test(row.document_version) && (row.published_at === null || isTimestamp(row.published_at))
    && (row.published_by === null || isUuid(row.published_by))
    && (row.review_reference === null || isText(row.review_reference))
    && (row.document_date === null || (typeof row.document_date === 'string' && validDocumentDate(row.document_date)));
}

const readers = { publications: isPublication, references: isReferenceChange, modes: isModeChange, editions: isTextEdition };
export type HistorySection = keyof typeof readers;
export type LegalEvent = Publication | ReferenceChange | ModeChange | TextEdition;

export function historyReader(slug: DocumentSlug, section: HistorySection) {
  return async (cursor: string | undefined, signal: AbortSignal) => {
    const limit = 20;
    const { status, data } = await api.get<{ items?: unknown; next_cursor?: unknown }>('/admin/legal/documents/history', {
      params: { slug, section, limit, cursor }, signal,
    });
    const items = data?.items;
    const nextCursor = data?.next_cursor;
    const valid = (row: unknown): row is LegalEvent => readers[section](row)
      && ('slug' in row ? row.slug : archiveSlugs[row.consent_type]) === slug;
    if (status !== 200 || !Array.isArray(items) || items.length > limit || !items.every(valid)
      || (nextCursor !== null && (typeof nextCursor !== 'string' || !nextCursor || nextCursor === cursor
        || !items.length || new TextEncoder().encode(nextCursor).length > 160))) {
      throw new LocalizedError('legal.invalidHistory');
    }
    return { items, nextCursor };
  };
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
