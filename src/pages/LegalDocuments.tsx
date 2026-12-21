import { PublicationConfirmation } from '../features/legal/PublicationConfirmation';
import { LegalHistory } from '../features/legal/LegalHistory';
import { useDraftGuard } from '../auth/drafts';
import { lazy, Suspense, useState } from 'react';
import { isAxiosError } from 'axios';
import { useOutletContext } from 'react-router-dom';
import { MoreVert, OpenInNewOutlined, RefreshOutlined } from '@mui/icons-material';
import {
  Alert, Box, Button, Checkbox, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, IconButton, Link, Menu, MenuItem, Paper, Stack, TextField, Typography,
} from '@mui/material';
import { errorMessage } from '../api/client';
import {
  changeExplicitMode, getLegalDocuments, publishDocument, updateReviewReference,
  documentLabels, editionUrl, getLegalCatalog, validModeReason, validReviewReference,
  type LegalCard, type LegalDocument,
} from '../api/legal-documents';
import type { AdminSession } from '../api/types';
import { AsyncState } from '../components/AsyncState';
import { PageHeader } from '../components/PageHeader';
import { useNotification } from '../components/notification-context';
import { useAsyncData } from '../hooks/useAsyncData';
import { t } from '../i18n/core';
import { domainLabel } from '../i18n/domain';
import { useLocale } from '../i18n/useLocale';
import { locales } from '../i18n/catalogs';
import { formatDate, formatDateOnly } from '../utils/format';

const ContentEditor = lazy(() => import('../features/legal/ContentEditor'));

export default function LegalDocuments() {
  useLocale();
  const session = useOutletContext<AdminSession>();
  return session.role === 'superadmin'
    ? <Catalog />
    : <Alert severity="error">{t('legal.restricted')}</Alert>;
}

function currentVersion(doc: LegalDocument) {
  return doc.required_document_version === null
    ? t('legal.unpublished')
    : t('legal.current', { version: doc.required_document_version });
}

type Action = { doc: LegalDocument; action: 'review' | 'mode' }
  | { doc: LegalDocument; action: 'publish'; versions: string[] }
  | { card: LegalCard; action: 'edit' | 'history' };

function Catalog() {
  const { data, loading, error, reload } = useAsyncData(getLegalCatalog);
  const [selected, select] = useState<Action | null>(null);
  const [conflict, setConflict] = useState(false);
  const { showNotification } = useNotification();
  function close() { select(null); }
  function saved() {
    showNotification(t(selected?.action === 'mode' ? 'legal.modeSuccess'
      : selected?.action === 'review' ? 'legal.reviewSuccess' : 'legal.success'), 'success');
    close();
    reload();
  }
  function reconfirm() {
    close();
    setConflict(true);
    reload();
  }
  return (
    <>
      <PageHeader title={t('legal.title')} description={t('legal.description')}
        actions={<Button startIcon={<RefreshOutlined />} disabled={loading} onClick={reload}>{t('common.refresh')}</Button>} />
      {conflict && <Alert severity="warning" onClose={() => setConflict(false)} sx={{ mb: 2 }}>{t('legal.modeConflict')}</Alert>}
      <AsyncState loading={loading} error={error} onRetry={reload} />
      {!loading && !error && data?.some(card => card.active_version === null) && (
        <Alert severity="warning" sx={{ mb: 2 }}>{t('legal.setup')}</Alert>
      )}
      {!loading && !error && data && [true, false].map(consents => (
        <Box component="section" key={String(consents)} sx={{ mb: 3 }}>
          <Typography component="h2" variant="h6" fontWeight={700} sx={{ mb: 1.5 }}>
            {t(consents ? 'legal.decisions' : 'legal.policies')}
          </Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
            {data.filter(card => !!card.consent === consents).map(card =>
              <DocumentCard key={card.slug} card={card} select={action => { setConflict(false); select(action); }} />)}
          </Box>
        </Box>
      ))}
      {selected?.action === 'edit' && <Suspense fallback={<AsyncState error={null} loading />}>
        <ContentEditor slug={selected.card.slug} close={() => { close(); reload(); }} saved={saved} />
      </Suspense>}
      {selected?.action === 'history' && <LegalHistory card={selected.card} close={close} />}
      {selected?.action === 'mode' && <ModeDialog doc={selected.doc} close={close} saved={saved} reconfirm={reconfirm} />}
      {selected?.action === 'publish' && <PublishDialog doc={selected.doc} versions={selected.versions} close={close} saved={saved} />}
      {selected?.action === 'review' && <ReviewDialog doc={selected.doc} close={close} saved={saved} />}
    </>
  );
}

const draftLabels = {
  none: 'legal.noDraft', saved: 'legal.savedDraft', review: 'legal.reviewDraft', stale: 'legal.staleDraft',
} as const;

