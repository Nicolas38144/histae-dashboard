import { useState } from 'react';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import { useOutletContext } from 'react-router-dom';
import { getPublications, getReferenceChanges } from '../../api/legal-documents';
import type { AdminSession } from '../../api/types';
import { AsyncState } from '../../components/AsyncState';
import { CursorPaginationControls } from '../../components/CursorPaginationControls';
import { useCursorPagination } from '../../hooks/useCursorPagination';
import { t } from '../../i18n/core';
import { domainLabel } from '../../i18n/domain';
import { useLocale } from '../../i18n/useLocale';
import { formatDate, formatDateOnly } from '../../utils/format';
import { eventKey, type HistoryReader } from './history';

export function LegalHistory({ revision }: { revision: number }) {
  useLocale();
  const { role } = useOutletContext<AdminSession>();
  const [open, setOpen] = useState(false);
  if (role !== 'superadmin') return null;
  return <Paper variant="outlined" sx={{ mt: 2, p: 2 }}>
    <Button aria-expanded={open} onClick={() => setOpen(!open)}>{t('legal.history')}</Button>
    {open && <Stack key={revision} spacing={3} sx={{ mt: 2 }}>
      <HistoryList title={t('legal.publications')} load={getPublications} />
      <HistoryList title={t('legal.corrections')} load={getReferenceChanges} />
    </Stack>}
  </Paper>;
}

function HistoryList({ title, load }: { title: string; load: HistoryReader }) {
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
        <Typography fontWeight={700}>{domainLabel(item.consent_type)} {separator} {item.document_version}</Typography>
        {'published_at' in item ? <>
          <Typography>{t('legal.previous')} {separator} {item.previous_version ?? missing}</Typography>
          <Typography>{t('legal.documentDate')} {separator} {formatDateOnly(item.document_date)}</Typography>
          <Typography>{t('legal.publishedAt')} {separator} {formatDate(item.published_at)}</Typography>
          <Typography>{t('legal.actor')} {separator} {item.published_by ?? missing}</Typography>
        </> : <>
          <Typography>{t('legal.previousReview')} {separator} {item.previous_reference ?? missing}</Typography>
          <Typography>{t('legal.changedAt')} {separator} {formatDate(item.changed_at)}</Typography>
          <Typography>{t('legal.actor')} {separator} {item.changed_by ?? missing}</Typography>
        </>}
        <Typography>{t('legal.review')} {separator} {item.review_reference ?? missing}</Typography>
      </Box>)}
      <CursorPaginationControls nextCursor={page.nextCursor} loading={page.loadingMore} error={page.loadMoreError}
        onLoadMore={page.loadMore} onReload={page.reload} />
    </>}
  </Stack>;
}
