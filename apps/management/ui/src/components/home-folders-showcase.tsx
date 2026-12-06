import { FolderPlus, Plus } from "lucide-react";
import type {
  DocumentMetadata,
  FolderRecord,
} from "../../../../../packages/contracts/src/index";
import {
  FOLDER_POCKET_HEIGHT,
  FOLDER_POCKET_PATH,
  FOLDER_POCKET_WIDTH,
  FolderShowcaseCard,
} from "@/components/folder-showcase-card";
import { BonsaiMark } from "@/components/ui/bonsai-mark";
import { Button } from "@/components/ui/button";

interface HomeFoldersShowcaseProps {
  spaces: FolderRecord[];
  activeSpaceId: string | null;
  canFetch: boolean;
  isFoldersLoading: boolean;
  userName?: string | null;
  onSelectSpace: (spaceId: string) => void;
  onPrefetchSpace?: (spaceId: string) => void;
  onSelectDocument: (doc: DocumentMetadata) => void;
  onPrefetchDocument?: (doc: DocumentMetadata) => void;
  onCreateSpace: () => void;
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
  activeSpaceId,
  canFetch,
  isFoldersLoading,
  userName,
  onSelectSpace,
  onPrefetchSpace,
  onSelectDocument,
  onPrefetchDocument,
  onCreateSpace,
}: HomeFoldersShowcaseProps) {
  const firstName = userName?.trim().split(/\s+/)[0] || null;

  if (isFoldersLoading && spaces.length === 0) {
    return (
      <div
        data-testid="home-folders-showcase"
        className="library-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-7 sm:px-8 sm:py-9 lg:px-8"
      >
        <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-8">
          <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-5">
            <div className="flex items-center gap-3.5">
              <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary-border bg-primary-soft text-primary-text">
                <BonsaiMark className="h-5 w-5" />
              </div>
              <div className="flex flex-col gap-1">
                <h1 className="m-0 text-[18px] font-semibold tracking-[-0.02em] text-foreground">
                  Your Spaces
                </h1>
                <p className="m-0 text-[12.5px] text-secondary">
                  Loading your study folders…
                </p>
              </div>
            </div>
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
        <div
          data-testid="folder-empty-state"
          className="m-auto flex max-w-[420px] flex-col items-center text-center"
        >
          <div className="relative mb-6 flex items-center justify-center">
            <div
              aria-hidden="true"
              className="relative h-[94px] w-[116px] overflow-visible"
            >
              {/* Upright matte backplate */}
              <div className="folder-backplate absolute bottom-[2px] left-1/2 h-[82px] w-[87.27%] -translate-x-1/2 rounded-[11px]" />
              {/* Miniature blank tucked sheet hint */}
              <div className="folder-empty-sheet absolute bottom-[14px] left-1/2 h-[72px] w-[58px] -translate-x-[56%] -rotate-6 rounded-[7px]" />
              {/* Smoked-glass front pocket silhouette */}
              <svg
                viewBox={`0 0 ${FOLDER_POCKET_WIDTH} ${FOLDER_POCKET_HEIGHT}`}
                preserveAspectRatio="none"
                className="folder-empty-pocket absolute inset-x-0 bottom-0 h-[70px] w-full"
              >
                <path
                  d={FOLDER_POCKET_PATH}
                  className="folder-empty-pocket-path"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            </div>
            <span className="absolute -right-2 -bottom-1.5 inline-flex h-8 w-8 items-center justify-center rounded-xl border border-primary-border bg-primary-soft text-primary-text shadow-xs">
              <BonsaiMark className="h-4 w-4" />
            </span>
          </div>

          <h2 className="mt-0 mb-2 text-xl font-medium tracking-[-0.3px] text-foreground">
            Your study buddy
          </h2>
          <p className="m-0 mb-6 text-[13px] leading-[1.7] text-secondary">
            {firstName ? `Welcome, ${firstName}. ` : ""}
            Create a Space to organize your study guides, interactive notes, and
            quizzes, or select a file from the sidebar.
          </p>

          <Button
            type="button"
            variant="primary"
            onClick={onCreateSpace}
            className="px-4 py-2"
          >
            <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Space</span>
          </Button>
        </div>
      </div>
    );
  }

  const spaceCountLabel = `${spaces.length} ${spaces.length === 1 ? "space" : "spaces"}`;

  return (
    <div
      data-testid="home-folders-showcase"
      className="library-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-5 py-7 sm:px-8 sm:py-9 lg:px-10"
    >
      <div className="mx-auto flex w-full max-w-[1160px] flex-col gap-9">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border/70 pb-5">
          <div className="flex min-w-0 items-center gap-3.5">
            <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary-border bg-primary-soft text-primary-text">
              <BonsaiMark className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="m-0 truncate text-[18px] font-semibold tracking-[-0.02em] text-foreground">
                Your Spaces
              </h1>
              <p className="m-0 mt-0.5 truncate text-[12.5px] text-secondary tabular-nums">
                {firstName
                  ? `Welcome back, ${firstName} · ${spaceCountLabel}`
                  : spaceCountLabel}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="default"
            onClick={onCreateSpace}
            className="shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Space</span>
          </Button>
        </header>

        <div className="grid grid-cols-1 gap-x-6 gap-y-10 pb-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 xl:gap-y-12">
          {spaces.map((space, index) => (
            <FolderShowcaseCard
              key={space.id}
              folder={space}
              index={index}
              canFetch={canFetch}
              isActiveSpace={space.id === activeSpaceId}
              onSelectSpace={onSelectSpace}
              onPrefetchSpace={onPrefetchSpace}
              onSelectDocument={onSelectDocument}
              onPrefetchDocument={onPrefetchDocument}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
