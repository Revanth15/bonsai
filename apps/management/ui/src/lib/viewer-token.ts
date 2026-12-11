import { useEffect } from "react";
import { useQuery, type QueryKey } from "@tanstack/react-query";
import type {
  ViewerMode,
  ViewerTokenResponse,
} from "../../../../../packages/contracts/src/index";
import { mintDocumentViewerToken } from "./api";

export const VIEWER_TOKEN_STALE_MS = 15 * 60 * 1000;
export const VIEWER_TOKEN_REFETCH_INTERVAL_MS = 20 * 60 * 1000;
export const VIEWER_TOKEN_EXPIRY_BUFFER_MS = 60 * 1000;

export function isViewerTokenUsable(
  data: ViewerTokenResponse | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!data?.viewerUrl) return false;
  const expiresAtMs = Date.parse(data.expiresAt);
  if (!Number.isFinite(expiresAtMs)) return true;
  return expiresAtMs - VIEWER_TOKEN_EXPIRY_BUFFER_MS > nowMs;
}

export function getUsableViewerUrl(
  data: ViewerTokenResponse | null | undefined,
  nowMs = Date.now(),
): string | null {
  return isViewerTokenUsable(data, nowMs) ? data!.viewerUrl : null;
}

export interface UseViewerTokenOptions {
  queryKey: QueryKey;
  documentId: string;
  enabled: boolean;
  mode?: ViewerMode;
  canWriteState?: boolean;
  staleTime?: number;
  retry?: boolean | number;
}

export function useViewerToken({
  queryKey,
  documentId,
  enabled,
  mode,
  canWriteState,
  staleTime = VIEWER_TOKEN_STALE_MS,
  retry,
}: UseViewerTokenOptions) {
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) =>
      mintDocumentViewerToken(
        documentId,
        {
          ...(mode !== undefined ? { mode } : {}),
          ...(canWriteState !== undefined ? { canWriteState } : {}),
        },
        signal,
      ),
    enabled,
    staleTime,
    refetchInterval: VIEWER_TOKEN_REFETCH_INTERVAL_MS,
    refetchOnWindowFocus: (q) =>
      !isViewerTokenUsable(q.state.data) || q.isStale(),
    refetchOnReconnect: true,
    ...(retry !== undefined ? { retry } : {}),
  });

  const usableUrl = getUsableViewerUrl(query.data);
  const { refetch } = query;

  useEffect(() => {
    if (!enabled || !query.data || usableUrl !== null || query.isFetching) {
      return;
    }
    void refetch();
  }, [enabled, query.data, query.isFetching, refetch, usableUrl]);

  return {
    ...query,
    viewerUrl: usableUrl,
  };
}
