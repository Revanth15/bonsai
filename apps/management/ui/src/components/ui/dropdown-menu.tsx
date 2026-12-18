import {
  useRef,
  type AnchorHTMLAttributes,
  type ButtonHTMLAttributes,
  type ReactNode,
} from "react";
import { useAnchoredPopover } from "@/hooks/use-anchored-popover";
import { useDismissable } from "@/hooks/use-dismissable";
import { cn } from "@/lib/utils";

interface DropdownMenuProps {
  id?: string;
  menuId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger: ReactNode;
  children: ReactNode;
  menuClassName?: string;
  /** When true, positions the menu via viewport-clamped `position: fixed` so it never clips inside overflow-hidden modals. */
  anchored?: boolean;
  align?: "start" | "end";
}

export function DropdownMenu({
  id,
  menuId,
  open,
  onOpenChange,
  trigger,
  children,
  menuClassName,
  anchored = false,
  align = "end",
}: DropdownMenuProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const popoverStyle = useAnchoredPopover({
    open: anchored && open,
    triggerRef: wrapRef,
    popoverRef: menuRef,
    align,
    gap: 6,
  });

  useDismissable({
    open,
    refs: anchored ? [wrapRef, menuRef] : [wrapRef],
    onClose: () => onOpenChange(false),
    restoreFocus: () =>
      wrapRef.current?.querySelector<HTMLButtonElement>("button")?.focus(),
  });

  return (
    <div id={id} ref={wrapRef} className="relative">
      {trigger}
      {anchored ? (
        open ? (
          <div
            id={menuId}
            ref={menuRef}
            role="menu"
            style={popoverStyle}
            className={cn(
              "actions-menu-surface z-50 flex min-w-[172px] flex-col gap-0.5 rounded-lg border border-border-strong bg-surface-elevated p-[5px] shadow-lg",
              menuClassName,
            )}
          >
            {children}
          </div>
        ) : null
      ) : (
        <div
          id={menuId}
          ref={menuRef}
          role="menu"
          aria-hidden={!open}
          inert={!open}
          data-open={open}
          className={cn(
            "hd-popover actions-menu-surface absolute top-[calc(100%+6px)] right-0 z-30 flex min-w-[172px] flex-col gap-0.5 rounded-lg border border-border-strong bg-surface-elevated p-[5px]",
            menuClassName,
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

const menuItemBase =
  "flex flex-nowrap w-full items-center gap-2 rounded-[5px] border-0 bg-transparent px-2.5 py-[7px] text-left text-xs font-medium whitespace-nowrap no-underline cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-wait";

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
