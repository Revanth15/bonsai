import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  DEFAULT_USER_SETTINGS,
  isAiProviderId,
  type AiProviderId,
  type AiTutorDeepLinks,
  type SessionResponse,
} from "../../../../../packages/contracts/src/index";
import {
  documentKeys,
  getSession,
  PREFERRED_AI_PROVIDER_CHANGE_EVENT,
  PREFERRED_AI_PROVIDER_STORAGE_KEY,
  updateAccountSettings,
} from "@/lib/api";

export { isAiProviderId };
export type { AiProviderId };

export interface AiProviderConfig {
  id: AiProviderId;
  name: string;
  vendor: string;
  logo: string;
  /** Brand-colored primary button classes (solid fill + hover + border + text). */
  buttonClass: string;
  /** Logo filter class when rendered on top of the solid brand button. */
  buttonLogoClass: string;
  /** Logo filter class when rendered on neutral surfaces (menus, settings cards). */
  surfaceLogoClass: string;
  /** Subtle active highlight classes for the Settings selector card. */
  selectedCardClass: string;
  /** Checkmark badge fill when selected in Settings. */
  selectedBadgeClass: string;
  getUrl: (links: AiTutorDeepLinks) => string;
}

export const AI_PROVIDERS: ReadonlyArray<AiProviderConfig> = [
  {
    id: "claude",
    name: "Claude",
    vendor: "Anthropic",
    logo: "/logos/claude.svg",
    buttonClass:
      "border-[#D97757] bg-[#D97757] text-white hover:bg-[#C66546] hover:border-[#C66546]",
    buttonLogoClass: "brightness-0 invert",
    surfaceLogoClass: "",
    selectedCardClass:
      "border-[#D97757]/70 bg-[#D97757]/10 ring-1 ring-[#D97757]/30",
    selectedBadgeClass: "bg-[#D97757] text-white",
    getUrl: (links) => links.claudeUrl,
  },
  {
    id: "chatgpt",
    name: "ChatGPT",
    vendor: "OpenAI",
    logo: "/logos/openai.svg",
    buttonClass:
      "border-[#10A37F] bg-[#10A37F] text-white hover:bg-[#0D8A6A] hover:border-[#0D8A6A]",
    buttonLogoClass: "invert",
    surfaceLogoClass: "dark:invert",
    selectedCardClass:
      "border-[#10A37F]/70 bg-[#10A37F]/10 ring-1 ring-[#10A37F]/30",
    selectedBadgeClass: "bg-[#10A37F] text-white",
    getUrl: (links) => links.chatgptUrl,
  },
  {
    id: "gemini",
    name: "Gemini",
    vendor: "Google",
    logo: "/logos/gemini.svg",
    buttonClass:
      "border-[#1A73E8] bg-[#1A73E8] text-white hover:bg-[#1557B0] hover:border-[#1557B0]",
    buttonLogoClass: "brightness-0 invert",
    surfaceLogoClass: "",
    selectedCardClass:
      "border-[#1A73E8]/70 bg-[#1A73E8]/10 ring-1 ring-[#1A73E8]/30",
    selectedBadgeClass: "bg-[#1A73E8] text-white",
    getUrl: (links) => links.geminiUrl ?? "https://gemini.google.com/app",
  },
];

export const DEFAULT_AI_PROVIDER: AiProviderId =
  DEFAULT_USER_SETTINGS.preferredAiProvider;

const STORAGE_KEY = PREFERRED_AI_PROVIDER_STORAGE_KEY;
const CHANGE_EVENT = PREFERRED_AI_PROVIDER_CHANGE_EVENT;

export function getAiProvider(id: AiProviderId): AiProviderConfig {
  return AI_PROVIDERS.find((p) => p.id === id) ?? AI_PROVIDERS[0];
}

