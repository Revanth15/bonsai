import {
  useEffect,
  useRef,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";

interface DropdownMenuProps {
  id?: string;
  menuId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  children: ReactNode;
}

export function DropdownMenu({
  id,
  menuId,
  open,
  onOpenChange,
  trigger,
  children,
}: DropdownMenuProps) {
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        onOpenChange(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onOpenChange(false);
        const triggerEl =
          wrapRef.current?.querySelector<HTMLButtonElement>("button");
        triggerEl?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onOpenChange]);

  return (
    <div id={id} ref={wrapRef} className="relative">
      {trigger}
      <div
        id={menuId}
        role="menu"
        hidden={!open}
        className="actions-menu-surface absolute top-[calc(100%+6px)] right-0 z-30 flex min-w-[172px] flex-col gap-0.5 rounded-lg border border-border-strong bg-surface-elevated p-[5px]"
      >
        {children}
      </div>
    </div>
  );
}

const menuItemBase =
  "flex w-full items-center gap-2 rounded-[5px] border-0 bg-transparent px-2.5 py-[7px] text-left text-xs font-medium whitespace-nowrap no-underline cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-wait";

export function DropdownMenuItem({
  className,
  destructive,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { destructive?: boolean }) {
  return (
    <button
      type="button"
      role="menuitem"
      className={cn(
        menuItemBase,
        destructive
          ? "text-destructive hover:bg-destructive-bg hover:text-destructive"
          : "text-foreground hover:bg-surface-hover",
        className,
      )}
      {...props}
    />
  );
}

export function DropdownMenuLink({
  className,
  ...props
}: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a
      role="menuitem"
      className={cn(
        menuItemBase,
        "text-foreground hover:bg-surface-hover",
        className,
      )}
      {...props}
    />
  );
}

export function DropdownMenuSeparator() {
  return <div role="separator" className="my-1 mx-0.5 h-px bg-border" />;
}
