import type { ComponentProps, HTMLAttributes, ReactNode } from "react";
import { Command as CommandPrimitive } from "cmdk";
import { Search } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export function Command({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      className={cn(
        "flex h-full w-full flex-col overflow-hidden rounded-[10px] bg-surface-elevated text-foreground",
        className,
      )}
      {...props}
    />
  );
}

interface CommandDialogProps {
  id?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label?: string;
  children: ReactNode;
}

export function CommandDialog({
  id = "command-dialog",
  open,
  onOpenChange,
  label = "Command menu",
  children,
}: CommandDialogProps) {
  return (
    <Dialog
      id={id}
      open={open}
      onOpenChange={onOpenChange}
      className="hd-command-dialog"
    >
      {open ? (
        <Command label={label} loop>
          {children}
        </Command>
      ) : null}
    </Dialog>
  );
}

export function CommandInput({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div
      className="flex items-center gap-2.5 border-b border-border px-3.5"
      cmdk-input-wrapper=""
    >
      <Search
        className="h-4 w-4 shrink-0 text-muted-foreground"
        aria-hidden="true"
      />
      <CommandPrimitive.Input
        className={cn(
          "flex h-11 w-full bg-transparent py-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...props}
      />
    </div>
  );
}

export function CommandList({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      className={cn(
        "library-scroll max-h-[340px] overflow-x-hidden overflow-y-auto p-1.5",
        className,
      )}
      {...props}
    />
  );
}

export function CommandEmpty({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      className={cn(
        "py-8 text-center text-xs text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function CommandGroup({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      className={cn(
        "overflow-hidden p-1 text-foreground [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-[0.6px] [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group-heading]]:uppercase",
        className,
      )}
      {...props}
    />
  );
}

export function CommandSeparator({
  className,
  ...props
}: ComponentProps<typeof CommandPrimitive.Separator>) {
  return (
    <CommandPrimitive.Separator
      className={cn("-mx-1 my-1 h-px bg-border", className)}
      {...props}
    />
  );
}

export function CommandItem({
  className,
  destructive,
  ...props
}: ComponentProps<typeof CommandPrimitive.Item> & { destructive?: boolean }) {
  return (
    <CommandPrimitive.Item
      className={cn(
        "relative flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-[12.5px] font-medium outline-none select-none data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50",
        destructive
          ? "text-destructive data-[selected=true]:bg-destructive-bg data-[selected=true]:text-destructive"
          : "text-foreground data-[selected=true]:bg-surface-active data-[selected=true]:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export function CommandShortcut({
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "ml-auto font-mono text-[10.5px] tracking-wider text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}
