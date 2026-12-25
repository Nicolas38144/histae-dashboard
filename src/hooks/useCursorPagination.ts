import { useLocale } from '../i18n/useLocale';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useListPosition } from './useListPosition';
import { useListRestoration } from './useListRestoration';
import { loadCursorPages, type CursorPage, type MergeCursorPage } from '../utils/cursor-pages';
export type { CursorPage } from '../utils/cursor-pages';
import { errorMessage } from '../api/client';
import { appendUniqueBy, uniqueBy } from '../utils/pagination';

export function useCursorPagination<T>(
  loader: (cursor: string | undefined, signal: AbortSignal) => Promise<CursorPage<T>>,
  getKey: (item: T) => string,
  mergePage: MergeCursorPage<T> = appendUniqueBy,
  memoryKey?: string,
) {
  const locale = useLocale();
  const viewKey = memoryKey ? JSON.stringify([memoryKey, locale]) : undefined;
  const restoration = useListRestoration(viewKey);
  const [revision, setRevision] = useState(0);
  const request = useMemo(() => ({ loader, getKey, mergePage, restoration, revision, locale }),
    [loader, getKey, mergePage, restoration, revision, locale]);
  type Result = CursorPage<T> & {
    request: typeof request;
    error: unknown;
    loadingMore: boolean;
    loadMoreError: unknown;
  };
  const [result, setResult] = useState<Result | null>(null);
  const current = result?.request === request ? result : null;
  const activeController = useRef<AbortController | null>(null);

  const load = useCallback((previous?: Result) => {
    activeController.current?.abort();
    const controller = new AbortController();
    activeController.current = controller;
    const { loader, getKey, mergePage, restoration } = request;

    return loadCursorPages({
      loader, cursor: previous?.nextCursor ?? undefined, signal: controller.signal, getKey, mergePage,
      depth: previous ? 1 : restoration.readDepth(),
    }).then(page => {
      if (controller.signal.aborted) return;
      restoration.rememberDepth(previous ? restoration.readDepth() + 1 : page.depth);
      setResult({
        request,
        items: previous ? mergePage(previous.items, page.items, getKey) : uniqueBy(page.items, getKey),
        nextCursor: page.nextCursor,
        error: null, loadingMore: false, loadMoreError: null,
      });
    }).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      setResult(previous
        ? { ...previous, loadingMore: false, loadMoreError: reason }
        : { request, items: [], nextCursor: null, error: reason, loadingMore: false, loadMoreError: null });
    });
  }, [request]);

  useEffect(() => {
    void load();
    return () => activeController.current?.abort();
  }, [load]);

  useListPosition(viewKey, current?.error === null);
  const reload = useCallback(() => {
    restoration.reset();
    setRevision(value => value + 1);
  }, [restoration]);
  const loadMore = useCallback(() => {
    if (!current?.nextCursor || current.loadingMore) return;
    setResult({ ...current, loadingMore: true, loadMoreError: null });
    void load(current);
  }, [load, current]);

  return {
    items: current?.items ?? [],
    nextCursor: current?.nextCursor ?? null,
    loading: current === null,
    loadingMore: current?.loadingMore ?? false,
    error: !current || current.error === null ? null : errorMessage(current.error),
    loadMoreError: !current || current.loadMoreError === null ? null : errorMessage(current.loadMoreError),
    reload,
    loadMore,
  };
}
