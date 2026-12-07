import {
  memo,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from "react";
import {
  useInfiniteQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { FolderOpen } from "kubai-icons-react/line";
import type {
  DocumentList,
  DocumentMetadata,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";
import { MiniFilePreview } from "@/components/mini-file-preview";
import { SpaceIcon } from "@/components/space-icon";
import { documentKeys, listDocuments } from "@/lib/api";
import {
  extractDroppedFiles,
  type DroppedFileEntry,
} from "@/lib/folder-tree";
import { cn } from "@/lib/utils";

const TEMP_SPACE_PREFIX = "__optimistic_space_:";

export const FOLDER_POCKET_WIDTH = 220;
export const FOLDER_POCKET_HEIGHT = 132;

export const FOLDER_POCKET_TILT = 0.70;

function roundCoord(value: number): string {
  return Number(value.toFixed(2)).toString();
}

export function buildFolderPocketPaths(tilt = FOLDER_POCKET_TILT): {
  pocketPath: string;
  topLipPath: string;
} {
  const clampedTilt = Math.max(0, Math.min(1.1, tilt));
  const flare = 10 * clampedTilt;
  const ctrlFlare = 1.1 * flare;

  const leftTopX = roundCoord(11 - flare);
  const leftCtrlX = roundCoord(11 - ctrlFlare);
  const leftCurveMidX = roundCoord(18 - flare);
  const leftTopStartX = roundCoord(28 - flare);

  const rightTopEndX = roundCoord(192 + flare);
  const rightCurveMidX = roundCoord(202 + flare);
  const rightCtrlX = roundCoord(209 + ctrlFlare);
  const rightTopX = roundCoord(209 + flare);

  const topLipPath = `M ${leftTopX} 19 C ${leftCtrlX} 9.5 ${leftCurveMidX} 0 ${leftTopStartX} 0 L 88 0 C 107 0 119 29 140 29 L ${rightTopEndX} 29 C ${rightCurveMidX} 29 ${rightCtrlX} 39.2 ${rightTopX} 46`;
  const pocketPath = `${topLipPath} L 209 114 C 207.5 124.2 200 132 190 132 L 30 132 C 20 132 12.1 124.45 11 114 Z`;

  return { pocketPath, topLipPath };
}

// Tapered 3D smoked-glass front pocket silhouette (wider top tapering smoothly to rounded bottom)
const {
  pocketPath: DEFAULT_FOLDER_POCKET_PATH,
  topLipPath: FOLDER_POCKET_TOP_LIP_PATH,
} = buildFolderPocketPaths(FOLDER_POCKET_TILT);

export const FOLDER_POCKET_PATH = DEFAULT_FOLDER_POCKET_PATH;

type SheetSlot =
  "single" | "duo-front" | "duo-back" | "trio-front" | "trio-mid" | "trio-back";

interface SlottedDoc {
  doc: DocumentMetadata;
  slot: SheetSlot;
}

function arrangePreviewSheets(docs: DocumentMetadata[]): SlottedDoc[] {
  const topThree = docs.slice(0, 3);
  if (topThree.length === 0) return [];
  if (topThree.length === 1) {
    return [{ doc: topThree[0], slot: "single" }];
  }
  if (topThree.length === 2) {
    // Newest document as the hero front-left sheet; second peeks right over the lower lip.
    return [
      { doc: topThree[0], slot: "duo-front" },
      { doc: topThree[1], slot: "duo-back" },
    ];
  }
  // Fanned trio matching the layered front-left -> upright-mid -> tucked-right stack.
  return [
    { doc: topThree[0], slot: "trio-front" },
    { doc: topThree[1], slot: "trio-mid" },
    { doc: topThree[2], slot: "trio-back" },
  ];
}

interface FolderShowcaseCardProps {
  folder: FolderRecord;
  subfolderCount?: number;
  subtreeIds?: Set<string>;
  index: number;
  canFetch: boolean;
  isActiveSpace: boolean;
  onSelectSpace: (spaceId: string) => void;
  onOpenDrive?: (spaceId: string) => void;
  onPrefetchSpace?: (spaceId: string) => void;
  onSelectDocument: (doc: DocumentMetadata) => void;
  onPrefetchDocument?: (doc: DocumentMetadata) => void;
  onDropFilesOnSpace?: (entries: DroppedFileEntry[], spaceId: string) => void;
}

export const FolderShowcaseCard = memo(function FolderShowcaseCard({
  folder,
  subfolderCount = 0,
  subtreeIds,
  index,
  canFetch,
  isActiveSpace,
  onSelectSpace,
  onOpenDrive,
  onPrefetchSpace,
  onSelectDocument,
  onPrefetchDocument,
  onDropFilesOnSpace,
}: FolderShowcaseCardProps) {
  const queryClient = useQueryClient();
  const cardRef = useRef<HTMLElement>(null);
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, "");
  const pocketMaskId = `folder-pocket-mask-${safeId}`;
  const shadowMaskId = `folder-shadow-mask-${safeId}`;
  const rimGradId = `folder-rim-grad-${safeId}`;
  const isTemp = folder.id.startsWith(TEMP_SPACE_PREFIX);
  const isEager = index < 6;
  const [hasEnteredViewport, setHasEnteredViewport] = useState(isEager);
  const [isFileDropOver, setIsFileDropOver] = useState(false);

  useEffect(() => {
    if (isEager && !hasEnteredViewport) {
      setHasEnteredViewport(true);
    }
  }, [isEager, hasEnteredViewport]);

  useEffect(() => {
    if (isEager || hasEnteredViewport) return;
    const node = cardRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setHasEnteredViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setHasEnteredViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: "200px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [isEager, hasEnteredViewport]);

  const listQuery = useInfiniteQuery({
    queryKey: documentKeys.list("", folder.id, true),
    queryFn: ({ pageParam, signal }) =>
      listDocuments("", pageParam, signal, folder.id, {
        includeSubfolders: true,
      }),
    enabled: canFetch && !isTemp && hasEnteredViewport,
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    staleTime: 30_000,
    refetchInterval: isActiveSpace ? 30_000 : false,
    refetchIntervalInBackground: false,
  });

  // Project matching documents from the cached "All Documents" list so folders
  // show their contents immediately with zero flash & full optimistic cache sync.
  const cachedAllData = !listQuery.data
    ? queryClient.getQueryData<InfiniteData<DocumentList>>(
        documentKeys.list("", null),
      )
    : undefined;

  const fallbackFromAll = useMemo(() => {
    if (!cachedAllData) return null;
    const allDocs = cachedAllData.pages.flatMap((page) => page.documents);
    const matching = allDocs.filter((doc) =>
      doc.folderId
        ? subtreeIds
          ? subtreeIds.has(doc.folderId)
          : doc.folderId === folder.id
        : false,
    );
    const allComplete =
      !cachedAllData.pages[cachedAllData.pages.length - 1]?.nextCursor;
    if (matching.length > 0 || allComplete) {
      return matching;
    }
    return null;
  }, [cachedAllData, folder.id, subtreeIds]);

  const documents = useMemo(() => {
    if (listQuery.data) {
      return listQuery.data.pages.flatMap((page) => page.documents);
    }
    return fallbackFromAll ?? [];
  }, [listQuery.data, fallbackFromAll]);

  const hasNextPage = Boolean(listQuery.hasNextPage);
  const isLoadingDocs =
    canFetch &&
    !isTemp &&
    hasEnteredViewport &&
    !listQuery.data &&
    !listQuery.isError &&
    fallbackFromAll === null;

  const slottedDocs = useMemo(
    () => arrangePreviewSheets(documents),
    [documents],
  );

  const countLabel = useMemo(() => {
    if (isLoadingDocs) return null;
    const parts: string[] = [];
    if (subfolderCount > 0) {
      parts.push(
        `${subfolderCount} ${subfolderCount === 1 ? "folder" : "folders"}`,
      );
    }
    if (documents.length > 1 || hasNextPage) {
      parts.push(`${documents.length}${hasNextPage ? "+" : ""} files`);
    } else if (documents.length === 1 && subfolderCount > 0) {
      parts.push("1 file");
    }
    return parts.length > 0 ? parts.join(" · ") : null;
  }, [isLoadingDocs, subfolderCount, documents.length, hasNextPage]);

  const previewsEnabled = canFetch && hasEnteredViewport && !isTemp;

  const handleCardDragOver = (event: DragEvent<HTMLElement>) => {
    if (!onDropFilesOnSpace || isTemp) return;
    if (!Array.from(event.dataTransfer.types ?? []).includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = "copy";
    if (!isFileDropOver) setIsFileDropOver(true);
  };

  const handleCardDragLeave = (event: DragEvent<HTMLElement>) => {
    if (!cardRef.current?.contains(event.relatedTarget as Node | null)) {
      setIsFileDropOver(false);
    }
  };

  const handleCardDrop = async (event: DragEvent<HTMLElement>) => {
    if (!onDropFilesOnSpace || isTemp) return;
    if (!Array.from(event.dataTransfer.types ?? []).includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    setIsFileDropOver(false);
    const entries = await extractDroppedFiles(event.dataTransfer);
    if (entries.length > 0) {
      onDropFilesOnSpace(entries, folder.id);
    }
  };

  return (
    <article
      ref={cardRef}
      data-testid={`folder-card-${folder.id}`}
      data-active={isActiveSpace || isFileDropOver ? "true" : "false"}
      onDragOver={handleCardDragOver}
      onDragLeave={handleCardDragLeave}
      onDrop={(event) => void handleCardDrop(event)}
      className={cn(
        "folder-card group/folder flex flex-col items-center select-none transition-transform",
        isFileDropOver && "scale-[1.03]",
      )}
    >
      <div className="folder-stage relative h-[196px] w-[220px] overflow-visible">
        {/* Shared SVG mask for the smoked-glass front pocket (prevents backdrop-filter bleed in scrolled containers) */}
        <svg
          width="0"
          height="0"
          aria-hidden="true"
          className="pointer-events-none absolute overflow-hidden"
        >
          <defs>
            <mask
              id={pocketMaskId}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width={FOLDER_POCKET_WIDTH}
              height={FOLDER_POCKET_HEIGHT}
            >
              <path d={FOLDER_POCKET_PATH} fill="white" />
            </mask>
          </defs>
        </svg>

        {/* Quantity badge tucked behind the folder base; slides down on hover when > 1 file */}
        {countLabel ? (
          <div
            aria-hidden="true"
            className="folder-count-drawer pointer-events-none absolute bottom-[4px] left-1/2 z-0 whitespace-nowrap rounded-full border border-border/80 bg-surface-elevated/95 px-2.5 py-0.5 text-[11px] font-medium text-secondary tabular-nums shadow-sm backdrop-blur-sm"
          >
            {countLabel}
          </div>
        ) : null}

        {/* Layer 0: Clean upright matte obsidian backplate (no top tab) */}
        <div
          aria-hidden="true"
          className="folder-backplate pointer-events-none absolute bottom-[3px] left-1/2 z-[1] h-[154px] w-[192px] -translate-x-1/2 rounded-[18px]"
        >
          <div className="folder-pocket-crevice absolute inset-x-[10px] top-[24px] h-[34px] rounded-t-[10px]" />
        </div>

        {/* Layer 1: Tucked document sheets (sandwiched between backplate and glass pocket) */}
        {slottedDocs.length > 0 ? (
          <div className="pointer-events-none absolute inset-0 z-10 overflow-visible">
            {slottedDocs.map(({ doc, slot }) => (
              <button
                key={doc.id}
                type="button"
                data-testid={`folder-sheet-${doc.id}`}
                data-slot={slot}
                title={doc.title}
                aria-label={`Open ${doc.title}`}
                onClick={() => onSelectDocument(doc)}
                onMouseEnter={() => onPrefetchDocument?.(doc)}
                onFocus={() => onPrefetchDocument?.(doc)}
                className="folder-sheet pointer-events-auto focus-visible:outline-none"
              >
                <MiniFilePreview document={doc} enabled={previewsEnabled} />
              </button>
            ))}
          </div>
        ) : null}

        {/* Layer 2: Smoked frosted-glass front pocket with left tab & smooth dip */}
        <div className="folder-flap-wrap pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[132px]">
          {/* Silhouette-hugging studio shadow (interior masked out so backdrop-filter blurs live sheets) */}
          <svg
            viewBox={`0 0 ${FOLDER_POCKET_WIDTH} ${FOLDER_POCKET_HEIGHT}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            className="folder-flap-shadow pointer-events-none absolute inset-0 h-full w-full overflow-visible"
          >
            <defs>
              <mask
                id={shadowMaskId}
                maskUnits="userSpaceOnUse"
                x="-60"
                y="-60"
                width="340"
                height="260"
              >
                <rect x="-60" y="-60" width="340" height="260" fill="white" />
                <path d={FOLDER_POCKET_PATH} fill="black" />
              </mask>
            </defs>
            <g mask={`url(#${shadowMaskId})`}>
              <path
                d={FOLDER_POCKET_PATH}
                className="folder-flap-shadow-path"
              />
            </g>
            <path
              d={FOLDER_POCKET_PATH}
              fill="none"
              vectorEffect="non-scaling-stroke"
              className="folder-flap-focus-ring"
            />
          </svg>

          <button
            type="button"
            aria-label={`Open ${folder.name} space`}
            aria-pressed={isActiveSpace}
            onClick={() => onSelectSpace(folder.id)}
            onDoubleClick={() => onOpenDrive?.(folder.id)}
            onMouseEnter={() => onPrefetchSpace?.(folder.id)}
            onFocus={() => onPrefetchSpace?.(folder.id)}
            style={{
              clipPath: `path("${FOLDER_POCKET_PATH}")`,
              mask: `url(#${pocketMaskId})`,
              WebkitMask: `url(#${pocketMaskId})`,
            }}
            className="folder-front-flap pointer-events-auto relative block h-full w-full cursor-pointer border-0 p-0 focus-visible:outline-none"
          >
            <svg
              viewBox={`0 0 ${FOLDER_POCKET_WIDTH} ${FOLDER_POCKET_HEIGHT}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
            >
              <defs>
                <linearGradient id={rimGradId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" className="folder-rim-stop-top" />
                  <stop offset="40%" className="folder-rim-stop-mid" />
                  <stop offset="84%" className="folder-rim-stop-lower" />
                  <stop offset="100%" className="folder-rim-stop-bottom" />
                </linearGradient>
              </defs>
              <path
                d={FOLDER_POCKET_PATH}
                fill="none"
                stroke={`url(#${rimGradId})`}
                strokeWidth="2.2"
                vectorEffect="non-scaling-stroke"
                className="folder-pocket-rim"
              />
            </svg>
            <span
              title={folder.name}
              className="pointer-events-none absolute top-[11px] left-[16px] flex max-w-[88px] items-center gap-1.5 text-left"
            >
              {isActiveSpace ? (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary shadow-[0_0_6px_var(--accent)]"
                  aria-hidden="true"
                />
              ) : null}
              <SpaceIcon
                icon={folder.icon}
                className="h-3.5 w-3.5 shrink-0 text-white/80"
                emojiClassName="shrink-0 text-[12px] leading-none"
                showFallbackFolder={false}
              />
              <span className="truncate text-[12px] leading-tight font-medium tracking-[-0.01em] text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)]">
                {folder.name}
              </span>
            </span>

            {isFileDropOver ? (
              <span className="pointer-events-none absolute inset-x-0 bottom-3.5 text-center text-[11px] font-semibold text-emerald-300 drop-shadow-[0_1px_3px_rgba(0,0,0,0.8)]">
                Drop to upload
              </span>
            ) : null}
          </button>

          {onOpenDrive && !isTemp ? (
            <button
              type="button"
              data-testid={`open-drive-${folder.id}`}
              aria-label={`Browse ${folder.name} drive`}
              title={`Open ${folder.name} Drive`}
              onClick={(event) => {
                event.stopPropagation();
                onOpenDrive(folder.id);
              }}
              className="pointer-events-auto absolute right-4 bottom-2.5 z-30 inline-flex cursor-pointer items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 text-[10.5px] font-medium text-white/90 opacity-0 backdrop-blur-sm transition-opacity group-hover/folder:opacity-100 hover:border-primary/70 hover:bg-black/75 focus:opacity-100"
            >
              <FolderOpen className="h-2.5 w-2.5" trigger="parent" aria-hidden="true" />
              <span>Drive</span>
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
});
