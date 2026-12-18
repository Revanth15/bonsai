import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { SessionResponse } from "../../../../../packages/contracts/src/index";
import { documentKeys, updateAccountSettings } from "@/lib/api";

export const QUIZ_SHOW_FLAG_STORAGE_KEY = "html-daemon:quiz-show-flag";
export const QUIZ_SHOW_CONFIDENCE_STORAGE_KEY =
  "html-daemon:quiz-show-confidence";
const QUIZ_PREFERENCES_EVENT = "bonsai:quiz-preferences-change";

export const DEFAULT_QUIZ_SHOW_FLAG = false;
export const DEFAULT_QUIZ_SHOW_CONFIDENCE = false;

interface QuizPreferencesSnapshot {
  showFlagButton: boolean;
  showConfidenceButtons: boolean;
}

function readStoredBoolean(key: string): boolean | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return null;
}

function writeStoredBoolean(key: string, value: boolean): void {
  try {
    localStorage.setItem(key, value ? "1" : "0");
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

interface UseQuizPreferencesOptions {
  authenticated?: boolean;
  serverQuizShowFlag?: boolean;
  serverQuizShowConfidence?: boolean;
}

export function useQuizPreferences(options: UseQuizPreferencesOptions = {}) {
  const {
    authenticated = false,
    serverQuizShowFlag,
    serverQuizShowConfidence,
  } = options;
  const queryClient = useQueryClient();

  const [prefs, setPrefs] = useState<QuizPreferencesSnapshot>(() => ({
    showFlagButton:
      readStoredBoolean(QUIZ_SHOW_FLAG_STORAGE_KEY) ??
      serverQuizShowFlag ??
      DEFAULT_QUIZ_SHOW_FLAG,
    showConfidenceButtons:
      readStoredBoolean(QUIZ_SHOW_CONFIDENCE_STORAGE_KEY) ??
      serverQuizShowConfidence ??
      DEFAULT_QUIZ_SHOW_CONFIDENCE,
  }));

  const hasLocalMutationRef = useRef(false);

  // Hydrate from server settings when session loads (unless changed locally)
  useEffect(() => {
    if (hasLocalMutationRef.current) return;
    setPrefs((current) => {
      const nextFlag =
        typeof serverQuizShowFlag === "boolean"
          ? serverQuizShowFlag
          : current.showFlagButton;
      const nextConfidence =
        typeof serverQuizShowConfidence === "boolean"
          ? serverQuizShowConfidence
          : current.showConfidenceButtons;

      if (typeof serverQuizShowFlag === "boolean") {
        writeStoredBoolean(QUIZ_SHOW_FLAG_STORAGE_KEY, serverQuizShowFlag);
      }
      if (typeof serverQuizShowConfidence === "boolean") {
        writeStoredBoolean(
          QUIZ_SHOW_CONFIDENCE_STORAGE_KEY,
          serverQuizShowConfidence,
        );
      }

      if (
        nextFlag === current.showFlagButton &&
        nextConfidence === current.showConfidenceButtons
      ) {
        return current;
      }
      return {
        showFlagButton: nextFlag,
        showConfidenceButtons: nextConfidence,
      };
    });
  }, [serverQuizShowFlag, serverQuizShowConfidence]);

  // Keep multiple hook instances & browser tabs in sync
  useEffect(() => {
    const onCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent<Partial<QuizPreferencesSnapshot>>)
        .detail;
      if (!detail || typeof detail !== "object") return;
      setPrefs((current) => ({
        showFlagButton:
          typeof detail.showFlagButton === "boolean"
            ? detail.showFlagButton
            : current.showFlagButton,
        showConfidenceButtons:
          typeof detail.showConfidenceButtons === "boolean"
            ? detail.showConfidenceButtons
            : current.showConfidenceButtons,
      }));
    };

    const onStorage = (event: StorageEvent) => {
      if (
        event.key !== QUIZ_SHOW_FLAG_STORAGE_KEY &&
        event.key !== QUIZ_SHOW_CONFIDENCE_STORAGE_KEY
      ) {
        return;
      }
      setPrefs((current) => ({
        showFlagButton:
          event.key === QUIZ_SHOW_FLAG_STORAGE_KEY
            ? (readStoredBoolean(QUIZ_SHOW_FLAG_STORAGE_KEY) ??
              DEFAULT_QUIZ_SHOW_FLAG)
            : current.showFlagButton,
        showConfidenceButtons:
          event.key === QUIZ_SHOW_CONFIDENCE_STORAGE_KEY
            ? (readStoredBoolean(QUIZ_SHOW_CONFIDENCE_STORAGE_KEY) ??
              DEFAULT_QUIZ_SHOW_CONFIDENCE)
            : current.showConfidenceButtons,
      }));
    };

    window.addEventListener(QUIZ_PREFERENCES_EVENT, onCustomEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(QUIZ_PREFERENCES_EVENT, onCustomEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const persistPatchToServer = useCallback(
    (patch: { quizShowFlag?: boolean; quizShowConfidence?: boolean }) => {
      if (!authenticated) return;
      void updateAccountSettings(patch)
        .then((res) => {
          queryClient.setQueryData<SessionResponse | undefined>(
            documentKeys.session(),
            (prev) =>
              prev
                ? {
                    ...prev,
                    settings: {
                      ...(prev.settings ?? res.settings),
                      ...res.settings,
                    },
                  }
                : prev,
          );
        })
        .catch(() => {
          // Local storage still preserves the preference; ignore transient sync errors.
        });
    },
    [authenticated, queryClient],
  );

  const setShowFlagButton = useCallback(
    (next: boolean) => {
      hasLocalMutationRef.current = true;
      setPrefs((current) => ({ ...current, showFlagButton: next }));
      writeStoredBoolean(QUIZ_SHOW_FLAG_STORAGE_KEY, next);
      window.dispatchEvent(
        new CustomEvent<Partial<QuizPreferencesSnapshot>>(
          QUIZ_PREFERENCES_EVENT,
          { detail: { showFlagButton: next } },
        ),
      );
      persistPatchToServer({ quizShowFlag: next });
    },
    [persistPatchToServer],
  );

  const setShowConfidenceButtons = useCallback(
    (next: boolean) => {
      hasLocalMutationRef.current = true;
      setPrefs((current) => ({ ...current, showConfidenceButtons: next }));
      writeStoredBoolean(QUIZ_SHOW_CONFIDENCE_STORAGE_KEY, next);
      window.dispatchEvent(
        new CustomEvent<Partial<QuizPreferencesSnapshot>>(
          QUIZ_PREFERENCES_EVENT,
          { detail: { showConfidenceButtons: next } },
        ),
      );
      persistPatchToServer({ quizShowConfidence: next });
    },
    [persistPatchToServer],
  );

  return {
    showFlagButton: prefs.showFlagButton,
    showConfidenceButtons: prefs.showConfidenceButtons,
    setShowFlagButton,
    setShowConfidenceButtons,
    toggleShowFlagButton: useCallback(
      () => setShowFlagButton(!prefs.showFlagButton),
      [prefs.showFlagButton, setShowFlagButton],
    ),
    toggleShowConfidenceButtons: useCallback(
      () => setShowConfidenceButtons(!prefs.showConfidenceButtons),
      [prefs.showConfidenceButtons, setShowConfidenceButtons],
    ),
  };
}
