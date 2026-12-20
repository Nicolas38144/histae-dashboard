import { getLocale, LocalizedError, t } from '../i18n/core';
import axios, { AxiosError } from 'axios';
import { remainingSessionTime, notifyAdminSessionExpired, sessionGeneration, sessionReadSignal, UNCERTAIN_MUTATION_EVENT } from '../auth/session';
import type { ApiErrorBody } from './types';

const baseURL = import.meta.env.VITE_API_URL;

export const api = axios.create({
  baseURL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15_000,
  withCredentials: true,
});

// Synchronous capture matters when logout follows api.get() in the same tick.
const generations = new WeakMap<object, number>();
api.interceptors.request.use((config) => {
  const path = config.url ?? '';
  if (remainingSessionTime() <= 0 && !isPublicAdminAuthentication(path)
    && path !== '/admin/auth/logout' && path !== '/admin/auth/session') {
    throw new axios.CanceledError();
  }
  generations.set(config, sessionGeneration());
  if (config.method === 'get' || config.method === 'head') {
    const signal = sessionReadSignal();
    config.signal = config.signal
      ? AbortSignal.any([signal, config.signal as AbortSignal]) : signal;
  }
  config.headers.set('Accept-Language', getLocale());
  return config;
}, (error: unknown) => { throw error; }, { synchronous: true });

function stale(config: object) {
  return generations.get(config) !== sessionGeneration();
}

api.interceptors.response.use(
  response => {
    if (stale(response.config)) throw new axios.CanceledError();
    return response;
  },
  (error: AxiosError<ApiErrorBody>) => {
    const config = error.config;
    if (!config) return Promise.reject(error);
    if (stale(config)) return Promise.reject(new axios.CanceledError());
    const path = config.url ?? '';
    if (error.response?.status === 401 && error.response.data?.error?.code === 'admin_session_invalid'
      && !isPublicAdminAuthentication(path) && path !== '/admin/auth/logout') {
      notifyAdminSessionExpired();
    } else if (path !== '/admin/auth/session/activity'
      && ['post', 'patch', 'put', 'delete'].includes(config.method ?? '')
      && !isPublicAdminAuthentication(path) && path !== '/admin/auth/logout'
      && (!error.response || error.response.status >= 500 || error.response.status === 408)) {
      // The write may have committed. Re-read rather than replay it.
      window.dispatchEvent(new Event(UNCERTAIN_MUTATION_EVENT));
    }
    return Promise.reject(error);
  },
);

function isPublicAdminAuthentication(path: string): boolean {
  return path.includes('/admin/auth/login/') || path.includes('/admin/auth/bootstrap/');
}

const apiErrorMessages = (): Readonly<Record<string, string>> => ({
  admin_reauthentication_required: t("errors.signInAgainWithYourPasskeyToPerformThis"),
  admin_session_invalid: t("errors.yourAdministratorSessionHasExpiredSignInAgain"),
  invalid_admin_request_origin: t("errors.theDashboardOriginDoesNotMatchTheOneConfigured"),
  required_consent_missing: t('identityCorrection.consentMissing'),
  finance_report_conflict: t('storeBilling.conflict'),
  invalid_history_page: t('legal.invalidCursor'),
  legal_explicit_mode_conflict: t('legal.modeConflict'),
  legal_review_reference_conflict: t('legal.reviewConflict'),
  legal_document_version_conflict: t('legal.conflict'),
  legal_document_version_reused: t('legal.reused'),
  profile_identity_conflict: t("errors.thisContentHasChangedReloadItBeforeMakingA"),
  legal_edition_unknown: t("legal.invalid"),
  resource_changed: t("errors.thisContentHasChangedReloadItBeforeMakingA"),
  moderation_case_stale: t("errors.thisContentHasChangedReloadItBeforeMakingA"),
  invalid_data_request_transition: t("errors.thisGdprRequestTransitionIsNoLongerAllowedRefresh"),
  match_not_found: t('reports.linkedConversationUnavailable'),
  case_not_found: t('casework.notFound'),
  case_action_unavailable: t('casework.unavailable'),
  casework_rate_limit_exceeded: t('casework.rateLimited'),
  outbox_event_not_dead_letter: t("errors.thisEventIsNoLongerInAPermanentFailure"),
  outbox_discard_not_allowed: t("errors.discardingThisEventIsNotAllowed"),
});

export function errorMessage(error: unknown): string {
  if (axios.isAxiosError<ApiErrorBody>(error)) {
    if (!error.response) return t("errors.theServerIsTemporarilyUnreachable");
    const code = error.response.data?.error?.code;
    if (error.response.status === 403 && error.config?.url?.startsWith('/admin/legal/documents')) {
      return t('legal.forbidden');
    }
    if (code) return Object.hasOwn(apiErrorMessages(), code)
      ? apiErrorMessages()[code]
      : t("errors.theRequestFailedValue", { value0: code });
    return t("errors.theRequestFailedValue", { value0: error.response.status });
  }
  if (error instanceof LocalizedError) return t(error.key, error.params);
  return t("errors.anUnexpectedErrorOccurred");
}
