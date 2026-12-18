import { useEffect, useMemo, useState, type FormEvent } from "react";
import { ChevronRight, Layers, Plus, Trash2 } from "lucide-react";
import type {
  DeckDocumentV1,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogFooter,
  DialogHeader,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

interface DraftCard {
  uid: string;
  front: string;
  back: string;
}

export interface CreateBlankDeckPayload {
  deck: DeckDocumentV1;
  targetFolderId: string | null;
  openInEditMode: boolean;
}

interface CreateDeckDialogProps {
  open: boolean;
  spaces: FolderRecord[];
  defaultFolderId?: string | null;
  defaultFolderLabel?: string | null;
  isPending: boolean;
  onCancel: () => void;
  onConfirm: (payload: CreateBlankDeckPayload) => void;
}

function makeDraftCard(index: number): DraftCard {
  return { uid: `draft-${Date.now()}-${index}`, front: "", back: "" };
}

export function CreateDeckDialog({
  open,
  spaces,
  defaultFolderId = null,
  defaultFolderLabel = null,
  isPending,
  onCancel,
  onConfirm,
}: CreateDeckDialogProps) {
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [selectedFolderValue, setSelectedFolderValue] = useState<string>(
    defaultFolderId ?? "root",
  );
  const [showStarterCards, setShowStarterCards] = useState(false);
  const [cards, setCards] = useState<DraftCard[]>(() => [makeDraftCard(1)]);

  useEffect(() => {
    if (!open) return;
    setTitle("");
    setSubject("");
    setSelectedFolderValue(defaultFolderId ?? "root");
    setShowStarterCards(false);
    setCards([makeDraftCard(1)]);
  }, [open, defaultFolderId]);

  const destinationOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: "root", label: "Library root" },
      ...spaces.map((s) => ({ value: s.id, label: s.name })),
    ];
    if (
      defaultFolderId &&
      !spaces.some((s) => s.id === defaultFolderId) &&
      defaultFolderLabel
    ) {
      opts.splice(1, 0, {
        value: defaultFolderId,
        label: defaultFolderLabel,
      });
    }
    return opts;
  }, [spaces, defaultFolderId, defaultFolderLabel]);

  const effectiveDestination = destinationOptions.some(
    (opt) => opt.value === selectedFolderValue,
  )
    ? selectedFolderValue
    : "root";

  const filledCards = showStarterCards
    ? cards.filter(
        (c) => c.front.trim().length > 0 && c.back.trim().length > 0,
      )
    : [];
  const canSubmit = !isPending && title.trim().length > 0;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleanedTitle = title.trim();
    if (!cleanedTitle || isPending) return;
    const cleanedSubject = subject.trim() || undefined;
    const isBlankStarter = filledCards.length === 0;
    const finalCards = isBlankStarter
      ? [
          {
            id: "c1",
            front: "First card — click Edit to write your question",
            back: "Write your answer here (Markdown & $KaTeX$ supported)",
          },
        ]
      : filledCards.map((c, idx) => ({
          id: `c${idx + 1}`,
          front: c.front.trim(),
          back: c.back.trim(),
        }));

    onConfirm({
      deck: {
        schemaVersion: 1,
        kind: "deck",
        title: cleanedTitle,
        ...(cleanedSubject ? { subject: cleanedSubject } : {}),
        cards: finalCards,
      },
      targetFolderId:
        effectiveDestination === "root" ? null : effectiveDestination,
      openInEditMode: isBlankStarter,
    });
  };

  return (
    <Dialog
      id="create-deck-dialog"
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isPending) onCancel();
      }}
      className="max-w-[440px]! overflow-hidden p-0!"
    >
      <form
        onSubmit={handleSubmit}
        data-testid="create-deck-dialog"
        className="flex max-h-[85dvh] flex-col"
      >
        <DialogHeader
          title="New flashcard deck"
          icon={
            <Layers
              className="h-4 w-4 text-primary-text"
              aria-hidden="true"
            />
          }
          onClose={onCancel}
          closeLabel="Close new deck dialog"
          closeDisabled={isPending}
        />

        <DialogBody>
          <label className="block text-[12px] font-medium text-secondary">
            Title
            <Input
              data-testid="create-deck-title-input"
              data-autofocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Organic Chemistry — Functional Groups"
              maxLength={200}
              autoFocus
              required
              className="mt-1.5"
            />
          </label>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="block text-[12px] font-medium text-secondary">
              <span>Save to</span>
              <Select
                value={effectiveDestination}
                onValueChange={setSelectedFolderValue}
                options={destinationOptions}
                ariaLabel="Destination folder"
                className="mt-1.5"
              />
            </div>

            <label className="block text-[12px] font-medium text-secondary">
              Subject
              <Input
                data-testid="create-deck-subject-input"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Optional"
                maxLength={80}
                className="mt-1.5"
              />
            </label>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowStarterCards((v) => !v)}
              className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[12px] font-medium text-secondary transition-colors hover:text-foreground"
            >
              <ChevronRight
                className={cn(
                  "h-3.5 w-3.5 transition-transform",
                  showStarterCards && "rotate-90",
                )}
                aria-hidden="true"
              />
              <span>Add starter cards</span>
            </button>

            {showStarterCards ? (
              <div className="mt-2.5 space-y-2">
                {cards.map((card, idx) => (
                  <div
                    key={card.uid}
                    className="rounded-lg border border-border bg-surface p-2.5"
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="font-mono text-[11px] text-muted-foreground">
                        Card {idx + 1}
                      </span>
                      {cards.length > 1 ? (
                        <button
                          type="button"
                          aria-label={`Remove card ${idx + 1}`}
                          onClick={() =>
                            setCards((prev) =>
                              prev.filter((item) => item.uid !== card.uid),
                            )
                          }
                          className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:bg-destructive-bg hover:text-destructive"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <Textarea
                        data-testid={`create-deck-front-${idx}`}
                        value={card.front}
                        onChange={(e) =>
                          setCards((prev) =>
                            prev.map((item) =>
                              item.uid === card.uid
                                ? { ...item, front: e.target.value }
                                : item,
                            ),
                          )
                        }
                        rows={2}
                        placeholder="Front"
                        className="resize-y rounded-md bg-background text-[12.5px]"
                      />
                      <Textarea
                        data-testid={`create-deck-back-${idx}`}
                        value={card.back}
                        onChange={(e) =>
                          setCards((prev) =>
                            prev.map((item) =>
                              item.uid === card.uid
                                ? { ...item, back: e.target.value }
                                : item,
                            ),
                          )
                        }
                        rows={2}
                        placeholder="Back"
                        className="resize-y rounded-md bg-background text-[12.5px]"
                      />
                    </div>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setCards((prev) => [...prev, makeDraftCard(prev.length + 1)])
                  }
                  className="h-7 px-2 text-[11.5px]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add another card</span>
                </Button>
              </div>
            ) : null}
          </div>
        </DialogBody>

        <DialogFooter>
          <Button type="button" onClick={onCancel} disabled={isPending}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            data-testid="create-deck-submit"
            disabled={!canSubmit}
          >
            {isPending
              ? "Creating…"
              : filledCards.length > 0
                ? `Create (${filledCards.length})`
                : "Create deck"}
          </Button>
        </DialogFooter>
      </form>
    </Dialog>
  );
}
