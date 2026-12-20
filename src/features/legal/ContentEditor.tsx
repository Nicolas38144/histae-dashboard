import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  Link, MenuItem, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { errorMessage } from '../../api/client';
import { changeContent, getEditor, slugs, type DocumentSlug, type Editor, type Edit } from '../../api/legal-content';
import { validDocumentDate, validReviewReference } from '../../api/legal-documents';
import { useDraftGuard } from '../../auth/drafts';
import { AsyncState } from '../../components/AsyncState';
import { useNotification } from '../../components/notification-context';
import { useAsyncData } from '../../hooks/useAsyncData';
import { locales, type Locale, type MessageKey } from '../../i18n/catalogs';
import { t } from '../../i18n/core';
import { useLocale } from '../../i18n/useLocale';

const documentLabels = {
  'terms-of-use': 'editor.terms-of-use',
  'privacy-policy': 'editor.privacy-policy',
  'sensitive-data-consent': 'editor.sensitive-data-consent',
  'location-consent': 'editor.location-consent',
  'acceptable-use-policy': 'editor.acceptable-use-policy',
  'law-enforcement-policy': 'editor.law-enforcement-policy',
} satisfies Record<DocumentSlug, MessageKey>;

interface Actions { close: () => void; saved: () => void }

export default function ContentEditor({ close, saved }: Actions) {
  const [slug, setSlug] = useState<DocumentSlug>('terms-of-use');
  const [locked, setLocked] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const canLeave = () => !unsaved || window.confirm(t('editor.unsaved'));
  const dismiss = () => { if (!locked && canLeave()) close(); };
  const load = useCallback(() => getEditor(slug), [slug]);
  const { data, loading, error, reload } = useAsyncData(load);
  return <Dialog open fullWidth maxWidth="lg" onClose={dismiss}>
    <DialogTitle>{t('editor.title')}</DialogTitle>
    <DialogContent>
      <TextField select fullWidth sx={{ my: 2 }} label={t('editor.document')} value={slug} disabled={locked}
        onChange={event => { if (canLeave()) setSlug(event.target.value as DocumentSlug); }}>
        {slugs.map(id => <MenuItem key={id} value={id}>{t(documentLabels[id])}</MenuItem>)}
      </TextField>
      <AsyncState loading={loading} error={error} onRetry={reload} />
      {data && data.slug === slug && !loading && !error &&
        <Form editor={data} onDirty={setUnsaved} lock={setLocked} saved={saved} reload={reload} />}
    </DialogContent>
    <DialogActions><Button disabled={locked} onClick={dismiss}>{t('common.close')}</Button></DialogActions>
  </Dialog>;
}