function readCachedProvider(): AiProviderId {
  if (typeof window === "undefined") return DEFAULT_AI_PROVIDER;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return isAiProviderId(raw) ? raw : DEFAULT_AI_PROVIDER;
  } catch {
    return DEFAULT_AI_PROVIDER;
  }
}

function writeCachedProvider(id: AiProviderId): void {
  if (typeof window === "undefined") return;
  try {
    if (window.localStorage.getItem(STORAGE_KEY) === id) return;
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Ignore storage quota / private-mode errors
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function subscribeLocalCache(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) callback();
  };
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}

export interface SetPreferredAiProviderOptions {
  onSuccess?: () => void;
}

/**
 * Reads the user's preferred AI provider from the Cloudflare D1-backed session
 * settings (falling back to localStorage while unauthenticated or before session
 * hydration), and persists updates to `/v1/account/settings` in D1.
 */
export function usePreferredAiProvider(): [
  AiProviderId,
  (id: AiProviderId, options?: SetPreferredAiProviderOptions) => void,
] {
  const queryClient = useQueryClient();
  const cachedProvider = useSyncExternalStore(
    subscribeLocalCache,
    readCachedProvider,
    () => DEFAULT_AI_PROVIDER,
  );

  const sessionQuery = useQuery({
    queryKey: documentKeys.session(),
    queryFn: ({ signal }) => getSession(signal),
    staleTime: 60_000,
  });

  const serverProvider = sessionQuery.data?.authenticated
    ? sessionQuery.data.settings?.preferredAiProvider
    : undefined;

  const activeProvider: AiProviderId =
    serverProvider && isAiProviderId(serverProvider)
      ? serverProvider
      : cachedProvider;

  // Keep localStorage cache warm with the D1 value so reloads don't flicker.
  useEffect(() => {
    if (serverProvider && isAiProviderId(serverProvider)) {
      writeCachedProvider(serverProvider);
    }
  }, [serverProvider]);

  const mutation = useMutation({
    mutationFn: (preferredAiProvider: AiProviderId) =>
      updateAccountSettings({ preferredAiProvider }),
    onMutate: async (nextProvider) => {
      await queryClient.cancelQueries({ queryKey: documentKeys.session() });
      const prevSession = queryClient.getQueryData<SessionResponse>(
        documentKeys.session(),
      );
      const prevCached = readCachedProvider();
      writeCachedProvider(nextProvider);
      if (prevSession?.authenticated) {
        queryClient.setQueryData<SessionResponse>(documentKeys.session(), {
          ...prevSession,
          settings: {
            ...DEFAULT_USER_SETTINGS,
            ...prevSession.settings,
            preferredAiProvider: nextProvider,
          },
        });
      }
      return { prevSession, prevCached };
    },
    onSuccess: (res) => {
      writeCachedProvider(res.settings.preferredAiProvider);
      queryClient.setQueryData<SessionResponse | undefined>(
        documentKeys.session(),
        (prev) =>
          prev && prev.authenticated
            ? { ...prev, settings: res.settings }
            : prev,
      );
    },
    onError: (err, _vars, context) => {
      if (context?.prevCached) {
        writeCachedProvider(context.prevCached);
      }
      if (context?.prevSession) {
        queryClient.setQueryData(documentKeys.session(), context.prevSession);
      }
      toast.error(
        err instanceof Error
          ? err.message
          : "Unable to save default AI provider.",
      );
    },
  });

  const setProvider = useCallback(
    (nextProvider: AiProviderId, options?: SetPreferredAiProviderOptions) => {
      if (nextProvider === activeProvider) return;
      if (sessionQuery.data?.authenticated) {
        mutation.mutate(nextProvider, {
          onSuccess: () => {
            options?.onSuccess?.();
          },
        });
      } else {
        writeCachedProvider(nextProvider);
        options?.onSuccess?.();
      }
    },
    [activeProvider, mutation, sessionQuery.data?.authenticated],
  );

  return [activeProvider, setProvider];
}
