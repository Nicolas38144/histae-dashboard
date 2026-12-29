import { catalog, documents } from '../legal-fixtures';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { notifyAdminSessionExpired } from '../../src/auth/session';
import App from '../../src/App';
import { NotifierProvider } from '../../src/components/Notifier';
import LegalDocuments from '../../src/pages/LegalDocuments';
import { navigationGroups } from '../../src/navigation/navigation';
import { adminSession } from '../fixtures';
import { renderDashboard } from '../helpers/render';
import { server } from '../mocks/server';

const read = 'http://localhost/api/admin/legal/documents';
const write = 'http://localhost/api/admin/legal/documents';
function catalogResponse(body: Parameters<typeof catalog>[0]) {
  return HttpResponse.json(catalog(body));
}

async function advanced(label: string, index = 0) {
  const card = (await screen.findAllByRole('article', {}, { timeout: 10000 }))[index];
  await userEvent.click(within(card).getByRole('button', { name: 'Actions avancées' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: label }));
}

describe('Legal documents', () => {
  beforeEach(() => {
    server.use(http.get(read, () => catalogResponse({ documents })));
  });

  it('publishes the reviewed revision only after explicit confirmation', async () => {
    const endpoint = 'http://localhost/api/admin/legal/content';
    const translations = { fr: '# Texte', en: '# English', es: '# Español', it: '# Italiano' };
    const texts = { ...translations, fr: '# Nouveau' };
    const version = 'ed-' + '1'.repeat(40);
    const revision = '4b9e36cc-0a1f-42c0-961e-cc7fbcc3190e';
    const mutations: unknown[] = [];
    server.use(
      http.get('http://localhost/api/admin/auth/session', () => HttpResponse.json(adminSession)),
      http.get(endpoint, () => HttpResponse.json({
        slug: 'terms-of-use', active_version: 'v1', content_version: version, translations,
        consent_type: 'terms_of_service_acceptance', history: [{ version, published_at: null }],
        draft: mutations.length ? { revision, translations: texts, base_version: 'v1', in_review: true } : null,
      })),
      http.patch(endpoint, async ({ request }) => {
        mutations.push(await request.json());
        return new HttpResponse(null, { status: 204 });
      }),
    );
    window.history.replaceState({}, '', '/legal-documents');
    render(<NotifierProvider><App /></NotifierProvider>);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Modifier' }, { timeout: 10000 }))[0]);
    const dialog = within(await screen.findByRole('dialog', {}, { timeout: 10000 }));
    fireEvent.change(await dialog.findByLabelText('Texte Markdown', {}, { timeout: 5000 }), { target: { value: texts.fr } });
    expect(dialog.getByRole('heading', { name: 'Nouveau' })).toBeVisible();
    fireEvent.click(dialog.getByRole('button', { name: 'Vérifier et publier' }));
    fireEvent.change(await dialog.findByLabelText(/Référence de validation/, {}, { timeout: 5000 }), { target: { value: 'DPO-26' } });
    for (const [locale, text] of Object.entries(texts)) {
      fireEvent.click(dialog.getByRole('tab', { name: locale.toUpperCase() }));
      expect(dialog.getByLabelText('Texte Markdown')).toHaveValue(text);
      expect(dialog.getByLabelText('Texte Markdown')).toHaveAttribute('readonly');
    }
    const publish = dialog.getByRole('button', { name: 'Publier la version' });
    expect(publish).toBeDisabled();
    fireEvent.click(dialog.getByRole('checkbox', { name: /quatre traductions/ }));
    fireEvent.click(publish);
    const base = { slug: 'terms-of-use', expected_version: 'v1' };
    await waitFor(() => expect(mutations).toEqual([
      { ...base, draft_revision: null, action: 'review', translations: texts },
      { ...base, draft_revision: revision, action: 'publish', review_reference: 'DPO-26', document_date: null },
    ]));
  });

  it('opens the selected policy directly without consent controls or unrelated audit requests', async () => {
    const slug = 'acceptable-use-policy';
    const translations = { fr: '# Charte', en: '# Policy', es: '# Política', it: '# Politica' };
    const version = 'ed-' + '3'.repeat(40);
    server.use(http.get('http://localhost/api/admin/legal/content', ({ request }) => {
      expect(new URL(request.url).searchParams.get('slug')).toBe(slug);
      return HttpResponse.json({ slug, active_version: version, content_version: version, translations,
        consent_type: null, draft: null, history: [] });
    }));
    renderDashboard(<LegalDocuments />);
    const card = within((await screen.findAllByRole('article'))[4]);
    expect(card.queryByRole('button', { name: 'Actions avancées' })).toBeNull();
    expect(card.queryByText(/Mode strict/)).toBeNull();
    await userEvent.click(card.getByRole('button', { name: 'Modifier' }));
    expect(await screen.findByDisplayValue('# Charte')).toBeVisible();
  });

  it('hides previously used archives and identifies a stale draft', async () => {
    const data = catalog({ documents });
    data.overview[0].publishable_versions = [];
    data.overview[0].draft_status = 'stale';
    server.use(http.get(read, () => HttpResponse.json(data)));
    renderDashboard(<LegalDocuments />);
    expect(await screen.findByText('Brouillon à reprendre')).toBeVisible();
    await userEvent.click((await screen.findAllByRole('button', { name: 'Actions avancées' }))[0]);
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);
    expect(screen.queryByText('Publier une édition archivée')).toBeNull();
  });

  it('only gives superadmins access to publication', () => {
    expect(navigationGroups('admin', 'Documents légaux')).toHaveLength(0);
    expect(navigationGroups('superadmin', 'Documents légaux')).toHaveLength(1);
    renderDashboard(<LegalDocuments />, { session: { ...adminSession, role: 'admin' } });
    expect(screen.getByRole('alert')).toHaveTextContent('réservée');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('rejects duplicate types or unsafe links before offering publication', async () => {
    server.use(http.get(read, () => catalogResponse({ documents: [documents[1], ...documents.slice(1)] }), { once: true }),
      http.get(read, () => catalogResponse({ documents: [{ ...documents[0], document_url: 'javascript:alert(1)' }, ...documents.slice(1)] })));
    const user = userEvent.setup();
    renderDashboard(<LegalDocuments />);
    expect(await screen.findByRole('alert')).toHaveTextContent('incomplet');
    await user.click(screen.getByRole('button', { name: 'Actualiser' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('incomplet');
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('publishes the selected version with a calendar date, then reads the live catalog again', async () => {
    const user = userEvent.setup();
    let body: unknown;
    server.use(http.patch(write, async ({ request }) => {
      body = await request.json();
      server.use(http.get(read, () => catalogResponse({ documents: [
        { ...documents[0], required_document_version: 'ed-2222222222222222222222222222222222222222', review_reference: 'DPO-2', document_date: '2026-12-17' }, ...documents.slice(1),
      ] })));
      return new HttpResponse(null, { status: 204 });
    }));
    server.use(http.get('http://localhost/api/admin/auth/session', () => HttpResponse.json(adminSession)));
    window.history.replaceState({}, '', '/legal-documents');
    render(<NotifierProvider><App /></NotifierProvider>);
    expect(await screen.findByRole('heading', { name: 'Documents légaux' })).toBeVisible();
    const cards = await screen.findAllByRole('article');
    expect(cards).toHaveLength(6);
    expect(within(cards[0]).getByRole('link')).toHaveAttribute('href', documents[0].document_url);
    await advanced('Publier une édition archivée');
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.queryByRole('button', { name: documents[0].required_document_version })).not.toBeInTheDocument();
    expect(dialog.getByRole('checkbox')).toBeDisabled();
    expect(dialog.queryByLabelText('Nouvelle version')).not.toBeInTheDocument();
    await user.click(dialog.getByRole('button', { name: 'ed-2222222222222222222222222222222222222222' }));
    const publish = dialog.getByRole('button', { name: 'Publier la version' });
    expect(dialog.getAllByText(/SHA-256/)).toHaveLength(4);
    expect(dialog.getByRole('checkbox')).toBeDisabled();
    await user.type(dialog.getByLabelText(/Référence de validation/), 'DPO-2');
    await user.click(dialog.getByRole('checkbox'));
    await user.type(dialog.getByLabelText(/Date du nouveau texte/), '2026-12-17');
    expect(publish).toBeDisabled();
    await user.click(dialog.getByRole('checkbox'));
    await user.click(publish);
    expect(await screen.findByText('Version actuelle · ed-2222222222222222222222222222222222222222')).toBeVisible();
    expect(screen.getByText('Référence de validation juridique · DPO-2')).toBeVisible();
    expect(body).toEqual({ consent_type: documents[0].consent_type, expected_version: 'ed-1111111111111111111111111111111111111111', document_version: 'ed-2222222222222222222222222222222222222222', review_reference: 'DPO-2', document_date: '2026-12-17' });
    expect(screen.getAllByText('Version actuelle · ed-1111111111111111111111111111111111111111')).toHaveLength(3);
  });

  it('edits only the private reference on the current edition and reloads the card', async () => {
    const user = userEvent.setup();
    let body: unknown;
    const publish = vi.fn(() => new HttpResponse(null, { status: 204 }));
    const current = { ...documents[0], review_reference: 'DPO-1', document_date: '2026-10-26' };
    server.use(http.get(read, () => catalogResponse({ documents: [current, ...documents.slice(1)] })),
      http.patch(write, publish),
      http.patch(write + '/review-reference', async ({ request }) => {
        body = await request.json();
        current.review_reference = 'DPO-2';
        return new HttpResponse(null, { status: 204 });
      }));
    renderDashboard(<LegalDocuments />);
    await advanced('Modifier la référence');
    const dialog = within(screen.getByRole('dialog'));
    const field = dialog.getByLabelText(/Référence de validation/);
    const save = dialog.getByRole('button', { name: 'Enregistrer' });
    expect(field).toHaveValue('DPO-1');
    expect(save).toBeDisabled();
    expect(dialog.queryByLabelText('Nouvelle version')).not.toBeInTheDocument();
    expect(dialog.queryByLabelText(/Date du nouveau texte/)).not.toBeInTheDocument();
    await user.clear(field);
    expect(save).toBeDisabled();
    await user.paste('x'.repeat(129));
    expect(save).toBeDisabled();
    await user.clear(field);
    await user.paste(' DPO-2 ');
    await user.click(save);
    expect(await screen.findByText('Référence de validation juridique · DPO-2')).toBeVisible();
    expect(screen.getAllByText('Version actuelle · ed-1111111111111111111111111111111111111111')).toHaveLength(4);
    expect(body).toEqual({ consent_type: current.consent_type, expected_version: 'ed-1111111111111111111111111111111111111111',
      expected_review_reference: 'DPO-1', review_reference: 'DPO-2' });
    expect(publish).not.toHaveBeenCalled();
  });

  it('allows a missing reference and retains the correction on a concurrent edit', async () => {
    const user = userEvent.setup();
    let body: unknown;
    server.use(http.patch(write + '/review-reference', async ({ request }) => {
      body = await request.json();
      return HttpResponse.json({ error: { code: 'legal_review_reference_conflict' } }, { status: 409 });
    }));
    renderDashboard(<LegalDocuments />);
    await advanced('Modifier la référence');
    const dialog = within(screen.getByRole('dialog'));
    const input = dialog.getByLabelText(/Référence de validation/);
    await user.type(input, 'DPO-3');
    await user.click(dialog.getByRole('button', { name: 'Enregistrer' }));
    expect(await dialog.findByText(/La référence a changé/)).toBeVisible();
    expect(input).toHaveValue('DPO-3');
    expect(body).toMatchObject({ expected_review_reference: null, review_reference: 'DPO-3' });
  });

  it('initializes an empty catalogue with a null expected version and a review reference', async () => {
    const user = userEvent.setup();
    let body: unknown;
    server.use(http.get(read, () => catalogResponse({ documents: documents.map(doc =>
      ({ ...doc, required_document_version: null })) })),
      http.patch(write, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }));
    renderDashboard(<LegalDocuments />);
    expect(await screen.findAllByRole('article')).toHaveLength(6);
    expect(screen.getByRole('alert')).toHaveTextContent(/quatre documents/);
    expect(screen.queryByRole('button', { name: 'Modifier la référence' })).not.toBeInTheDocument();
    expect(screen.queryByText('Modifier le mode strict')).toBeNull();
    await advanced('Première publication');
    const dialog = within(screen.getByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'ed-1111111111111111111111111111111111111111' }));
    const review = dialog.getByLabelText(/Référence de validation/);
    await user.type(review, '   ');
    expect(dialog.getByRole('checkbox')).toBeDisabled();
    await user.type(review, 'DPO-1');
    await user.click(dialog.getByRole('checkbox'));
    await user.click(dialog.getByRole('button', { name: 'Publier la version' }));
    expect(await screen.findByText('Nouvelle version publiée.')).toBeVisible();
    expect(body).toEqual({ consent_type: documents[0].consent_type, expected_version: null,
      document_version: 'ed-1111111111111111111111111111111111111111', document_date: null, review_reference: 'DPO-1' });
  });

  it.each([
    ['not_found', 404, /Vérifiez le déploiement/],
    ['legal_document_version_conflict', 409, /actualisez le catalogue/],
    ['legal_document_version_reused', 409, /déjà été utilisée/],
    ['admin_reauthentication_required', 401, /Reconnectez-vous/],
  ] as const)('keeps the draft without retrying on %s', async (code, status, message) => {
    const user = userEvent.setup();
    const patch = vi.fn(() => HttpResponse.json({ error: { code } }, { status }));
    server.use(http.patch(write, patch));
    renderDashboard(<LegalDocuments />);
    await advanced('Publier une édition archivée', 3);
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/fonctionnalités liées/)).toBeVisible();
    await user.click(dialog.getByRole('button', { name: 'ed-2222222222222222222222222222222222222222' }));
    await user.type(dialog.getByLabelText(/Référence de validation/), 'DPO-2');
    await user.click(dialog.getByRole('checkbox'));
    await user.click(dialog.getByRole('button', { name: 'Publier la version' }));
    expect(await dialog.findByText(message)).toBeVisible();
    expect(dialog.getByRole('button', { name: 'ed-2222222222222222222222222222222222222222', pressed: true })).toBeVisible();
    expect(patch).toHaveBeenCalledTimes(1);
  });
});
describe('legal history and session boundary', () => {
  const section = (name: string) => ({ request }: { request: Request }) => {
    const url = new URL(request.url);
    return url.origin + url.pathname === read + '/history' && url.searchParams.get('slug') === 'terms-of-use'
      && url.searchParams.get('section') === name;
  };
  const publications = section('publications');
  const changes = section('references');
  const modeUrl = read + '/explicit-mode';
  const publication = {
    consent_type: documents[0].consent_type, document_version: 'ed-1111111111111111111111111111111111111111', previous_version: null,
    document_date: null, published_by: null, published_at: '2026-09-10T09:30:45.123456+00:00', review_reference: null,
  };
  const correction = {
    id: '00000000-0000-7000-8000-000000000001', consent_type: documents[0].consent_type, document_version: 'ed-1111111111111111111111111111111111111111',
    previous_reference: null, review_reference: 'DPO-1', changed_by: adminSession.user_id, changed_at: '2026-09-12T10:00:00Z',
  };
  beforeEach(() => server.use(http.get(read, () => catalogResponse({ documents })),
    http.get(section('editions'), () => HttpResponse.json({ items: [], next_cursor: null })),
    http.get(section('modes'), () => HttpResponse.json({ items: [], next_cursor: null }))));

  it('limits policy history to its own archive with links in all languages', async () => {
    const slug = 'law-enforcement-policy';
    const version = 'ed-' + '3'.repeat(40);
    const archive = vi.fn(({ request }: { request: Request }) => {
      const params = new URL(request.url).searchParams;
      expect(params.get('slug')).toBe(slug);
      expect(params.get('section')).toBe('editions');
      return HttpResponse.json({ items: [{
        slug, document_version: version, published_at: null, document_date: null,
        review_reference: null, published_by: null,
      }], next_cursor: null });
    });
    server.use(http.get(read + '/history', archive));
    renderDashboard(<LegalDocuments />);
    await userEvent.click((await screen.findAllByText('Historique'))[5]);
    const dialog = within(screen.getByRole('dialog'));
    expect(await dialog.findAllByRole('link')).toHaveLength(4);
    for (const locale of ['fr', 'en', 'es', 'it']) {
      expect(dialog.getByRole('link', { name: locale.toUpperCase() })).toHaveAttribute('href',
        `https://www.histae.com/${locale}/legal/${slug}/${version}/`);
    }
    expect(archive).toHaveBeenCalledTimes(1);
  });

  it('displays the strict mode transition and its reason on the selected document', async () => {
    server.use(http.get(section('modes'), () => HttpResponse.json({ items: [{
      id: correction.id, consent_type: correction.consent_type, document_version: correction.document_version,
      changed_by: null, changed_at: correction.changed_at, previous_mode: true, require_explicit: false, reason: 'Audit 26',
    }], next_cursor: null })), ...[publications, changes].map(path =>
      http.get(path, () => HttpResponse.json({ items: [], next_cursor: null }))));
    renderDashboard(<LegalDocuments />);
    await userEvent.click((await screen.findAllByText('Historique'))[0]);
    expect(await screen.findByText(/Activé → Désactivé/)).toBeVisible();
    expect(screen.getByText(/Audit 26/)).toBeVisible();
  });

  it('does not request the catalogue or either history for an ordinary admin', () => {
    const load = vi.fn(() => HttpResponse.json({}));
    server.use(http.get(read, load), http.get(publications, load), http.get(changes, load));
    renderDashboard(<LegalDocuments />, { session: { ...adminSession, role: 'admin' } });
    expect(screen.queryByText('Historique')).toBeNull();
    expect(screen.queryByText('Modifier le mode strict')).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('loads the two HTTP histories independently with opaque cursors and nullable metadata', async () => {
    const cursors = ['20260910093045123456:terms_of_service_acceptance:ed-1111111111111111111111111111111111111111', correction.id];
    const seen: Array<[number, string | null, string | null]> = [];
    server.use(...[publications, changes].map((url, index) => http.get(url, ({ request }) => {
      const params = new URL(request.url).searchParams;
      const cursor = params.get('cursor');
      seen.push([index, params.get('limit'), cursor]);
      const first = index === 0 ? publication : correction;
      const second = index === 0
        ? { ...publication, document_version: 'ed-0000000000000000000000000000000000000000', review_reference: 'Initial' }
        : { ...correction, id: '00000000-0000-7000-8000-000000000000', changed_by: null, review_reference: 'Earlier' };
      return HttpResponse.json({ items: [cursor ? second : first], next_cursor: cursor ? null : cursors[index] });
    })));
    renderDashboard(<LegalDocuments />);
    await userEvent.click((await screen.findAllByText('Historique'))[0]);
    const pubs = within(screen.getByRole('region', { name: 'Publications' }));
    const refs = within(screen.getByRole('region', { name: 'Corrections de références' }));
    expect(await pubs.findByText('Version précédente · —')).toBeVisible();
    expect(pubs.getByText('Administrateur · —')).toBeVisible();
    expect(pubs.getByText('Date du document · —')).toBeVisible();
    expect(pubs.getByText('Référence de validation juridique · —')).toBeVisible();
    expect(await refs.findByText('Référence précédente · —')).toBeVisible();
    expect(refs.getByText('Administrateur · ' + adminSession.user_id)).toBeVisible();
    await userEvent.click(pubs.getByText('Charger la suite'));
    expect(await pubs.findByText(/Initial$/)).toBeVisible();
    expect(refs.queryByText(/Earlier$/)).toBeNull();
    await userEvent.click(refs.getByText('Charger la suite'));
    expect(await refs.findByText(/Earlier$/)).toBeVisible();
    expect(seen).toEqual([[0, '20', null], [1, '20', null], [0, '20', cursors[0]], [1, '20', cursors[1]]]);
    await userEvent.click(pubs.getByText('Actualiser'));
    await waitFor(() => expect(seen.at(-1)).toEqual([0, '20', null]));
    expect(refs.getByText(/Earlier$/)).toBeVisible();
  });

  it('rejects invalid rows and missing cursors, distinguishes an empty history and a forbidden read', async () => {
    server.use(
      http.get(publications, () => HttpResponse.json({ items: [{ ...publication, published_at: null }], next_cursor: null }), { once: true }),
      http.get(publications, () => HttpResponse.json({ items: [], next_cursor: null })),
      http.get(changes, () => HttpResponse.json({ items: [correction] }), { once: true }),
      http.get(changes, () => HttpResponse.json({ error: { code: 'admin_action_forbidden' } }, { status: 403 })),
    );
    renderDashboard(<LegalDocuments />);
    await userEvent.click((await screen.findAllByText('Historique'))[0]);
    expect(await screen.findAllByText(/données de l’historique sont invalides/)).toHaveLength(2);
    const pubs = within(screen.getByRole('region', { name: 'Publications' }));
    const refs = within(screen.getByRole('region', { name: 'Corrections de références' }));
    await userEvent.click(pubs.getByText('Actualiser'));
    await userEvent.click(refs.getByText('Actualiser'));
    expect(await pubs.findByText('Aucun événement enregistré.')).toBeVisible();
    expect(await refs.findByText(/Votre rôle ne permet/)).toBeVisible();
  });

  it('restarts only the rejected history without reusing an invalid cursor', async () => {
    const seen: Array<string | null> = [];
    const corrections = vi.fn(() => HttpResponse.json({ items: [correction], next_cursor: null }));
    server.use(http.get(changes, corrections), http.get(publications, ({ request }) => {
      const cursor = new URL(request.url).searchParams.get('cursor');
      seen.push(cursor);
      if (cursor) return HttpResponse.json({ error: { code: 'invalid_history_page' } }, { status: 400 });
      return HttpResponse.json({ items: [publication], next_cursor: 'obsolete' });
    }));
    renderDashboard(<LegalDocuments />);
    await userEvent.click((await screen.findAllByText('Historique'))[0]);
    await userEvent.click(await screen.findByText('Charger la suite'));
    await userEvent.click(await screen.findByText('Recharger depuis le début'));
    await waitFor(() => expect(seen).toEqual([null, 'obsolete', null]));
    expect(corrections).toHaveBeenCalledTimes(1);
  });

  it('retains the mode reason only for an unchanged edition and checks it again before submission', async () => {
    const user = userEvent.setup();
    const patch = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(http.get('http://localhost/api/admin/auth/session', () => HttpResponse.json(adminSession)),
      http.patch(modeUrl, patch));
    window.history.replaceState({}, '', '/legal-documents');
    render(<App />);
    await advanced('Modifier le mode strict');
    await user.type(screen.getByLabelText(/Motif obligatoire/), 'Private draft');
    await user.click(screen.getByRole('checkbox'));
    act(() => window.dispatchEvent(new Event('pagehide')));
    expect(document.documentElement).toHaveAttribute('data-admin-hidden');
    expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('Private draft');
    act(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await waitFor(() => expect(document.documentElement).not.toHaveAttribute('data-admin-hidden'));
    expect(screen.getByDisplayValue('Private draft')).toBeVisible();
    server.use(http.get(read, () => catalogResponse({ documents: [{ ...documents[0], require_explicit: false }, ...documents.slice(1)] })));
    await user.click(screen.getByRole('button', { name: 'Désactiver le mode strict' }));
    expect(await screen.findByText(/brouillon a été supprimé/)).toBeVisible();
    expect(screen.queryByDisplayValue('Private draft')).toBeNull();
    expect(patch).not.toHaveBeenCalled();
  });

  it.each([false, true])('requires a valid reason, confirms disabling and refreshes after 204 (initial mode %s)', async initial => {
    const user = userEvent.setup();
    let strict = initial;
    const bodies: unknown[] = [];
    server.use(http.get(read, () => catalogResponse({ documents: [{ ...documents[0], require_explicit: strict }, ...documents.slice(1)] })),
      http.patch(modeUrl, async ({ request }) => {
        bodies.push(await request.json());
        strict = !initial;
        return new HttpResponse(null, { status: 204 });
      }));
    renderDashboard(<LegalDocuments />);
    await advanced('Modifier le mode strict');
    const dialog = within(screen.getByRole('dialog'));
    const field = dialog.getByLabelText(/Motif obligatoire/);
    const submit = dialog.getByRole('button', { name: initial ? 'Désactiver le mode strict' : 'Activer le mode strict' });
    for (const reason of ['ab', 'too\nlong', 'a'.repeat(1001)]) {
      fireEvent.change(field, { target: { value: reason } });
      expect(submit).toBeDisabled();
    }
    fireEvent.change(field, { target: { value: '  Test mobile  ' } });
    if (initial) {
      expect(submit).toBeDisabled();
      await user.click(dialog.getByRole('checkbox'));
      fireEvent.change(field, { target: { value: 'Test mobile' } });
      expect(submit).toBeDisabled();
      await user.click(dialog.getByRole('checkbox'));
    } else expect(dialog.queryByRole('checkbox')).toBeNull();
    await user.click(submit);
    expect(await screen.findByText('Mode strict mis à jour.')).toBeVisible();
    await waitFor(() => expect(within(screen.getAllByRole('article')[0]).getByText(initial ? 'Mode strict · Désactivé' : 'Mode strict · Activé')).toBeVisible());
    expect(bodies).toEqual([{ consent_type: documents[0].consent_type, expected_version: 'ed-1111111111111111111111111111111111111111',
      expected_require_explicit: initial, require_explicit: !initial, reason: 'Test mobile', ...(initial ? { confirm_disable: true } : {}) }]);
  });

  it.each(['legal_document_version_conflict', 'legal_explicit_mode_conflict'])('reloads and discards the previous confirmation on %s', async code => {
    const user = userEvent.setup();
    const patch = vi.fn(() => {
      server.use(http.get(read, () => catalogResponse({ documents: [{ ...documents[0], required_document_version: 'ed-2222222222222222222222222222222222222222' }, ...documents.slice(1)] })));
      return HttpResponse.json({ error: { code } }, { status: 409 });
    });
    server.use(http.patch(modeUrl, patch));
    renderDashboard(<LegalDocuments />);
    await advanced('Modifier le mode strict');
    await user.type(screen.getByLabelText(/Motif obligatoire/), 'Test');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Désactiver le mode strict' }));
    expect(await screen.findByText(/La version ou le mode a changé/)).toBeVisible();
    expect(await screen.findByText('Version actuelle · ed-2222222222222222222222222222222222222222')).toBeVisible();
    await advanced('Modifier le mode strict');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByLabelText(/Motif obligatoire/)).toHaveValue('');
    expect(patch).toHaveBeenCalledTimes(1);
  });

  it.each([[401, /Reconnectez-vous/], [200, /Modification non confirmée/]] as const)('does not claim success or retry on %i', async (status, message) => {
    const patch = vi.fn(() => HttpResponse.json({ error: { code: 'admin_reauthentication_required' } }, { status }));
    server.use(http.patch(modeUrl, patch));
    renderDashboard(<LegalDocuments />);
    await advanced('Modifier le mode strict');
    await userEvent.type(screen.getByLabelText(/Motif obligatoire/), 'Test');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Désactiver le mode strict' }));
    expect(await screen.findByText(message)).toBeVisible();
    expect(screen.queryByText('Mode strict mis à jour.')).toBeNull();
    expect(patch).toHaveBeenCalledTimes(1);
    if (status === 401) expect(screen.getByRole('link')).toHaveAttribute('href', '/login');
  });

  it.each(['same', 'account', 'role', 'reauthenticated', 'expired', 'changed'] as const)('checks the suspended draft on %s', async mode => {
    const user = userEvent.setup();
    let session = adminSession;
    let version = 'ed-1111111111111111111111111111111111111111';
    const patch = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(http.get('http://localhost/api/admin/auth/session', () => HttpResponse.json(session)),
      http.get(read, () => catalogResponse({ documents: documents.map(d => ({ ...d, required_document_version: version })) })),
      http.patch(write, patch));
    window.history.replaceState({}, '', '/legal-documents');
    render(<App />);
    await advanced('Publier une édition archivée');
    await user.click(screen.getByRole('button', { name: 'ed-dddddddddddddddddddddddddddddddddddddddd' }));
    await user.type(screen.getByLabelText(/Référence de validation/), 'private-reference');
    await user.click(screen.getByRole('checkbox'));
    act(() => window.dispatchEvent(new Event('pagehide')));
    expect(document.documentElement).toHaveAttribute('data-admin-hidden');
    expect(JSON.stringify([localStorage, sessionStorage])).not.toContain('private-reference');
    if (mode === 'expired') {
      act(() => notifyAdminSessionExpired());
      await waitFor(() => expect(screen.queryByDisplayValue('private-reference')).toBeNull());
      return;
    }
    if (mode === 'account') session = { ...adminSession, user_id: 'other' };
    if (mode === 'reauthenticated') session = { ...adminSession, authenticated_at: new Date().toISOString() };
    if (mode === 'role') session = { ...adminSession, role: 'admin' };
    if (mode === 'changed') version = 'ed-2222222222222222222222222222222222222222';
    act(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await waitFor(() => expect(document.documentElement).not.toHaveAttribute('data-admin-hidden'));
    if (mode === 'same') {
      expect(screen.getByDisplayValue('private-reference')).toBeVisible();
      version = 'ed-3333333333333333333333333333333333333333';
      await user.click(screen.getByText('Publier la version'));
      expect(await screen.findByText(/brouillon a été supprimé/)).toBeVisible();
    }
    expect(screen.queryByDisplayValue('private-reference')).toBeNull();
    expect(patch).not.toHaveBeenCalled();
  });
});
