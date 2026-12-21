import { useCallback, useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { errorMessage } from '../../api/client';
import { changeContent, getEditor, type DocumentSlug, type Editor, type Edit } from '../../api/legal-content';
import { documentLabels } from '../../api/legal-documents';
import { useDraftGuard } from '../../auth/drafts';
import { AsyncState } from '../../components/AsyncState';
import { useNotification } from '../../components/notification-context';
import { useAsyncData } from '../../hooks/useAsyncData';
import { locales, type Locale } from '../../i18n/catalogs';
import { t } from '../../i18n/core';
import { useLocale } from '../../i18n/useLocale';
import { PublicationConfirmation } from './PublicationConfirmation';

interface Actions { slug: DocumentSlug; close: () => void; saved: () => void }

export default function ContentEditor({ slug, close, saved }: Actions) {
  const [locked, setLocked] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const canLeave = () => !unsaved || window.confirm(t('editor.unsaved'));
  const dismiss = () => { if (!locked && canLeave()) close(); };
  const load = useCallback(() => getEditor(slug), [slug]);
  const { data, loading, error, reload } = useAsyncData(load);
  return <Dialog open fullWidth maxWidth="lg" onClose={dismiss}>
    <DialogTitle>{t(documentLabels[slug])}</DialogTitle>
    <DialogContent>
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
  const [checking, setChecking] = useState(!!draft?.in_review);
  const [confirmationDirty, setConfirmationDirty] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [compare, setCompare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const { showNotification } = useNotification();
  const stale = draft && draft.base_version !== editor.active_version;
  const changed = locales.some(l => texts[l] !== published[l]);
  const dirty = locales.some(l => texts[l] !== (draft?.translations ?? published)[l]);
  const hasChanges = dirty || confirmationDirty;
  useEffect(() => {
    onDirty(hasChanges);
    return () => onDirty(false);
  }, [hasChanges, onDirty]);
  const reviewed = draft?.in_review && !dirty && !stale;
  const review = checking && reviewed;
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
    <Typography sx={{ overflowWrap: 'anywhere' }}>
      {editor.active_version ? t('legal.current', { version: editor.active_version }) : t('legal.unpublished')}
    </Typography>
    {stale && <Alert severity="warning">{t('editor.stale')}</Alert>}
    <Tabs value={language} onChange={(_, value: Locale) => setLanguage(value)} variant="scrollable">
      {locales.map(l => <Tab key={l} value={l} label={l.toUpperCase()} />)}
    </Tabs>
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
      <TextField fullWidth multiline minRows={12} maxRows={20} label={t('editor.source')}
        value={texts[language]} disabled={busy || !!stale} slotProps={{ input: { readOnly: !!review } }} helperText={t('editor.help')}
        onChange={event => {
          setTexts({ ...texts, [language]: event.target.value });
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
    {review ? <>
      <Button disabled={busy} onClick={() => {
        if (!confirmationDirty || window.confirm(t('editor.unsaved'))) setChecking(false);
      }}>{t('legal.backToEdit')}</Button>
      <PublicationConfirmation consent={editor.consent_type} busy={busy} ready={ready} onDirty={setConfirmationDirty}
        submit={(reference, date) => submit({ action: 'publish', review_reference: reference, document_date: date || null })} />
    </> : <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
      <Button disabled={busy || !dirty || tooLarge || !!stale}
        onClick={() => void submit({ action: 'save', translations: texts })}>{t('editor.save')}</Button>
      <Button variant="contained" disabled={busy || !ready || !!stale}
        onClick={() => {
          setCompare(false);
          if (reviewed) setChecking(true);
          else void submit({ action: 'review', translations: texts });
        }}>{t('editor.review')}</Button>
      {draft && <Button color="error" disabled={busy}
        onClick={() => discard ? void submit({ action: 'discard' }) : setDiscard(true)}>
        {t(discard ? 'editor.confirmDiscard' : 'editor.discard')}
      </Button>}
    </Stack>}
  </Stack>;
}
