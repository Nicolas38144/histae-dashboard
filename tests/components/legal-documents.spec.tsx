import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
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
    await user.click(within(cards[0]).getByRole('button'));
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
    await user.click(within((await screen.findAllByRole('article'))[3]).getByRole('button'));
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
