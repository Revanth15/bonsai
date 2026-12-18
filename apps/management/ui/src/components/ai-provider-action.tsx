import { useEffect, useId, useRef, useState } from "react";
import { Check, Copy, ExternalLink, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import type {
  AiProviderId,
  AiTutorDeepLinks,
} from "../../../../../packages/contracts/src/index";
import {
  DropdownMenu,
  DropdownMenuItem,
  DropdownMenuLink,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  AI_PROVIDERS,
  getAiProvider,
  usePreferredAiProvider,
  type AiProviderConfig,
} from "@/lib/ai-providers";
import { cn } from "@/lib/utils";

interface AiProviderActionProps {
  deepLinks: AiTutorDeepLinks;
  actionLabel?: string;
  className?: string;
  onCopyPrompt?: (prompt: string) => void | Promise<void>;
  copiedPrompt?: boolean;
  onProviderLaunched?: () => void;
  preferredProviderOverride?: AiProviderId | null;
  subtle?: boolean;
}

export function AiProviderAction({
  deepLinks,
  actionLabel = "Review & Grade in",
  className,
  onCopyPrompt,
  copiedPrompt = false,
  onProviderLaunched,
  preferredProviderOverride,
  subtle = false,
}: AiProviderActionProps) {
  const [preferredId] = usePreferredAiProvider();
  const [menuOpen, setMenuOpen] = useState(false);
  const [localCopied, setLocalCopied] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);
  const menuId = useId();

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const primary = getAiProvider(preferredProviderOverride ?? preferredId);
  const others = AI_PROVIDERS.filter((p) => p.id !== primary.id);
  const isCopied = onCopyPrompt ? copiedPrompt : localCopied;

  const handleProviderClick = (provider: AiProviderConfig) => {
    setMenuOpen(false);
    onProviderLaunched?.();
    // Gemini web does not support URL query-param prefill (?q=), so copy the
    // prompt synchronously while letting the native <a target="_blank"> open
    // the tab without triggering popup blockers or breaking modifier clicks.
    if (provider.id === "gemini") {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(deepLinks.prompt).then(
          () => {
            toast.success("Prompt copied — paste (⌘V / Ctrl+V) in Gemini.");
          },
          () => {
            toast.info(
              "Opening Gemini — copy the prompt from the menu to paste.",
            );
          },
        );
      } else {
        toast.info("Opening Gemini — copy the prompt from the menu to paste.");
      }
    }
  };

  const handleCopy = async () => {
    setMenuOpen(false);
    if (onCopyPrompt) {
      await onCopyPrompt(deepLinks.prompt);
      return;
    }
    try {
      await navigator.clipboard.writeText(deepLinks.prompt);
      setLocalCopied(true);
      toast.success("Prompt copied to clipboard.");
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setLocalCopied(false);
        copiedTimerRef.current = null;
      }, 1800);
    } catch {
      toast.error("Unable to copy prompt.");
    }
  };

  return (
    <div
      data-testid="ai-tutor-deeplinks"
      className={cn(
        "inline-flex max-w-full flex-nowrap items-center gap-1.5 print:hidden",
        className,
      )}
    >
      <a
        data-testid={`deeplink-${primary.id}`}
        href={primary.getUrl(deepLinks)}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => handleProviderClick(primary)}
        className={cn(
          "inline-flex h-8 min-w-0 flex-nowrap items-center gap-2 rounded-lg border px-3 text-[12.5px] font-medium whitespace-nowrap no-underline transition-colors",
          subtle
            ? "border-border-strong bg-surface-elevated text-foreground hover:border-border-hover hover:bg-surface-hover"
            : primary.buttonClass,
        )}
      >
        <img
          src={primary.logo}
          alt=""
          aria-hidden="true"
          className={cn(
            "h-3.5 w-3.5 shrink-0 object-contain",
            subtle ? primary.surfaceLogoClass : primary.buttonLogoClass,
          )}
        />
        <span className="truncate">
          {actionLabel} {primary.name}
        </span>
        <ExternalLink
          className="h-3 w-3 shrink-0 opacity-85"
          aria-hidden="true"
        />
      </a>

      <DropdownMenu
        menuId={menuId}
        open={menuOpen}
        onOpenChange={setMenuOpen}
        menuClassName="right-0 left-auto w-max min-w-[220px] max-w-[calc(100vw-2rem)]"
        trigger={
          <button
            type="button"
            data-testid="ai-provider-more-btn"
            aria-label="Other AI providers"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            title="Other AI providers"
            onClick={() => setMenuOpen((open) => !open)}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-border-strong bg-surface-elevated text-secondary transition-colors hover:bg-surface-hover hover:text-foreground"
          >
            <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
          </button>
        }
      >
        {others.map((provider) => (
          <DropdownMenuLink
            key={provider.id}
            data-testid={`deeplink-${provider.id}`}
            href={provider.getUrl(deepLinks)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => handleProviderClick(provider)}
            className="flex-nowrap justify-between"
          >
            <span className="inline-flex min-w-0 flex-1 flex-nowrap items-center gap-2">
              <img
                src={provider.logo}
                alt=""
                aria-hidden="true"
                className={cn(
                  "h-3.5 w-3.5 shrink-0 object-contain",
                  provider.surfaceLogoClass,
                )}
              />
              <span className="truncate whitespace-nowrap">
                {actionLabel} {provider.name}
              </span>
            </span>
            <ExternalLink
              className="ml-2 h-3 w-3 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </DropdownMenuLink>
        ))}

        <DropdownMenuSeparator />

        <DropdownMenuItem
          data-testid="deeplink-copy-prompt"
          onClick={() => void handleCopy()}
        >
          {isCopied ? (
            <Check
              className="h-3.5 w-3.5 shrink-0 text-primary-text"
              aria-hidden="true"
            />
          ) : (
            <Copy
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          )}
          <span>{isCopied ? "Copied prompt" : "Copy prompt"}</span>
        </DropdownMenuItem>
      </DropdownMenu>
    </div>
  );
}
