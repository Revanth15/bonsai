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

const FOLDER_BACKPLATE_WIDTH = 192;
const FOLDER_BACKPLATE_HEIGHT = 154;

interface Point2D {
  x: number;
  y: number;
}

interface SuspendedWebSpec {
  id: string;
  hub: Point2D;
  anchors: readonly Point2D[];
  rings: readonly {
    ratio: number;
    inwardPull: number;
    fromAnchor?: number;
    toAnchor?: number;
  }[];
}

interface CeilingSwagSpec {
  id: string;
  outerStart: Point2D;
  outerCtrl: Point2D;
  outerEnd: Point2D;
  innerStart: Point2D;
  innerCtrl: Point2D;
  innerEnd: Point2D;
  rungTs: readonly number[];
  drops: readonly { tOuter: number; length: number }[];
}

interface CobwebVariant {
  suspended?: readonly SuspendedWebSpec[];
  swags?: readonly CeilingSwagSpec[];
}

function hashFolderSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function seededUnit(seed: number, step: number): number {
  let x = (seed ^ Math.imul(step + 1, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x85ebca6b) >>> 0;
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35) >>> 0;
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

function evalQuad(a: Point2D, c: Point2D, b: Point2D, t: number): Point2D {
  const mt = 1 - t;
  return {
    x: mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x,
    y: mt * mt * a.y + 2 * mt * t * c.y + t * t * b.y,
  };
}

const COBWEB_VARIANTS: readonly CobwebVariant[] = [
  // Variant 0: Reference-style ceiling swag in top-right with 2 vertical dangling threads
  {
    swags: [
      {
        id: "top-right-swag",
        outerStart: { x: 112, y: 0 },
        outerCtrl: { x: 150, y: 20 },
        outerEnd: { x: 192, y: 11 },
        innerStart: { x: 146, y: 0 },
        innerCtrl: { x: 170, y: 14 },
        innerEnd: { x: 192, y: 11 },
        rungTs: [0.16, 0.34, 0.54, 0.74],
        drops: [
          { tOuter: 0.44, length: 24 },
          { tOuter: 0.58, length: 13 },
        ],
      },
    ],
  },
  // Variant 1: Reference-style suspended corner web in top-right (floating hub + long guy-lines dipping behind glass)
  {
    suspended: [
      {
        id: "top-right-suspended",
        hub: { x: 168, y: 21 },
        anchors: [
          { x: 116, y: 0 },
          { x: 148, y: 0 },
          { x: 170, y: 0 },
          { x: 189, y: 6 },
          { x: 192, y: 24 },
          { x: 192, y: 42 },
          { x: 192, y: 64 },
        ],
        rings: [
          { ratio: 0.32, inwardPull: 0.24, fromAnchor: 1, toAnchor: 5 },
          { ratio: 0.56, inwardPull: 0.25, fromAnchor: 1, toAnchor: 5 },
          { ratio: 0.8, inwardPull: 0.24, fromAnchor: 2, toAnchor: 5 },
        ],
      },
    ],
  },
  // Variant 2: Compact ceiling swag centered over the pocket dip + single tiny corner guy-line
  {
    swags: [
      {
        id: "center-dip-swag",
        outerStart: { x: 76, y: 0 },
        outerCtrl: { x: 112, y: 22 },
        outerEnd: { x: 152, y: 8 },
        innerStart: { x: 104, y: 0 },
        innerCtrl: { x: 128, y: 15 },
        innerEnd: { x: 152, y: 8 },
        rungTs: [0.18, 0.38, 0.6, 0.8],
        drops: [{ tOuter: 0.48, length: 19 }],
      },
    ],
    suspended: [
      {
        id: "tiny-right-wing",
        hub: { x: 180, y: 12 },
        anchors: [
          { x: 164, y: 0 },
          { x: 184, y: 0 },
          { x: 192, y: 16 },
        ],
        rings: [{ ratio: 0.55, inwardPull: 0.22 }],
      },
    ],
  },
  // Variant 3: Suspended right-wall bridge web straddling the frosted pocket rim
  {
    suspended: [
      {
        id: "right-rim-suspended",
        hub: { x: 166, y: 39 },
        anchors: [
          { x: 148, y: 0 },
          { x: 180, y: 16 },
          { x: 192, y: 30 },
          { x: 192, y: 46 },
          { x: 192, y: 74 },
        ],
        rings: [
          { ratio: 0.34, inwardPull: 0.24, fromAnchor: 1, toAnchor: 3 },
          { ratio: 0.62, inwardPull: 0.24, fromAnchor: 1, toAnchor: 3 },
          { ratio: 0.86, inwardPull: 0.22, fromAnchor: 1, toAnchor: 3 },
        ],
      },
    ],
    swags: [
      {
        id: "top-right-tiny-swag",
        outerStart: { x: 156, y: 0 },
        outerCtrl: { x: 175, y: 11 },
        outerEnd: { x: 191, y: 6 },
        innerStart: { x: 172, y: 0 },
        innerCtrl: { x: 182, y: 7 },
        innerEnd: { x: 191, y: 6 },
        rungTs: [0.28, 0.6],
        drops: [{ tOuter: 0.42, length: 14 }],
      },
    ],
  },
  // Variant 4: Suspended upper-left corner web (above the tab) + subtle top-right hanging thread
  {
    suspended: [
      {
        id: "top-left-suspended",
        hub: { x: 24, y: 14 },
        anchors: [
          { x: 0, y: 27 },
          { x: 0, y: 14 },
          { x: 8, y: 0 },
          { x: 28, y: 0 },
          { x: 56, y: 0 },
        ],
        rings: [
          { ratio: 0.34, inwardPull: 0.23, fromAnchor: 1, toAnchor: 3 },
          { ratio: 0.62, inwardPull: 0.24, fromAnchor: 1, toAnchor: 3 },
          { ratio: 0.86, inwardPull: 0.22, fromAnchor: 1, toAnchor: 3 },
        ],
      },
    ],
    swags: [
      {
        id: "right-wisp-swag",
        outerStart: { x: 150, y: 0 },
        outerCtrl: { x: 170, y: 13 },
        outerEnd: { x: 191, y: 7 },
        innerStart: { x: 168, y: 0 },
        innerCtrl: { x: 180, y: 8 },
        innerEnd: { x: 191, y: 7 },
        rungTs: [0.3, 0.62],
        drops: [{ tOuter: 0.5, length: 17 }],
      },
    ],
  },
  // Variant 5: Asymmetric twin — small suspended corner web + gentle ceiling filament with double drop
  {
    suspended: [
      {
        id: "mini-corner-suspended",
        hub: { x: 172, y: 18 },
        anchors: [
          { x: 140, y: 0 },
          { x: 164, y: 0 },
          { x: 184, y: 4 },
          { x: 192, y: 22 },
          { x: 192, y: 48 },
        ],
        rings: [
          { ratio: 0.35, inwardPull: 0.24, fromAnchor: 1, toAnchor: 3 },
          { ratio: 0.65, inwardPull: 0.24, fromAnchor: 1, toAnchor: 3 },
          { ratio: 0.88, inwardPull: 0.22, fromAnchor: 1, toAnchor: 3 },
        ],
      },
    ],
    swags: [
      {
        id: "center-thread-swag",
        outerStart: { x: 96, y: 0 },
        outerCtrl: { x: 120, y: 15 },
        outerEnd: { x: 146, y: 2 },
        innerStart: { x: 118, y: 0 },
        innerCtrl: { x: 132, y: 9 },
        innerEnd: { x: 146, y: 2 },
        rungTs: [0.32, 0.64],
        drops: [
          { tOuter: 0.42, length: 22 },
          { tOuter: 0.56, length: 12 },
        ],
      },
    ],
  },
];

function buildSuspendedWebPaths(
  spec: SuspendedWebSpec,
  seed: number,
  webIndex: number,
): { spokes: string[]; rings: string[] } {
  const hx = spec.hub.x + (seededUnit(seed, webIndex * 19 + 1) - 0.5) * 4;
  const hy = spec.hub.y + (seededUnit(seed, webIndex * 19 + 2) - 0.5) * 3;

  const anchors = spec.anchors.map((a, idx) => {
    const isWallX = a.x === 0 || a.x === FOLDER_BACKPLATE_WIDTH;
    const isWallY = a.y === 0;
    return {
      x: isWallX ? a.x : a.x + (seededUnit(seed, webIndex * 41 + idx * 2) - 0.5) * 4,
      y: isWallY ? a.y : a.y + (seededUnit(seed, webIndex * 41 + idx * 2 + 1) - 0.5) * 4,
    };
  });

  const spokes = anchors.map(
    (a) =>
      `M ${roundCoord(hx)} ${roundCoord(hy)} L ${roundCoord(a.x)} ${roundCoord(a.y)}`,
  );

  const rings: string[] = [];
  for (const ring of spec.rings) {
    const startIdx = ring.fromAnchor ?? 0;
    const endIdx = ring.toAnchor ?? anchors.length - 1;
    for (let i = startIdx; i < endIdx; i++) {
      const a = anchors[i];
      const b = anchors[i + 1];
      const ax = hx + (a.x - hx) * ring.ratio;
      const ay = hy + (a.y - hy) * ring.ratio;
      const bx = hx + (b.x - hx) * ring.ratio;
      const by = hy + (b.y - hy) * ring.ratio;
      const midX = (ax + bx) / 2;
      const midY = (ay + by) / 2;
      const ctrlX = midX - (midX - hx) * ring.inwardPull;
      const ctrlY = midY - (midY - hy) * ring.inwardPull;
      rings.push(
        `M ${roundCoord(ax)} ${roundCoord(ay)} Q ${roundCoord(ctrlX)} ${roundCoord(ctrlY)} ${roundCoord(bx)} ${roundCoord(by)}`,
      );
    }
  }

  return { spokes, rings };
}

function buildCeilingSwagPaths(
  spec: CeilingSwagSpec,
  seed: number,
  swagIndex: number,
): { primaries: string[]; rungs: string[] } {
  const shiftX = (seededUnit(seed, swagIndex * 23 + 3) - 0.5) * 6;
  const shiftY = (seededUnit(seed, swagIndex * 23 + 4) - 0.5) * 3;
  const clampX = (x: number) => Math.max(0, Math.min(FOLDER_BACKPLATE_WIDTH, x));

  const outerStart = { x: clampX(spec.outerStart.x + shiftX), y: spec.outerStart.y };
  const outerCtrl = {
    x: clampX(spec.outerCtrl.x + shiftX),
    y: spec.outerCtrl.y + shiftY,
  };
  const outerEnd = { x: clampX(spec.outerEnd.x + shiftX), y: spec.outerEnd.y };

  const innerStart = { x: clampX(spec.innerStart.x + shiftX), y: spec.innerStart.y };
  const innerCtrl = {
    x: clampX(spec.innerCtrl.x + shiftX),
    y: spec.innerCtrl.y + shiftY,
  };
  const innerEnd = { x: clampX(spec.innerEnd.x + shiftX), y: spec.innerEnd.y };

  const primaries = [
    `M ${roundCoord(outerStart.x)} ${roundCoord(outerStart.y)} Q ${roundCoord(outerCtrl.x)} ${roundCoord(outerCtrl.y)} ${roundCoord(outerEnd.x)} ${roundCoord(outerEnd.y)}`,
    `M ${roundCoord(innerStart.x)} ${roundCoord(innerStart.y)} Q ${roundCoord(innerCtrl.x)} ${roundCoord(innerCtrl.y)} ${roundCoord(innerEnd.x)} ${roundCoord(innerEnd.y)}`,
  ];

  // Vertical dangling threads hanging straight down from the outer sweeping arc
  for (let dIdx = 0; dIdx < spec.drops.length; dIdx++) {
    const drop = spec.drops[dIdx];
    const tJitter = (seededUnit(seed, swagIndex * 37 + dIdx * 2) - 0.5) * 0.05;
    const lenScale = 0.88 + seededUnit(seed, swagIndex * 37 + dIdx * 2 + 1) * 0.24;
    const p = evalQuad(
      outerStart,
      outerCtrl,
      outerEnd,
      Math.max(0.15, Math.min(0.85, drop.tOuter + tJitter)),
    );
    primaries.push(
      `M ${roundCoord(p.x)} ${roundCoord(p.y)} L ${roundCoord(p.x)} ${roundCoord(p.y + drop.length * lenScale)}`,
    );
  }

  // Curved cross-rungs bridging the inner arc to the outer arc
  const rungs = spec.rungTs.map((t) => {
    const pIn = evalQuad(innerStart, innerCtrl, innerEnd, t);
    const tOut = 0.34 + t * 0.62;
    const pOut = evalQuad(outerStart, outerCtrl, outerEnd, tOut);
    const midX = (pIn.x + pOut.x) / 2 - 1.4;
    const midY = (pIn.y + pOut.y) / 2 + 1.2;
    return `M ${roundCoord(pIn.x)} ${roundCoord(pIn.y)} Q ${roundCoord(midX)} ${roundCoord(midY)} ${roundCoord(pOut.x)} ${roundCoord(pOut.y)}`;
  });

  return { primaries, rungs };
}

const COBWEB_VARIANT_ORDER = [0, 1, 4, 2, 3, 5] as const;

function EmptyFolderCobwebs({
  folderId,
  index,
  clipId,
}: {
  folderId: string;
  index: number;
  clipId: string;
}) {
  const blurId = `${clipId}-blur`;
  const maskBlurId = `${clipId}-mask-blur`;

  const { variantIdx, spokePaths, ringPaths } = useMemo(() => {
    const seed = hashFolderSeed(folderId);
    const idx =
      COBWEB_VARIANT_ORDER[Math.abs(index) % COBWEB_VARIANT_ORDER.length];
    const variant = COBWEB_VARIANTS[idx];
    const allSpokes: string[] = [];
    const allRings: string[] = [];

    variant.suspended?.forEach((spec, wIdx) => {
      const built = buildSuspendedWebPaths(spec, seed, wIdx);
      allSpokes.push(...built.spokes);
      allRings.push(...built.rings);
    });

    variant.swags?.forEach((spec, sIdx) => {
      const built = buildCeilingSwagPaths(spec, seed, sIdx);
      allSpokes.push(...built.primaries);
      allRings.push(...built.rungs);
    });

    return {
      variantIdx: idx,
      spokePaths: allSpokes,
      ringPaths: allRings,
    };
  }, [folderId, index]);

  const renderStrands = (prefix: string) => (
    <>
      {spokePaths.map((d, idx) => (
        <path
          key={`${prefix}-spoke-${idx}`}
          d={d}
          className="folder-cobweb-spoke"
        />
      ))}
      {ringPaths.map((d, idx) => (
        <path
          key={`${prefix}-ring-${idx}`}
          d={d}
          className="folder-cobweb-ring"
        />
      ))}
    </>
  );

  return (
    <div
      aria-hidden="true"
      data-testid={`folder-cobwebs-${folderId}`}
      data-cobweb-variant={variantIdx}
      className="folder-cobwebs pointer-events-none absolute bottom-[3px] left-1/2 z-[8] h-[154px] w-[192px] -translate-x-1/2 overflow-hidden rounded-[18px]"
    >
      <svg
        viewBox={`0 0 ${FOLDER_BACKPLATE_WIDTH} ${FOLDER_BACKPLATE_HEIGHT}`}
        className="h-full w-full"
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <defs>
          <filter id={maskBlurId} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
          <filter id={blurId} x="-15%" y="-15%" width="130%" height="130%">
            <feGaussianBlur stdDeviation="1.1" />
          </filter>
          {/* Softly feathered mask recessed ~11px below the resting rim so hovering never exposes a hard seam */}
          <mask
            id={clipId}
            maskUnits="userSpaceOnUse"
            x="0"
            y="0"
            width={FOLDER_BACKPLATE_WIDTH}
            height={FOLDER_BACKPLATE_HEIGHT}
          >
            <path
              d={FOLDER_POCKET_PATH}
              transform="translate(-14 36)"
              fill="white"
              filter={`url(#${maskBlurId})`}
            />
          </mask>
        </defs>
        {/* Crisp silk visible in the open mouth and continuing behind the glass */}
        <g className="folder-cobweb-open">{renderStrands("open")}</g>
        {/* Softly boosted silk deep behind the frosted translucent pocket so it reads through blur(8.5px) */}
        <g
          mask={`url(#${clipId})`}
          filter={`url(#${blurId})`}
          className="folder-cobweb-pocket"
        >
          <g className="folder-cobweb-pocket-halo">{renderStrands("halo")}</g>
          <g className="folder-cobweb-pocket-core">{renderStrands("core")}</g>
        </g>
      </svg>
    </div>
  );
}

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
  const cobwebClipId = `folder-cobweb-clip-${safeId}`;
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
  const isEmptyFolder =
    canFetch &&
    !isLoadingDocs &&
    !listQuery.isError &&
    documents.length === 0 &&
    subfolderCount === 0 &&
    !hasNextPage;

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
        ) : isEmptyFolder ? (
          <EmptyFolderCobwebs
            folderId={folder.id}
            index={index}
            clipId={cobwebClipId}
          />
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
