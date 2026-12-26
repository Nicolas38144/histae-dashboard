import { t } from '../i18n/core';
import { useLocale } from '../i18n/useLocale';
import { lazy, Suspense } from 'react';
import { Alert, Box, Button, CircularProgress, Dialog, DialogContent, Stack } from '@mui/material';
import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAdminSession } from '../auth/useAdminSession';
import { DraftChecks } from '../auth/drafts';
import { NotifierProvider } from '../components/Notifier';
import { AppShell } from '../components/AppShell';

const AuditLogs = lazy(() => import('../pages/AuditLogs'));
const Login = lazy(() => import('../pages/Login'));
const LegalDocuments = lazy(() => import('../pages/LegalDocuments'));
const Overview = lazy(() => import('../pages/Overview'));
const Plans = lazy(() => import('../pages/Plans'));
const PhotoReconciliation = lazy(() => import('../pages/PhotoReconciliation'));
const OutboxDeadLetters = lazy(() => import('../pages/OutboxDeadLetters'));
const ContentModeration = lazy(() => import('../pages/ContentModeration'));
const Forecast = lazy(() => import('../pages/Forecast'));
const ProfileQuestions = lazy(() => import('../pages/ProfileQuestions'));
const PrivacyRequests = lazy(() => import('../pages/PrivacyRequests'));
const Reports = lazy(() => import('../pages/Reports'));
const SupportCases = lazy(() => import('../pages/SupportCases'));
const Security = lazy(() => import('../pages/Security'));
const StoreBilling = lazy(() => import('../pages/StoreBilling'));
const SmsSafety = lazy(() => import('../pages/SmsSafety'));
const Traits = lazy(() => import('../pages/Traits'));
const UserDetails = lazy(() => import('../pages/UserDetails'));
const Monitoring = lazy(() => import('../pages/Monitoring'));
const Users = lazy(() => import('../pages/Users'));

function PageLoading() {
  return (
    <Box sx={{ minHeight: '50vh', display: 'grid', placeItems: 'center' }}>
      <CircularProgress aria-label={t('common.loading')} />
    </Box>
  );
}

function RequireSession() {
  useLocale();
  const { phase, session, resume, checks, revision, warning, dismiss } = useAdminSession();
  if (phase === 'closed') return <Navigate to="/login" replace />;
  const hidden = phase !== 'active';
  return <>
    {session && <div hidden={hidden} inert={hidden}>
      <DraftChecks.Provider value={checks}>
        <NotifierProvider key={revision}>
          {warning && <Alert severity="warning" onClose={dismiss} sx={{ position: 'fixed', top: 72, right: 16, zIndex: 'snackbar' }}>{t(warning)}</Alert>}
          {/* Keep the session listeners active while a lazy route loads. */}
          <Suspense fallback={<PageLoading />}>
            <Outlet context={session} />
          </Suspense>
        </NotifierProvider>
      </DraftChecks.Provider>
    </div>}
    {hidden && <Dialog open className="session-shield" aria-label={t('session.resume')}>
      <DialogContent>
        {phase === 'checking' ? <CircularProgress aria-label={t('common.loading')} /> :
          <Stack spacing={2}>
            {phase === 'offline' && <Alert severity="error">{t('errors.theServerIsTemporarilyUnreachable')}</Alert>}
            <Button variant="contained" onClick={resume}>{t('session.resume')}</Button>
          </Stack>}
      </DialogContent>
    </Dialog>}
  </>;
}

export default function AppRoutes({ mode, toggleMode }: { mode: 'light' | 'dark'; toggleMode: () => void }) {
  useLocale();
  return (
    <BrowserRouter>
      <Suspense fallback={<PageLoading />}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<RequireSession />}>
            <Route element={<AppShell mode={mode} toggleMode={toggleMode} />}>
              <Route index element={<Navigate to="/overview" replace />} />
              <Route path="/overview" element={<Overview />} />
              <Route path="/users" element={<Users />} />
              <Route path="/users/:id" element={<UserDetails />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/support-cases" element={<SupportCases />} />
              <Route path="/content-moderation" element={<ContentModeration />} />
              <Route path="/traits" element={<Traits />} />
              <Route path="/profile-questions" element={<ProfileQuestions />} />
              <Route path="/privacy-requests" element={<PrivacyRequests />} />
              <Route path="/legal-documents" element={<LegalDocuments />} />
              <Route path="/plans" element={<Plans />} />
              <Route path="/photo-reconciliation" element={<PhotoReconciliation />} />
              <Route path="/outbox-dead-letters" element={<OutboxDeadLetters />} />
              <Route path="/audit-logs" element={<AuditLogs />} />
              <Route path="/security" element={<Security />} />
              <Route path="/store-billing" element={<StoreBilling />} />
              <Route path="/forecast" element={<Forecast />} />
              <Route path="/sms-safety" element={<SmsSafety />} />
              <Route path="/monitoring" element={<Monitoring />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/overview" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