function DocumentCard({ card, select }: { card: LegalCard; select: (action: Action) => void }) {
  const locale = useLocale();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const doc = card.consent;
  const title = t(documentLabels[card.slug]);
  const published = doc?.required_document_version ? doc : undefined;
  const link = published?.document_url ?? editionUrl(card.slug, card.content_version, locale);
  const language = published?.document_language ?? locale;
  function open(action: Action) {
    setAnchor(null);
    select(action);
  }
  return <Paper component="article" variant="outlined" sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
    <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
      <Typography component="h3" variant="h6" fontWeight={700}>{title}</Typography>
      {doc && (card.active_version || card.publishable_versions.length > 0) && <>
        <IconButton aria-label={t('legal.advanced')} aria-haspopup="menu" aria-expanded={!!anchor}
          onClick={event => setAnchor(event.currentTarget)}><MoreVert /></IconButton>
        <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
          {card.active_version && <MenuItem onClick={() => open({ doc, action: 'review' })}>{t('legal.editReview')}</MenuItem>}
          {card.active_version && <MenuItem onClick={() => open({ doc, action: 'mode' })}>{t('legal.editMode')}</MenuItem>}
          {card.publishable_versions.length > 0 && <MenuItem
            onClick={() => open({ doc, action: 'publish', versions: card.publishable_versions })}>
            {t(card.active_version ? 'legal.change' : 'legal.initialize')}
          </MenuItem>}
        </Menu>
      </>}
    </Stack>
    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
      <Chip size="small" variant="outlined" label={t(draftLabels[card.draft_status])}
        color={card.draft_status === 'stale' ? 'warning' : card.draft_status === 'none' ? 'default' : 'primary'} />
      {card.verified && <Chip size="small" variant="outlined" color="success" label={t('legal.verified')} />}
      <Chip size="small" variant="outlined" label={locales.join(' · ').toUpperCase()} />
    </Stack>
    <Box sx={{ overflowWrap: 'anywhere' }}>
      <Typography>{card.active_version ? t('legal.current', { version: card.active_version }) : t('legal.unpublished')}</Typography>
      {card.active_version && !card.verified && <Typography color="text.secondary">{t('legal.historicalUnverified')}</Typography>}
      {card.published_at && <Typography color="text.secondary">{t('legal.publishedAt')} {t('common.separator')} {formatDate(card.published_at)}</Typography>}
      {card.document_date && <Typography color="text.secondary">{t('legal.documentDate')} {t('common.separator')} {formatDateOnly(card.document_date)}</Typography>}
      {doc && card.active_version && <Typography color="text.secondary">
        {t('legal.strict')} {t('common.separator')} {t(doc.require_explicit ? 'legal.enabled' : 'legal.disabled')}
      </Typography>}
      {doc?.review_reference && <Typography color="text.secondary">{t('legal.currentReview', { reference: doc.review_reference })}</Typography>}
    </Box>
    <Stack direction="row" sx={{ mt: 'auto', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
      <Link href={link} target="_blank" rel="noopener noreferrer" underline="hover" sx={{ mr: 'auto' }}>
        {t('legal.open', { language: language.toUpperCase() })} <OpenInNewOutlined sx={{ fontSize: 16, verticalAlign: 'middle' }} />
      </Link>
      <Button onClick={() => open({ card, action: 'history' })}>{t('legal.history')}</Button>
      <Button variant="outlined" onClick={() => open({ card, action: 'edit' })}>{t('legal.edit')}</Button>
    </Stack>
  </Paper>;
}

interface DialogProps {
  doc: LegalDocument;
  close: () => void;
  saved: () => void;
}

function useEditionGuard(doc: LegalDocument, alwaysCheck = false) {
  return useDraftGuard(true, async () => {
    const current = (await getLegalDocuments()).find(row => row.consent_type === doc.consent_type);
    return current?.required_document_version === doc.required_document_version
      && JSON.stringify(current.editions) === JSON.stringify(doc.editions)
      && current.require_explicit === doc.require_explicit
      && current.review_reference === doc.review_reference && current.document_date === doc.document_date
      && current.document_url === doc.document_url && current.document_language === doc.document_language;
  }, { alwaysCheck });
}

function ModeDialog({ doc, close, saved, reconfirm }: DialogProps & { reconfirm: () => void }) {
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const validate = useEditionGuard(doc, true);
  const disabling = doc.require_explicit;
  const valid = validModeReason(reason);
  const needsLogin = isAxiosError(failure) && failure.response?.data?.error?.code === 'admin_reauthentication_required';
  const disabled = !valid || saving || needsLogin || (disabling && !confirmed);
  const action = t(disabling ? 'legal.disableMode' : 'legal.enableMode');
  async function submit() {
    if (disabled) return;
    setSaving(true);
    setFailure(null);
    try {
      await validate();
      await changeExplicitMode(doc, reason, confirmed);
      saved();
    } catch (error) {
      if (isAxiosError(error) && error.response?.status === 409) {
        reconfirm();
        return;
      }
      setConfirmed(false);
      setFailure(error);
      setSaving(false);
    }
  }
  return <Dialog open fullWidth maxWidth="sm" onClose={saving ? undefined : close} aria-labelledby="mode-title">
    <DialogTitle id="mode-title">{action}</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        <Typography fontWeight={600}>{domainLabel(doc.consent_type)}</Typography>
        <Typography>{currentVersion(doc)}</Typography>
        <Alert severity={disabling ? 'warning' : 'info'}>{t(disabling ? 'legal.disableInfo' : 'legal.enableInfo')}</Alert>
        <TextField autoFocus required multiline minRows={2} label={t('common.requiredReason')} value={reason}
          helperText={t('legal.modeReason')} error={!!reason && !valid} disabled={saving || needsLogin}
          onChange={event => { setReason(event.target.value); setConfirmed(false); setFailure(null); }} />
        {disabling && <FormControlLabel label={t('legal.confirmDisable')} control={
          <Checkbox checked={confirmed} disabled={!valid || saving || needsLogin} onChange={event => setConfirmed(event.target.checked)} />
        } />}
        {failure != null && <Alert severity="error">
          {errorMessage(failure)}
          {needsLogin && <Box><Link href="/login">{t('login.signInWithAPasskey')}</Link></Box>}
        </Alert>}
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button disabled={saving} onClick={close}>{t('common.cancel')}</Button>
      <Button variant="contained" color={disabling ? 'error' : 'primary'} disabled={disabled} onClick={submit}>{action}</Button>
    </DialogActions>
  </Dialog>;
}

function ReviewDialog({ doc, close, saved }: DialogProps) {
  const [draft, setDraft] = useState(doc.review_reference ?? '');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const reference = draft.trim();
  const valid = validReviewReference(reference);
  const disabled = !valid || reference === doc.review_reference || saving;

  const validate = useEditionGuard(doc);
  async function submit() {
    if (disabled) return;
    setSaving(true);
    setFailure(null);
    try {
      await validate();
      await updateReviewReference(doc, reference);
      saved();
    } catch (reason) {
      setFailure(reason);
      setSaving(false);
    }
  }

  return (
    <Dialog open fullWidth maxWidth="sm" onClose={saving ? undefined : close} aria-labelledby="edit-review-title">
      <DialogTitle id="edit-review-title">{t('legal.editReview')}</DialogTitle>
      <DialogContent>
        <Stack component="form" id="edit-review" spacing={2} sx={{ pt: 1 }}
          onSubmit={event => { event.preventDefault(); void submit(); }}>
          <Typography fontWeight={600}>{domainLabel(doc.consent_type)}</Typography>
          <Typography>{currentVersion(doc)}</Typography>
          <Alert severity="info">{t('legal.reviewInfo')}</Alert>
          <TextField autoFocus label={t('legal.review')} required disabled={saving} value={draft}
            helperText={t('legal.reviewHelp')} error={!!draft && !valid}
            onChange={event => { setDraft(event.target.value); setFailure(null); }} />
          {failure != null && <Alert severity="error">{errorMessage(failure)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={saving} onClick={close}>{t('common.cancel')}</Button>
        <Button type="submit" form="edit-review" variant="contained" disabled={disabled}>{t('common.save')}</Button>
      </DialogActions>
    </Dialog>
  );
}

function PublishDialog({ doc, versions, close, saved }: DialogProps & { versions: string[] }) {
  const [version, setVersion] = useState('');
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const choices = doc.editions?.filter(e => versions.includes(e.version)) ?? [];
  const selected = choices.find(e => e.version === version);
  const validate = useEditionGuard(doc);
  async function submit(review: string, date: string) {
    if (!selected || saving) return;
    setSaving(true);
    setFailure(null);
    try {
      await validate();
      await publishDocument(doc, version, date, review);
      saved();
    } catch (reason) {
      setFailure(reason);
      setSaving(false);
    }
  }
  return <Dialog open fullWidth maxWidth="sm" onClose={saving ? undefined : close}>
    <DialogTitle>{domainLabel(doc.consent_type)}</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        <Typography sx={{ overflowWrap: 'anywhere' }}>{currentVersion(doc)}</Typography>
        {choices.map(edition =>
          <Button key={edition.version} aria-pressed={version === edition.version}
            variant={version === edition.version ? 'contained' : 'outlined'}
            disabled={saving} sx={{ overflowWrap: 'anywhere', textTransform: 'none' }}
            onClick={() => { setVersion(edition.version); setFailure(null); }}>{edition.version}</Button>)}
        {!choices.length && <Alert severity="error">{t('legal.archiveUnavailable')}</Alert>}
        {selected?.translations.map(item =>
          <Box key={item.language} sx={{ overflowWrap: 'anywhere' }}>
            <Link href={item.url} target="_blank" rel="noopener noreferrer">{t('legal.translationLink', { language: item.language.toUpperCase(), url: item.url })}</Link>
            <Typography variant="body2">{t('legal.sha256', { digest: item.sha256 })}</Typography>
          </Box>)}
        <PublicationConfirmation key={version} consent={doc.consent_type} ready={!!selected}
          busy={saving} submit={submit} />
        {failure != null && <Alert severity="error">{errorMessage(failure)}</Alert>}
      </Stack>
    </DialogContent>
    <DialogActions><Button disabled={saving} onClick={close}>{t('common.cancel')}</Button></DialogActions>
  </Dialog>;
}
