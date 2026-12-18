import { LegalHistory } from '../features/legal/LegalHistory';
import { useDraftGuard } from '../auth/drafts';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { OpenInNewOutlined, RefreshOutlined } from '@mui/icons-material';
import {
  Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle,
  FormControlLabel, Link, Paper, Stack, TextField, Typography,
} from '@mui/material';
import { errorMessage } from '../api/client';
import { getLegalDocuments, publishDocument, updateReviewReference, validDocumentDate, validReviewReference, type LegalDocument } from '../api/legal-documents';
import type { AdminSession } from '../api/types';
import { AsyncState } from '../components/AsyncState';
import { PageHeader } from '../components/PageHeader';
import { useNotification } from '../components/notification-context';
import { useAsyncData } from '../hooks/useAsyncData';
import { t } from '../i18n/core';
import { domainLabel } from '../i18n/domain';
import { useLocale } from '../i18n/useLocale';
import { formatDateOnly } from '../utils/format';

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

function Catalog() {
  const { data, loading, error, reload } = useAsyncData(getLegalDocuments);
  const [selected, select] = useState<{ doc: LegalDocument; action: 'publish' | 'review' } | null>(null);
  const { showNotification } = useNotification();
  function saved() {
    showNotification(t(selected?.action === 'review' ? 'legal.reviewSuccess' : 'legal.success'), 'success');
    select(null);
    reload();
  }
  return (
    <>
      <PageHeader title={t('legal.title')} description={t('legal.description')}
        actions={<Button startIcon={<RefreshOutlined />} disabled={loading} onClick={reload}>{t('common.refresh')}</Button>} />
      <AsyncState loading={loading} error={error} onRetry={reload} />
      {!loading && !error && data?.some(doc => doc.required_document_version === null) && (
        <Alert severity="warning" sx={{ mb: 2 }}>{t('legal.setup')}</Alert>
      )}
      {!loading && !error && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
          {data?.map(doc => (
            <Paper component="article" variant="outlined" key={doc.consent_type} sx={{ p: 2.5, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Typography component="h2" variant="h6" fontWeight={700}>{domainLabel(doc.consent_type)}</Typography>
              <Box sx={{ mt: 'auto', overflowWrap: 'anywhere' }}>
                <Typography>{currentVersion(doc)}</Typography>
                {doc.document_date && <Typography color="text.secondary">{formatDateOnly(doc.document_date)}</Typography>}
                <Typography color="text.secondary">{t('legal.strict')} {t('common.separator')} {t(doc.require_explicit === undefined
                  ? 'legal.unknown' : doc.require_explicit ? 'legal.enabled' : 'legal.disabled')}</Typography>
                {doc.review_reference && <Typography color="text.secondary">
                  {t('legal.currentReview', { reference: doc.review_reference })}
                </Typography>}
              </Box>
              <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1 }}>
                <Link href={doc.document_url} target="_blank" rel="noopener noreferrer" underline="hover">
                  {t('legal.open', { language: doc.document_language.toUpperCase() })} <OpenInNewOutlined sx={{ fontSize: 16, verticalAlign: 'middle' }} />
                </Link>
                {doc.required_document_version !== null && (
                  <Button onClick={() => select({ doc, action: 'review' })}>{t('legal.editReview')}</Button>
                )}
                <Button variant="outlined" onClick={() => select({ doc, action: 'publish' })}>{t(doc.required_document_version === null ? 'legal.initialize' : 'legal.change')}</Button>
              </Stack>
            </Paper>
          ))}
        </Box>
      )}
      <LegalHistory />
      {selected?.action === 'publish' && <PublishDialog doc={selected.doc} close={() => select(null)} saved={saved} />}
      {selected?.action === 'review' && <ReviewDialog doc={selected.doc} close={() => select(null)} saved={saved} />}
    </>
  );
}

interface DialogProps {
  doc: LegalDocument;
  close: () => void;
  saved: () => void;
}

function useEditionGuard(doc: LegalDocument) {
  return useDraftGuard(true, async () => {
    const current = (await getLegalDocuments()).find(row => row.consent_type === doc.consent_type);
    return current?.required_document_version === doc.required_document_version
      && current.require_explicit === doc.require_explicit
      && current.review_reference === doc.review_reference && current.document_date === doc.document_date
      && current.document_url === doc.document_url && current.document_language === doc.document_language;
  });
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

function PublishDialog({ doc, close, saved }: DialogProps) {
  const [draft, setDraft] = useState('');
  const [date, setDate] = useState('');
  const [reference, setReference] = useState('');
  const review = reference.trim();
  const validReview = validReviewReference(review);
  const [confirmed, setConfirmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const version = draft.trim();
  const unchanged = version === doc.required_document_version;
  const validVersion = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(version) && !unchanged;
  const valid = validReview && validVersion && (!date || validDocumentDate(date));
  const mandatory = doc.consent_type === 'terms_of_service_acceptance' || doc.consent_type === 'privacy_notice_acknowledgement';

  const validate = useEditionGuard(doc);
  async function submit() {
    if (!confirmed || !valid || saving) return;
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

  return (
    <Dialog open fullWidth maxWidth="sm" onClose={saving ? undefined : close}>
      <DialogTitle>{domainLabel(doc.consent_type)}</DialogTitle>
      <DialogContent>
        <Stack component="form" id="publish-version" spacing={2} sx={{ pt: 1 }}
          onSubmit={event => { event.preventDefault(); void submit(); }}>
          <Typography sx={{ overflowWrap: 'anywhere' }}>{currentVersion(doc)}</Typography>
          <Alert severity="warning">{t(mandatory ? 'legal.mandatory' : 'legal.optional')}</Alert>
          <TextField autoFocus label={t('legal.next')} disabled={saving} value={draft}
            onChange={event => { setDraft(event.target.value); setConfirmed(false); setFailure(null); }}
            error={!!draft && !validVersion}
            helperText={t(unchanged ? 'legal.unchanged' : 'legal.format')} />
          <TextField type="date" label={t('legal.date')} slotProps={{ inputLabel: { shrink: true } }}
            disabled={saving} value={date} error={!!date && !validDocumentDate(date)}
            onChange={event => { setDate(event.target.value); setConfirmed(false); }} />
          <TextField label={t('legal.review')} required disabled={saving} value={reference}
            helperText={t('legal.reviewHelp')} error={!!reference && !validReview}
            onChange={event => { setReference(event.target.value); setConfirmed(false); setFailure(null); }} />
          <FormControlLabel control={<Checkbox checked={confirmed} disabled={!valid || saving}
            onChange={event => setConfirmed(event.target.checked)} />} label={t('legal.confirm')} />
          {failure != null && <Alert severity="error">{errorMessage(failure)}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={saving} onClick={close}>{t('common.cancel')}</Button>
        <Button type="submit" form="publish-version" variant="contained" disabled={!valid || !confirmed || saving}>{t('legal.publish')}</Button>
      </DialogActions>
    </Dialog>
  );
}
