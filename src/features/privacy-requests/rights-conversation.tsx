import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, TextField, Typography } from '@mui/material';
import { useCallback, useState } from 'react';
import { getExportGrant, getRightsMessages, grantExport, sendRightsMessage, type RightsMessage } from '../../api/casework';
import type { AdminSession, DataSubjectRequest } from '../../api/types';
import { AsyncState } from '../../components/AsyncState';
import { ConfirmActionDialog } from '../../components/ConfirmActionDialog';
import { CursorPaginationControls } from '../../components/CursorPaginationControls';
import { PrivacyRequestMessage } from '../../components/PrivacyRequestMessage';
import { useNotification } from '../../components/notification-context';
import { useAsyncData } from '../../hooks/useAsyncData';
import { useCursorPagination } from '../../hooks/useCursorPagination';
import { t } from '../../i18n/core';
import { useLocale } from '../../i18n/useLocale';
import { formatDate } from '../../utils/format';
import { prependUniqueBy } from '../../utils/pagination';
import { validateCaseReply } from '../casework/reply';
import { useDraftGuard } from '../../auth/drafts';
import { useCaseworkAction } from '../casework/use-casework-action';
import { canReplyToPrivacyRequest } from './actions';

const messageKey = (message: RightsMessage) => message.id;

type RightsConversationProps = {
  request: DataSubjectRequest;
  accountDeleted: boolean;
  onClose: () => void;
  onReply: () => void;
};

export function RightsConversation({ role, ...props }: RightsConversationProps & { role: AdminSession['role'] }) {
  useLocale();
  const [reason, setReason] = useState('');
  const [accessReason, setAccessReason] = useState<string>();
  const trimmedReason = reason.trim();
  const validReason = [...trimmedReason].length >= 3 && validateCaseReply(trimmedReason) === null;

  if (role === 'superadmin' || accessReason) return <RightsThread {...props} reason={accessReason} />;

  return <ConfirmActionDialog
    open
    title={t('userMatches.justifyAccessToTheConversation')}
    description={t('userMatches.viewingIsRecordedInTheAccessLog')}
    confirmLabel={t('userMatches.openConversation')}
    value={reason}
    onValueChange={setReason}
    valueLabel={t('common.requiredReason')}
    valueHelperText={t('privacyRequests.exchangeAccessReasonRange')}
    confirmDisabled={!validReason}
    onCancel={props.onClose}
    onConfirm={() => { if (validReason) setAccessReason(trimmedReason); }}
  />;
}

function RightsThread({ request, accountDeleted, onClose, onReply, reason }: RightsConversationProps & { reason?: string }) {
  useLocale();
  const [draft, setDraft] = useState('');
  const [threadClosed, setThreadClosed] = useState(false);
  const { saving, run } = useCaseworkAction();
  const load = useCallback(async (before: string | undefined, signal: AbortSignal) => {
    const page = await getRightsMessages(request.id, { before, reason, signal });
    if (!signal.aborted && (page.status === 'completed' || page.status === 'rejected')) setThreadClosed(true);
    return { items: [...page.messages].reverse(), nextCursor: page.next_cursor };
  }, [request.id, reason]);
  const page = useCursorPagination(load, messageKey, prependUniqueBy);
  const canReply = !threadClosed && canReplyToPrivacyRequest(request, accountDeleted);
  const replyDisabled = saving || page.loading;
  const validReply = validateCaseReply(draft) === null;
  const recordedReply = request.response?.trim();
  const showRecordedReply = Boolean(recordedReply) && !page.items.some((message) =>
    message.author === 'team' && message.body.trim() === recordedReply);

  const validate = useDraftGuard(canReply && !!draft, async () => {
    const current = await getRightsMessages(request.id, { reason });
    return current.status === request.status && current.messages[0]?.id === page.items.at(-1)?.id;
  });
  const send = () => {
    if (!canReply || replyDisabled || !validReply) return;
    void run(async () => { await validate(); await sendRightsMessage(request.id, draft); }, () => {
      setDraft('');
      page.reload();
      onReply();
    });
  };
  return <Dialog open onClose={saving ? undefined : onClose} fullWidth maxWidth="md" aria-labelledby="rights-conversation-title">
    <DialogTitle id="rights-conversation-title">{t(canReply ? 'casework.thread' : 'privacyRequests.exchangeHistory')}</DialogTitle>
    <DialogContent dividers>
      <AsyncState loading={page.loading} error={page.error} onRetry={page.reload} />
      {!page.loading && !page.error && <>
        <CursorPaginationControls nextCursor={page.nextCursor} loading={page.loadingMore} error={page.loadMoreError} onLoadMore={page.loadMore} onReload={page.reload} loadLabel={t('userMatches.loadEarlierMessages')} />
        <Box sx={{ display: 'grid', gap: 1.5, my: 2 }}>
          {request.details && <ThreadEntry label={t('privacyRequests.userMessage')} body={request.details} date={request.requested_at} />}
          {page.items.map(message => <ThreadEntry key={message.id} label={t(message.author === 'team' ? 'casework.team' : 'privacyRequests.userMessage')} body={message.body} date={message.created_at} />)}
          {showRecordedReply && <PrivacyRequestMessage details={request.response} label={t('privacyRequests.publicReply')} />}
          {!request.details && !page.items.length && !recordedReply && <Typography color="text.secondary">{t('casework.noMessages')}</Typography>}
        </Box>
      </>}
      {canReply && <TextField fullWidth multiline minRows={3} label={t('privacyRequests.publicReply')} helperText={t('casework.replyLimit')} value={draft}
        disabled={replyDisabled} onChange={event => setDraft(event.target.value)} />}
      {(request.type === 'access' || request.type === 'portability') && (request.status === 'in_progress' || request.status === 'completed')
        && <AssistedExport requestId={request.id} reason={reason} />}
    </DialogContent>
    <DialogActions>
      <Button onClick={onClose} disabled={saving}>{t('common.close')}</Button>
      {canReply && <Button variant="contained" onClick={send} disabled={replyDisabled || !validReply}>{t('casework.sendReply')}</Button>}
    </DialogActions>
  </Dialog>;
}

function ThreadEntry({ label, body, date }: { label: string; body: string; date: string }) {
  return <Paper variant="outlined" sx={{ p: 1.5 }}>
    <Typography variant="caption" color="text.secondary">{label} {t('common.separator')} {formatDate(date)}</Typography>
    <Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{body}</Typography>
  </Paper>;
}

function AssistedExport({ requestId, reason }: { requestId: string; reason?: string }) {
  const load = useCallback(() => getExportGrant(requestId, reason), [requestId, reason]);
  const grant = useAsyncData(load);
  const { saving, run } = useCaseworkAction();
  const { showNotification } = useNotification();
  const authorize = () => {
    void run(() => grantExport(requestId), () => {
      grant.reload();
      showNotification(t('casework.exportGranted'), 'success');
    });
  };
  return <Box sx={{ mt: 3 }}>
    <Alert severity="info">{t('casework.exportHelp')}</Alert>
    <AsyncState loading={grant.loading} error={grant.error} onRetry={grant.reload} />
    {!grant.loading && !grant.error && (grant.data
      ? <Typography sx={{ mt: 1 }}>{t('casework.exportExpiry', { date: formatDate(grant.data.expires_at) })}</Typography>
      : <Button sx={{ mt: 1 }} variant="outlined" disabled={saving} onClick={authorize}>{t('casework.grantExport')}</Button>)}
  </Box>;
}