function Form({ editor, lock, saved, reload, onDirty }: {
  onDirty: (unsaved: boolean) => void;
  editor: Editor; lock: (busy: boolean) => void; saved: () => void; reload: () => void;
}) {
  const locale = useLocale();
  const [language, setLanguage] = useState<Locale>(locale);
  const { draft, translations: published } = editor;
  const [texts, setTexts] = useState(draft?.translations ?? published);
  const [reference, setReference] = useState('');
  const [date, setDate] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const { showNotification } = useNotification();
  const stale = draft && draft.base_version !== editor.active_version;
  const changed = locales.some(l => texts[l] !== published[l]);
  const dirty = locales.some(l => texts[l] !== (draft?.translations ?? published)[l]);
  const hasChanges = dirty || !!reference || !!date;
  useEffect(() => {
    onDirty(hasChanges);
    return () => onDirty(false);
  }, [hasChanges, onDirty]);
  const review = draft?.in_review && !dirty && !stale;
  const tooLarge = locales.some(l => new TextEncoder().encode(texts[l]).length > 65536);
  const ready = changed && !tooLarge && locales.every(l => /^# \S/.test(texts[l]));
  const validate = useDraftGuard(true, async () => {
    const current = await getEditor(editor.slug);
    return current.active_version === editor.active_version && current.draft?.revision === draft?.revision;
  }, { alwaysCheck: true });

  async function submit(change: Edit) {
    if (busy) return;
    lock(true);
    setBusy(true);
    setFailure(null);
    try {
      await validate();
      await changeContent(editor, change);
      if (change.action === 'publish') saved();
      else {
        showNotification(t('editor.saved'), 'success');
        reload();
      }
    } catch (reason) {
      setFailure(reason);
    } finally {
      lock(false);
      setBusy(false);
    }
  }

  return <Stack spacing={2}>
    <Typography sx={{ overflowWrap: 'anywhere' }}>{t('legal.current', { version: editor.content_version })}</Typography>
    {stale && <Alert severity="warning">{t('editor.stale')}</Alert>}
    <Tabs value={language} onChange={(_, value: Locale) => setLanguage(value)} variant="scrollable">
      {locales.map(l => <Tab key={l} value={l} label={l.toUpperCase()} />)}
    </Tabs>
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
      <TextField fullWidth multiline minRows={12} maxRows={20} label={t('editor.source')}
        value={texts[language]} disabled={busy || !!stale} helperText={t('editor.help')}
        onChange={event => {
          setTexts({ ...texts, [language]: event.target.value });
          setConfirmed(false);
          setDiscard(false);
        }} />
      <Box sx={{ width: '100%', maxHeight: 480, overflow: 'auto', overflowWrap: 'anywhere', px: 2, border: 1, borderColor: 'divider' }}>
        <FormControlLabel control={<Checkbox checked={compare} onChange={(_, checked) => setCompare(checked)} />}
          label={t('editor.compare')} />
        <Markdown skipHtml remarkPlugins={[remarkGfm]} disallowedElements={['img']}
          components={{ a: ({ children }) => <span>{children}</span> }}>{compare ? published[language] : texts[language]}</Markdown>
      </Box>
    </Stack>
    {tooLarge && <Alert severity="error">{t('editor.help')}</Alert>}
    {failure != null && <Alert severity="error">{errorMessage(failure)}</Alert>}
    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
      <Button disabled={busy || !dirty || tooLarge || !!stale}
        onClick={() => void submit({ action: 'save', translations: texts })}>{t('editor.save')}</Button>
      <Button variant="outlined" disabled={busy || !ready || !!review || !!stale}
        onClick={() => void submit({ action: 'review', translations: texts })}>{t('editor.review')}</Button>
      {draft && <Button color="error" disabled={busy}
        onClick={() => discard ? void submit({ action: 'discard' }) : setDiscard(true)}>
        {t(discard ? 'editor.confirmDiscard' : 'editor.discard')}
      </Button>}
    </Stack>
    {review && <>
      <Alert severity="warning">{t(editor.consent_type ? 'editor.impact' : 'editor.info')}</Alert>
      <TextField label={t('legal.review')} value={reference} disabled={busy} required
        onChange={event => { setReference(event.target.value); setConfirmed(false); }} />
      <TextField type="date" label={t('legal.date')} slotProps={{ inputLabel: { shrink: true } }}
        value={date} disabled={busy} onChange={event => { setDate(event.target.value); setConfirmed(false); }} />
      <FormControlLabel label={t('editor.confirm')}
        control={<Checkbox checked={confirmed} disabled={busy} onChange={(_, checked) => setConfirmed(checked)} />} />
      <Button variant="contained" disabled={busy || !confirmed || !validReviewReference(reference.trim())
          || (!!date && !validDocumentDate(date))}
        onClick={() => void submit({ action: 'publish', review_reference: reference.trim(), document_date: date || null })}>
        {t('legal.publish')}
      </Button>
    </>}
    <Typography variant="subtitle2">{t('legal.history')}</Typography>
    {editor.history.map(item => <Link key={item.version} target="_blank" rel="noopener noreferrer"
      href={new URL(`/${language}/legal/${editor.slug}/${item.version}/`, 'https://www.histae.com').href}
      sx={{ overflowWrap: 'anywhere' }}>{item.version}</Link>)}
  </Stack>;
}
