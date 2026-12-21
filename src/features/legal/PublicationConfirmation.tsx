import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, FormControlLabel, Stack, TextField } from '@mui/material';
import { validDocumentDate, validReviewReference } from '../../api/legal-documents';
import { t } from '../../i18n/core';

interface Props {
  consent: string | null;
  busy: boolean;
  ready: boolean;
  onDirty?: (dirty: boolean) => void;
  submit: (review: string, date: string) => Promise<void>;
}

export function PublicationConfirmation({ consent, busy, ready, onDirty, submit }: Props) {
  const [reference, setReference] = useState('');
  const [date, setDate] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const review = reference.trim();
  const validReview = validReviewReference(review);
  const valid = ready && validReview && (!date || validDocumentDate(date));
  const mandatory = consent === 'terms_of_service_acceptance' || consent === 'privacy_notice_acknowledgement';
  const dirty = !!reference || !!date || confirmed;
  useEffect(() => {
    onDirty?.(dirty);
    return () => onDirty?.(false);
  }, [dirty, onDirty]);

  return <Stack spacing={2} component="form" onSubmit={event => {
    event.preventDefault();
    if (valid && confirmed && !busy) {
      setConfirmed(false);
      void submit(review, date);
    }
  }}>
    <Alert severity={consent ? 'warning' : 'info'}>
      {t(!consent ? 'editor.info' : mandatory ? 'legal.mandatory' : 'legal.optional')}
    </Alert>
    <TextField type="date" label={t('legal.date')} slotProps={{ inputLabel: { shrink: true } }}
      disabled={busy} value={date} error={!!date && !validDocumentDate(date)}
      onChange={event => { setDate(event.target.value); setConfirmed(false); }} />
    <TextField label={t('legal.review')} required disabled={busy} value={reference}
      helperText={t('legal.reviewHelp')} error={!!reference && !validReview}
      onChange={event => { setReference(event.target.value); setConfirmed(false); }} />
    <FormControlLabel control={<Checkbox checked={confirmed} disabled={!valid || busy}
      onChange={event => setConfirmed(event.target.checked)} />} label={t('editor.confirm')} />
    <Button type="submit" variant="contained" disabled={!valid || !confirmed || busy}>{t('legal.publish')}</Button>
  </Stack>;
}
