import { locales, type Locale } from '../i18n/catalogs';
import { LocalizedError } from '../i18n/core';
import { api } from './client';
import { archiveSlugs, type DocumentSlug } from './legal-documents';

export type { DocumentSlug } from './legal-documents';
export type Translations = Record<Locale, string>;
type Draft = {
  revision: string;
  base_version: string | null;
  translations: Translations;
  in_review: boolean;
};
export interface Editor {
  slug: DocumentSlug;
  active_version: string | null;
  content_version: string;
  consent_type: string | null;
  translations: Translations;
  draft: Draft | null;
  history: { version: string; published_at: string | null }[];
}

const endpoint = '/admin/legal/content';
const edition = /^ed-[a-f0-9]{40}$/;
const validTexts = (texts: Translations) => locales.every(locale => typeof texts?.[locale] === 'string');
export async function getEditor(slug: DocumentSlug): Promise<Editor> {
  const { data, status } = await api.get<Editor>(endpoint, { params: { slug } });
  const kind = Object.entries(archiveSlugs).find(([, id]) => id === slug)?.[0] ?? null;
  if (status !== 200 || data?.slug !== slug || data.consent_type !== kind || !edition.test(data.content_version)
    || !(data.active_version === null || typeof data.active_version === 'string')
    || !validTexts(data.translations) || !Array.isArray(data.history)
    || !data.history.every(row => edition.test(row?.version))
    || (data.draft !== null && (!data.draft?.revision || typeof data.draft.in_review !== 'boolean'
      || !validTexts(data.draft.translations)))) throw new LocalizedError('legal.invalid');
  return data;
}

export type Edit = { action: 'save' | 'review'; translations: Translations }
  | { action: 'discard' }
  | { action: 'publish'; review_reference: string; document_date: string | null };

export async function changeContent(editor: Editor, change: Edit) {
  const response = await api.patch(endpoint, {
    slug: editor.slug, expected_version: editor.active_version,
    draft_revision: editor.draft?.revision ?? null, ...change,
  });
  if (response.status !== 204) throw new LocalizedError('legal.unconfirmed');
}
