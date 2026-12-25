import { useLocale } from '../i18n/useLocale';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { errorMessage } from '../api/client';

export function useAsyncData<T>(loader: () => Promise<T>) {
  const locale = useLocale();
  const [revision, setRevision] = useState(0);
  const request = useMemo(() => ({ loader, revision, locale }), [loader, revision, locale]);
  const [result, setResult] = useState<{ request: typeof request; data: T | null; error: unknown } | null>(null);

  const reload = useCallback(() => setRevision((value) => value + 1), []);

  useEffect(() => {
    let active = true;
    request.loader().then(
      data => { if (active) setResult({ request, data, error: null }); },
      (error: unknown) => {
        if (active) setResult(previous => ({ request, data: previous?.data ?? null, error }));
      },
    );
    return () => { active = false; };
  }, [request]);

  const loading = result?.request !== request;
  const error = loading || result.error === null ? null : errorMessage(result.error);
  return { data: result?.data ?? null, loading, error, reload };
}
