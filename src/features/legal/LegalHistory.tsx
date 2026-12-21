import { useMemo } from 'react';
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Link, Stack, Typography } from '@mui/material';
import { useOutletContext } from 'react-router-dom';
import { documentLabels, editionUrl, historyReader, type HistorySection, type LegalCard } from '../../api/legal-documents';
import type { AdminSession } from '../../api/types';
import { AsyncState } from '../../components/AsyncState';
import { CursorPaginationControls } from '../../components/CursorPaginationControls';
import { useCursorPagination } from '../../hooks/useCursorPagination';
import { locales } from '../../i18n/catalogs';
import { t } from '../../i18n/core';
import { useLocale } from '../../i18n/useLocale';
import { formatDate, formatDateOnly } from '../../utils/format';
import { eventKey } from './history';

export function LegalHistory({ card, close }: { card: LegalCard; close: () => void }) {
  useLocale();
  const { role } = useOutletContext<AdminSession>();
  if (role !== 'superadmin') return null;
  return <Dialog open fullWidth maxWidth="md" onClose={close}>
    <DialogTitle>{t('legal.history')} {t('common.separator')} {t(documentLabels[card.slug])}</DialogTitle>
    <DialogContent dividers>
      <Stack spacing={3}>
        <HistoryList card={card} section="editions" title={t('legal.editions')} />
        {card.consent && <>
          <HistoryList card={card} section="publications" title={t('legal.publications')} />
          <HistoryList card={card} section="references" title={t('legal.corrections')} />
          <HistoryList card={card} section="modes" title={t('legal.modes')} />
        </>}
      </Stack>
    </DialogContent>
    <DialogActions><Button onClick={close}>{t('common.close')}</Button></DialogActions>
  </Dialog>;
}

function HistoryList({ card, title, section }: { card: LegalCard; title: string; section: HistorySection }) {
  const load = useMemo(() => historyReader(card.slug, section), [card.slug, section]);
  const page = useCursorPagination(load, eventKey);
  const missing = t('common.missing');
  const separator = t('common.separator');
  return <Stack component="section" aria-label={title} spacing={2} sx={{ overflowWrap: 'anywhere' }}>
    <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
      <Typography component="h2" variant="h6">{title}</Typography>
      <Button onClick={page.reload} disabled={page.loading}>{t('common.refresh')}</Button>
    </Stack>
    <AsyncState loading={page.loading} error={page.error} onRetry={page.reload} />
    {!page.loading && !page.error && <>
      {!page.items.length && <Typography>{t('legal.historyEmpty')}</Typography>}
      {page.items.map(item => <Box key={eventKey(item)} sx={{ borderTop: 1, borderColor: 'divider', pt: 2 }}>
        <Typography fontWeight={700}>{item.document_version}</Typography>
        {'slug' in item && <Stack direction="row" spacing={2}>
          {locales.map(lang => <Link key={lang} href={editionUrl(item.slug, item.document_version, lang)}
            target="_blank" rel="noopener noreferrer">{lang.toUpperCase()}</Link>)}
        </Stack>}
        {'published_at' in item ? (!('slug' in item) || !card.consent) && <>
          {'previous_version' in item && <Typography>{t('legal.previous')} {separator} {item.previous_version ?? missing}</Typography>}
          <Typography>{t('legal.documentDate')} {separator} {formatDateOnly(item.document_date)}</Typography>
          <Typography>{t('legal.publishedAt')} {separator} {item.published_at ? formatDate(item.published_at) : missing}</Typography>
          <Typography>{t('legal.actor')} {separator} {item.published_by ?? missing}</Typography>
        </> : <>
          {'previous_mode' in item ? <>
            <Typography>{t('legal.modeTransition', {
              before: t(item.previous_mode ? 'legal.enabled' : 'legal.disabled'),
              after: t(item.require_explicit ? 'legal.enabled' : 'legal.disabled'),
            })}</Typography>
            <Typography>{t('common.reason')} {separator} {item.reason}</Typography>
          </> : <Typography>{t('legal.previousReview')} {separator} {item.previous_reference ?? missing}</Typography>}
          <Typography>{t('legal.changedAt')} {separator} {formatDate(item.changed_at)}</Typography>
          <Typography>{t('legal.actor')} {separator} {item.changed_by ?? missing}</Typography>
        </>}
        {'review_reference' in item && (!('slug' in item) || !card.consent) && <Typography>{t('legal.review')} {separator} {item.review_reference ?? missing}</Typography>}
      </Box>)}
      <CursorPaginationControls nextCursor={page.nextCursor} loading={page.loadingMore} error={page.loadMoreError}
        onLoadMore={page.loadMore} onReload={page.reload} />
    </>}
  </Stack>;
}
