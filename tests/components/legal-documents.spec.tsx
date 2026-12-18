import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { legalCapabilities, type LegalEvent } from '../../src/features/legal/history';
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
const documents = [
  'terms_of_service_acceptance', 'privacy_notice_acknowledgement', 'sensitive_data_consent', 'location_consent',
].map(consent_type => ({
  consent_type, required_document_version: 'v1', review_reference: null, document_date: null,
  document_language: 'fr', document_url: 'https://example.org/' + consent_type,
}));

describe('Legal documents', () => {
  beforeEach(() => {
    server.use(http.get(read, () => HttpResponse.json({ documents })));
  });

  it('only gives superadmins access to publication', () => {
    expect(navigationGroups('admin', 'Documents légaux')).toHaveLength(0);
    expect(navigationGroups('superadmin', 'Documents légaux')).toHaveLength(1);
    renderDashboard(<LegalDocuments />, { session: { ...adminSession, role: 'admin' } });
    expect(screen.getByRole('alert')).toHaveTextContent('réservée');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('rejects duplicate types or unsafe links before offering publication', async () => {
    server.use(http.get(read, () => HttpResponse.json({ documents: [documents[1], ...documents.slice(1)] }), { once: true }),
      http.get(read, () => HttpResponse.json({ documents: [{ ...documents[0], document_url: 'javascript:alert(1)' }, ...documents.slice(1)] })));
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
      server.use(http.get(read, () => HttpResponse.json({ documents: [
        { ...documents[0], required_document_version: 'v2', review_reference: 'DPO-2', document_date: '2026-12-17' }, ...documents.slice(1),
      ] })));
      return new HttpResponse(null, { status: 204 });
    }));
    server.use(http.get('http://localhost/api/admin/auth/session', () => HttpResponse.json(adminSession)));
    window.history.replaceState({}, '', '/legal-documents');
    render(<NotifierProvider><App /></NotifierProvider>);
    expect(await screen.findByRole('heading', { name: 'Documents légaux' })).toBeVisible();
    const cards = await screen.findAllByRole('article');
    expect(cards).toHaveLength(4);
    expect(within(cards[0]).getByRole('link')).toHaveAttribute('href', documents[0].document_url);
    await user.click(within(cards[0]).getByRole('button', { name: 'Changer la version' }));
    const dialog = within(screen.getByRole('dialog'));
    const input = dialog.getByLabelText('Nouvelle version');
    const publish = dialog.getByRole('button', { name: 'Publier la version' });
    for (const invalid of ['v1', 'v 2', ' ']) {
      await user.clear(input);
      await user.type(input, invalid);
      expect(dialog.getByRole('checkbox')).toBeDisabled();
    }
    await user.clear(input);
    await user.type(input, ' v2 ');
    expect(dialog.getByRole('checkbox')).toBeDisabled();
    await user.type(dialog.getByLabelText(/Référence de validation/), 'DPO-2');
    await user.click(dialog.getByRole('checkbox'));
    await user.type(dialog.getByLabelText(/Date du nouveau texte/), '2026-12-17');
    expect(publish).toBeDisabled();
    await user.click(dialog.getByRole('checkbox'));
    await user.click(publish);
    expect(await screen.findByText('Version actuelle · v2')).toBeVisible();
    expect(screen.getByText('Référence de validation juridique · DPO-2')).toBeVisible();
    expect(body).toEqual({ consent_type: documents[0].consent_type, expected_version: 'v1', document_version: 'v2', review_reference: 'DPO-2', document_date: '2026-12-17' });
    expect(screen.getAllByText('Version actuelle · v1')).toHaveLength(3);
  });

  it('edits only the private reference on the current edition and reloads the card', async () => {
    const user = userEvent.setup();
    let body: unknown;
    const publish = vi.fn(() => new HttpResponse(null, { status: 204 }));
    const current = { ...documents[0], review_reference: 'DPO-1', document_date: '2026-10-26' };
    server.use(http.get(read, () => HttpResponse.json({ documents: [current, ...documents.slice(1)] })),
      http.patch(write, publish),
      http.patch(write + '/review-reference', async ({ request }) => {
        body = await request.json();
        current.review_reference = 'DPO-2';
        return new HttpResponse(null, { status: 204 });
      }));
    renderDashboard(<LegalDocuments />);
    const card = within((await screen.findAllByRole('article'))[0]);
    await user.click(card.getByRole('button', { name: 'Modifier la référence' }));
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
    expect(screen.getAllByText('Version actuelle · v1')).toHaveLength(4);
    expect(body).toEqual({ consent_type: current.consent_type, expected_version: 'v1',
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
    await user.click((await screen.findAllByRole('button', { name: 'Modifier la référence' }))[0]);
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
    server.use(http.get(read, () => HttpResponse.json({ documents: documents.map(doc =>
      ({ ...doc, required_document_version: null })) })),
      http.patch(write, async ({ request }) => {
        body = await request.json();
        return new HttpResponse(null, { status: 204 });
      }));
    renderDashboard(<LegalDocuments />);
    const cards = await screen.findAllByRole('article');
    expect(screen.getByRole('alert')).toHaveTextContent(/quatre documents/);
    expect(screen.queryByRole('button', { name: 'Modifier la référence' })).not.toBeInTheDocument();
    await user.click(within(cards[0]).getByRole('button', { name: 'Première publication' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.type(dialog.getByLabelText('Nouvelle version'), 'v1');
    const review = dialog.getByLabelText(/Référence de validation/);
    await user.type(review, '   ');
    expect(dialog.getByRole('checkbox')).toBeDisabled();
    await user.type(review, 'DPO-1');
    await user.click(dialog.getByRole('checkbox'));
    await user.click(dialog.getByRole('button', { name: 'Publier la version' }));
    expect(await screen.findByText('Nouvelle version publiée.')).toBeVisible();
    expect(body).toEqual({ consent_type: documents[0].consent_type, expected_version: null,
      document_version: 'v1', document_date: null, review_reference: 'DPO-1' });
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
    await user.click(within((await screen.findAllByRole('article'))[3]).getByRole('button', { name: 'Changer la version' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/fonctionnalités liées/)).toBeVisible();
    await user.type(dialog.getByLabelText('Nouvelle version'), 'v2');
    await user.type(dialog.getByLabelText(/Référence de validation/), 'DPO-2');
    await user.click(dialog.getByRole('checkbox'));
    await user.click(dialog.getByRole('button', { name: 'Publier la version' }));
    expect(await dialog.findByText(message)).toBeVisible();
    expect(dialog.getByLabelText('Nouvelle version')).toHaveValue('v2');
    expect(patch).toHaveBeenCalledTimes(1);
  });
});
describe('legal history and session boundary', () => {
  afterEach(() => { delete legalCapabilities.history; });

  it('distinguishes unavailable history and unknown strict mode', async () => {
    server.use(http.get(read, () => HttpResponse.json({ documents })));
    renderDashboard(<LegalDocuments />);
    await userEvent.click(await screen.findByText('Historique des documents'));
    expect(await screen.findByText(/ne donne pas accès/)).toBeVisible();
    expect(await screen.findAllByText('Mode strict · Non communiqué')).toHaveLength(4);
  });

  it('does not invoke a history reader for an ordinary admin', () => {
    const load = vi.fn();
    legalCapabilities.history = load;
    renderDashboard(<LegalDocuments />, { session: { ...adminSession, role: 'admin' } });
    expect(screen.queryByText('Historique des documents')).toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('paginates distinct event types without filling in missing dates or actors', async () => {
    server.use(http.get(read, () => HttpResponse.json({ documents: documents.map(d => ({ ...d, require_explicit: true })) })));
    const base = { document: 'location_consent', version: 'v1' } as const;
    const entries: LegalEvent[] = [
      { ...base, kind: 'reservation', id: 'a' },
      { ...base, kind: 'publication', id: 'b', previous: null, date: null, at: null, actor: null, reference: 'R1' },
      { ...base, kind: 'correction', id: 'c', previousReference: 'R1', reference: 'R2', actor: 'admin-id', at: null },
    ];
    const load = vi.fn(async (cursor?: string) => cursor
      ? { items: entries.slice(1), nextCursor: null }
      : { items: entries.slice(0, 1), nextCursor: 'next' });
    legalCapabilities.history = load;
    renderDashboard(<LegalDocuments />);
    expect(await screen.findAllByText('Mode strict · Activé')).toHaveLength(4);
    await userEvent.click(screen.getByText('Historique des documents'));
    expect(await screen.findByText(/Version historique réservée/)).toBeVisible();
    expect(screen.queryByText(/Date de publication/)).toBeNull();
    await userEvent.click(screen.getByText('Charger la suite'));
    expect(await screen.findByText(/Correction de référence/)).toBeVisible();
    expect(screen.getByText('Date de publication · —')).toBeVisible();
    expect(screen.getByText(/Administrateur · admin-id/)).toBeVisible();
    expect(load).toHaveBeenLastCalledWith('next', expect.anything());
  });

  it('shows an empty result only after a successful read and handles a failed refresh', async () => {
    server.use(http.get(read, () => HttpResponse.json({ documents })));
    legalCapabilities.history = vi.fn().mockResolvedValueOnce({ items: [], nextCursor: null }).mockRejectedValueOnce(new Error());
    renderDashboard(<LegalDocuments />);
    await userEvent.click(screen.getByText('Historique des documents'));
    expect(await screen.findByText('Aucun événement enregistré.')).toBeVisible();
    await userEvent.click(screen.getAllByText('Actualiser').at(-1)!);
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.queryByText('Aucun événement enregistré.')).toBeNull();
  });

  it.each(['same', 'account', 'role', 'reauthenticated', 'expired', 'changed'] as const)('checks the suspended draft on %s', async mode => {
    const user = userEvent.setup();
    let session = adminSession;
    let version = 'v1';
    const patch = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(http.get('http://localhost/api/admin/auth/session', () => HttpResponse.json(session)),
      http.get(read, () => HttpResponse.json({ documents: documents.map(d => ({ ...d, required_document_version: version })) })),
      http.patch(write, patch));
    window.history.replaceState({}, '', '/legal-documents');
    render(<App />);
    await user.click((await screen.findAllByText('Changer la version'))[0]);
    await user.type(screen.getByLabelText('Nouvelle version'), 'draft-version');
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
    if (mode === 'changed') version = 'v2';
    await user.click(await screen.findByRole('button', { name: 'Reprendre la session' }));
    await waitFor(() => expect(document.documentElement).not.toHaveAttribute('data-admin-hidden'));
    if (mode === 'same') {
      expect(screen.getByDisplayValue('private-reference')).toBeVisible();
      version = 'v3';
      await user.click(screen.getByText('Publier la version'));
      expect(await screen.findByText(/brouillon a été supprimé/)).toBeVisible();
    }
    expect(screen.queryByDisplayValue('private-reference')).toBeNull();
    expect(patch).not.toHaveBeenCalled();
  });
});
