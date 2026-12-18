import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Layers } from "lucide-react";
import { Search } from "kubai-icons-react/line";
import type {
  DocumentMetadata,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";
import { EmptyBonsaiState } from "@/components/empty-bonsai-state";
import {
  FOLDER_POCKET_HEIGHT,
  FOLDER_POCKET_PATH,
  FOLDER_POCKET_WIDTH,
  FolderShowcaseCard,
} from "@/components/folder-showcase-card";
import { Button } from "@/components/ui/button";
import { listExams } from "@/lib/api";
import {
  buildFolderTreeIndex,
  type DroppedFileEntry,
} from "@/lib/folder-tree";
import { pickHomeGreeting } from "@/lib/home-greetings";

interface HomeFoldersShowcaseProps {
  spaces: FolderRecord[];
  allFolders: FolderRecord[];
  activeSpaceId: string | null;
  canFetch: boolean;
  isFoldersLoading: boolean;
  isUploading?: boolean;
  userName?: string | null;
  dueFlashcardsCount?: number;
  onOpenReviewDue?: () => void;
  onPrefetchReviewDue?: () => void;
  onOpenTagsRepository?: (tag?: string) => void;
  onSelectSpace: (spaceId: string) => void;
  onOpenDrive: (spaceId: string, folderId?: string) => void;
  onPrefetchSpace?: (spaceId: string) => void;
  onSelectDocument: (doc: DocumentMetadata) => void;
  onPrefetchDocument?: (doc: DocumentMetadata) => void;
  onCreateSpace: () => void;
  onUploadEntries: (
    entries: DroppedFileEntry[],
    targetFolderId: string | null,
  ) => void;
  onTriggerUploadToFolder: (targetFolderId: string | null) => void;
  onTriggerFolderUploadToFolder?: (targetFolderId: string | null) => void;
  onCreateDeck?: (targetFolderId: string | null) => void;
  onCreateNote?: (targetFolderId: string | null) => void;
  onOpenAiBridge?: (targetFolderId: string | null) => void;
  onImportFlashcards?: (targetFolderId: string | null) => void;
  onOpenCameraSnap?: (targetFolderId: string | null) => void;
}

function FolderSkeletonGrid() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading spaces"
      className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
    >
      {Array.from({ length: 4 }).map((_, idx) => (
        <div key={idx} className="flex flex-col items-center">
          <div className="relative h-[196px] w-[220px]">
            {/* Upright backplate skeleton */}
            <div className="skeleton-block absolute bottom-[3px] left-1/2 h-[154px] w-[192px] -translate-x-1/2 rounded-[18px]" />
            {/* Tapered left-tabbed smoked pocket skeleton */}
            <svg
              viewBox={`0 0 ${FOLDER_POCKET_WIDTH} ${FOLDER_POCKET_HEIGHT}`}
              preserveAspectRatio="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[132px] w-full"
            >
              <path
                d={FOLDER_POCKET_PATH}
                className="folder-skeleton-pocket"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
          </div>
          <div className="skeleton-block mt-2.5 h-3.5 w-24 rounded-md" />
          <div className="skeleton-block mt-1.5 h-2.5 w-14 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function HomeFoldersShowcase({
  spaces,
  allFolders,
  activeSpaceId,
  canFetch,
  isFoldersLoading,
  isUploading = false,
  userName,
  dueFlashcardsCount = 0,
  onOpenReviewDue,
  onPrefetchReviewDue,
  onOpenTagsRepository,
  onSelectSpace,
  onOpenDrive,
  onPrefetchSpace,
  onSelectDocument,
  onPrefetchDocument,
  onCreateSpace,
  onUploadEntries,
  onTriggerUploadToFolder,
  onTriggerFolderUploadToFolder,
  onCreateDeck,
  onCreateNote,
  onOpenAiBridge,
  onImportFlashcards,
  onOpenCameraSnap,
}: HomeFoldersShowcaseProps) {
  const firstName = userName?.trim().split(/\s+/)[0] || null;
  const [greetingSeed] = useState(() => Math.random());
  const upcomingExamsQuery = useQuery({
    queryKey: ["exams", "upcoming"],
    queryFn: ({ signal }) => listExams({ status: "upcoming" }, signal),
    enabled: canFetch,
    staleTime: 5 * 60_000,
  });
  const hasUpcomingExam = useMemo(() => {
    const exams = upcomingExamsQuery.data?.exams ?? [];
    return exams.some(
      (exam) =>
        exam.daysUntilExam === null ||
        (exam.daysUntilExam >= 0 && exam.daysUntilExam <= 14),
    );
  }, [upcomingExamsQuery.data?.exams]);
  const greeting = useMemo(
    () =>
      pickHomeGreeting({
        firstName,
        hasUpcomingExam,
        seed: greetingSeed,
      }),
    [firstName, hasUpcomingExam, greetingSeed],
  );
  const folderTree = useMemo(
    () => buildFolderTreeIndex(allFolders),
    [allFolders],
  );

  if (isFoldersLoading && spaces.length === 0) {
    return (
      <div
        data-testid="home-folders-showcase"
        className="library-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-7 sm:px-8 sm:py-9 lg:px-8"
      >
        <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-8">
          <header className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="font-wordmark m-0 text-[26px] leading-[1.18] text-foreground sm:text-[30px]">
              {greeting}
            </h1>
          </header>
          <FolderSkeletonGrid />
        </div>
      </div>
    );
  }

  if (!isFoldersLoading && spaces.length === 0) {
    return (
      <div
        data-testid="home-folders-showcase"
        className="library-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-6 sm:p-10"
      >
        <EmptyBonsaiState
          testId="folder-empty-state"
          title="Drop files here"
          className="m-auto max-w-[420px]"
          newMenuProps={{
            testId: "home-empty-new-btn",
            menuTestIdPrefix: "home-empty-new-menu",
            isUploading,
            onCreateSpace,
            onCreateDeck: onCreateDeck ? () => onCreateDeck(null) : undefined,
            onCreateNote: onCreateNote ? () => onCreateNote(null) : undefined,
            onOpenAiBridge: onOpenAiBridge
              ? () => onOpenAiBridge(null)
              : undefined,
            onUploadFiles: () => onTriggerUploadToFolder(null),
            onUploadFolder: onTriggerFolderUploadToFolder
              ? () => onTriggerFolderUploadToFolder(null)
              : undefined,
            onImportFlashcards: onImportFlashcards
              ? () => onImportFlashcards(null)
              : undefined,
            onOpenCameraSnap: onOpenCameraSnap
              ? () => onOpenCameraSnap(null)
              : undefined,
          }}
          footer={
            dueFlashcardsCount > 0 && onOpenReviewDue ? (
              <Button
                type="button"
                variant="primary"
                data-testid="home-review-due-btn"
                onClick={onOpenReviewDue}
                onMouseEnter={onPrefetchReviewDue}
                onFocus={onPrefetchReviewDue}
                className="px-4 py-2"
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Review Due ({dueFlashcardsCount})</span>
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  const showReviewDue = dueFlashcardsCount > 0 && Boolean(onOpenReviewDue);
  const showSearch = Boolean(onOpenTagsRepository);
  const hasHeaderActions = showReviewDue || showSearch;

  return (
    <div
      data-testid="home-folders-showcase"
      className="library-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-7 sm:px-8 sm:py-9 lg:px-10"
    >
      <div className="bonsai-text-scale @container mx-auto flex w-full max-w-[1160px] flex-col gap-9">
        <header className="flex flex-col gap-4 @2xl:flex-row @2xl:items-center @2xl:justify-between">
          <h1 className="font-wordmark m-0 min-w-0 text-[26px] leading-[1.18] text-foreground sm:text-[30px] @2xl:truncate">
            {greeting}
          </h1>

          {hasHeaderActions ? (
            <div className="flex w-full flex-wrap items-center gap-2 @2xl:w-auto @2xl:shrink-0 @2xl:flex-nowrap">
              {showReviewDue && onOpenReviewDue ? (
                <Button
                  type="button"
                  variant="primary"
                  data-testid="home-review-due-btn"
                  onClick={onOpenReviewDue}
                  onMouseEnter={onPrefetchReviewDue}
                  onFocus={onPrefetchReviewDue}
                  className="flex-1 @2xl:flex-initial @2xl:shrink-0"
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Review Due ({dueFlashcardsCount})</span>
                </Button>
              ) : null}
              {showSearch && onOpenTagsRepository ? (
                <Button
                  type="button"
                  variant="default"
                  data-testid="home-open-hashtags-btn"
                  onClick={() => onOpenTagsRepository()}
                  className="flex-1 @2xl:flex-initial @2xl:shrink-0"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Search</span>
                </Button>
              ) : null}
            </div>
          ) : null}
        </header>

        <div className="grid grid-cols-1 gap-x-6 gap-y-10 pb-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 xl:gap-y-12">
          {spaces.map((space, index) => {
            const subtreeIds = folderTree.getSubtreeIds(space.id);
            const subfolderCount = Math.max(0, subtreeIds.size - 1);
            return (
              <FolderShowcaseCard
                key={space.id}
                folder={space}
                subfolderCount={subfolderCount}
                subtreeIds={subtreeIds}
                index={index}
                canFetch={canFetch}
                isActiveSpace={space.id === activeSpaceId}
                onSelectSpace={onSelectSpace}
                onOpenDrive={(spaceId) => onOpenDrive(spaceId)}
                onPrefetchSpace={onPrefetchSpace}
                onSelectDocument={onSelectDocument}
                onPrefetchDocument={onPrefetchDocument}
                onDropFilesOnSpace={(entries, spaceId) =>
                  onUploadEntries(entries, spaceId)
                }
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
