import { useEffect, useRef, type RefObject } from "react";

interface UseDismissableOptions {
  open: boolean;
  refs: RefObject<HTMLElement | null>[];
  onClose: () => void;
  restoreFocus?: () => void;
  stopEscapePropagation?: boolean;
  disabled?: () => boolean;
}

export function useDismissable({
  open,
  refs,
  onClose,
  restoreFocus,
  stopEscapePropagation = false,
  disabled,
}: UseDismissableOptions) {
  const onCloseRef = useRef(onClose);
  const restoreFocusRef = useRef(restoreFocus);
  const disabledRef = useRef(disabled);
  const refsRef = useRef(refs);

  onCloseRef.current = onClose;
  restoreFocusRef.current = restoreFocus;
  disabledRef.current = disabled;
  refsRef.current = refs;

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (disabledRef.current?.()) return;
      const target = event.target as Node | null;
      if (!target) return;
      for (const ref of refsRef.current) {
        if (ref.current?.contains(target)) return;
      }
      onCloseRef.current();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || disabledRef.current?.()) return;
      if (stopEscapePropagation) event.stopPropagation();
      onCloseRef.current();
      restoreFocusRef.current?.();
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, stopEscapePropagation]);
}
