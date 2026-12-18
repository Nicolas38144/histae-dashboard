import { useState } from 'react';
import { Alert, Box, Button, Paper, Stack, Typography } from '@mui/material';
import { useOutletContext } from 'react-router-dom';
import type { AdminSession } from '../../api/types';
import { AsyncState } from '../../components/AsyncState';
import { CursorPaginationControls } from '../../components/CursorPaginationControls';
import { useCursorPagination } from '../../hooks/useCursorPagination';
import { t } from '../../i18n/core';
import { domainLabel } from '../../i18n/domain';
import { useLocale } from '../../i18n/useLocale';
import { formatDate, formatDateOnly } from '../../utils/format';
import { legalCapabilities, type HistoryReader, type LegalEvent } from './history';

const labels = {
  publication: 'legal.publication',
  correction: 'legal.correction',
  reservation: 'legal.reservation',
} as const;
const eventKey = (item: LegalEvent) => item.kind + ':' + item.id;

export function LegalHistory() {
  useLocale();
  const { role } = useOutletContext<AdminSession>();
  const [open, setOpen] = useState(false);
  if (role !== 'superadmin') return null;
  return <Paper variant="outlined" sx={{ mt: 2, p: 2 }}>
    <Button aria-expanded={open} onClick={() => setOpen(!open)}>{t('legal.history')}</Button>
    {open && (legalCapabilities.history
      ? <HistoryList load={legalCapabilities.history} />
      : <Alert severity="info">{t('legal.historyUnavailable')}</Alert>)}
  </Paper>;
}

function HistoryList({ load }: { load: HistoryReader }) {
  const page = useCursorPagination(load, eventKey);
  return <Stack spacing={2}>
    <Button sx={{ alignSelf: 'flex-start' }} onClick={page.reload} disabled={page.loading}>{t('common.refresh')}</Button>
    <AsyncState loading={page.loading} error={page.error} onRetry={page.reload} />
    {!page.loading && !page.error && <>
      {!page.items.length && <Typography>{t('legal.historyEmpty')}</Typography>}
      {page.items.map(item => <Box key={eventKey(item)} sx={{ borderTop: 1, borderColor: 'divider', pt: 2, overflowWrap: 'anywhere' }}>
        <Typography fontWeight={700}>{t(labels[item.kind])} {t('common.separator')} {domainLabel(item.document)} {t('common.separator')} {item.version}</Typography>
        {item.kind === 'publication' && <>
          <Typography>{t('legal.previous')} {t('common.separator')} {item.previous ?? t('common.missing')}</Typography>
          <Typography>{t('legal.documentDate')} {t('common.separator')} {formatDateOnly(item.date)}</Typography>
        </>}
        {item.kind === 'correction' && <Typography>{t('legal.previousReview')} {t('common.separator')} {item.previousReference ?? t('common.missing')}</Typography>}
        {item.kind !== 'reservation' && <>
          <Typography>{t(item.kind === 'correction' ? 'legal.changedAt' : 'legal.publishedAt')} {t('common.separator')} {formatDate(item.at)}</Typography>
          <Typography>{t('legal.actor')} {t('common.separator')} {item.actor ?? t('common.missing')}</Typography>
          <Typography>{t('legal.review')} {t('common.separator')} {item.reference ?? t('common.missing')}</Typography>
        </>}
      </Box>)}
      <CursorPaginationControls nextCursor={page.nextCursor} loading={page.loadingMore} error={page.loadMoreError}
        onLoadMore={page.loadMore} onReload={page.reload} />
    </>}
  </Stack>;
}
