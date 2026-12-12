"use client";

import { useEffect, useRef, useState } from "react";
import {
  clampSpriteConfig,
  getInitialPhase,
  getSpriteFrameRect,
  stepSpriteFrame,
  type SpriteAnimationConfig,
  type SpriteFrameOrder,
  type SpriteFrameRect,
  type SpriteLoopMode,
  type SpritePlaybackPhase,
  type SpriteStepState,
} from "@/lib/sprite-math";

export {
  clampSpriteConfig,
  getInitialPhase,
  getSpriteFrameRect,
  stepSpriteFrame,
  type SpriteAnimationConfig,
  type SpriteFrameOrder,
  type SpriteFrameRect,
  type SpriteLoopMode,
  type SpritePlaybackPhase,
  type SpriteStepState,
};

export interface SpriteAnimatorProps {
  /** URL, Object URL, or Data URL of a single sprite sheet image */
  src: string;
  /** Number of columns in the sprite sheet grid */
  columns: number;
  /** Number of rows in the sprite sheet grid */
  rows: number;
  /** Active frame count (defaults to rows * columns) */
  totalFrames?: number;
  /** Playback speed in frames per second */
  fps?: number;
  /** Whether playback is currently running */
  playing?: boolean;
  /** Playback mode, including intro-once then continuous loop */
  loopMode?: SpriteLoopMode;
  /** 1-indexed first frame of the continuous loop (for intro-then-loop) */
  loopStartFrame?: number;
  /** 1-indexed last frame of the continuous loop (for intro-then-loop) */
  loopEndFrame?: number;
  /** Frame reading order across the grid */
  frameOrder?: SpriteFrameOrder;
  /** Disable smoothing for crisp pixel art */
  pixelated?: boolean;
  /** Controlled 1-indexed frame jump (e.g. from scrubbing or clicking a grid cell) */
  seekFrame?: number;
  /** Monotonic counter incremented when seeking manually */
  seekNonce?: number;
  /** Monotonic counter incremented to replay from frame 1 */
  replayKey?: number;
  /** Optional explicit scale multiplier; null/undefined fits the container */
  scale?: number | null;
  /** Callback when the rendered 1-indexed frame or phase changes */
  onFrameChange?: (frame: number, phase: SpritePlaybackPhase) => void;
  /** Callback once the sprite image loads with its natural dimensions */
  onImageLoad?: (info: { width: number; height: number }) => void;
  /** Callback when playback finishes in "once" mode */
  onComplete?: () => void;
  className?: string;
}

export function SpriteAnimator({
  src,
  columns,
  rows,
  totalFrames,
  fps = 12,
  playing = true,
  loopMode = "intro-then-loop",
  loopStartFrame = 1,
  loopEndFrame,
  frameOrder = "row-major",
  pixelated = false,
  seekFrame,
  seekNonce = 0,
  replayKey = 0,
  scale = null,
  onFrameChange,
  onImageLoad,
  onComplete,
  className,
}: SpriteAnimatorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [imageReady, setImageReady] = useState<{
    src: string;
    width: number;
    height: number;
  } | null>(null);
  const [containerSize, setContainerSize] = useState({ width: 320, height: 240 });

  const config = clampSpriteConfig({
    columns,
    rows,
    totalFrames,
    loopMode,
    loopStartFrame,
    loopEndFrame,
    frameOrder,
  });

  const configRef = useRef(config);
  configRef.current = config;

  const fpsRef = useRef(Math.max(1, Math.min(60, fps)));
  fpsRef.current = Math.max(1, Math.min(60, fps));

  const playingRef = useRef(playing);
  playingRef.current = playing;

  const pixelatedRef = useRef(pixelated);
  pixelatedRef.current = pixelated;

  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  const onFrameChangeRef = useRef(onFrameChange);
  onFrameChangeRef.current = onFrameChange;

  const onImageLoadRef = useRef(onImageLoad);
  onImageLoadRef.current = onImageLoad;

  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  const stepStateRef = useRef<SpriteStepState>({
    frame: 1,
    direction: 1,
    phase: getInitialPhase(1, config),
  });

  const drawCurrentFrameRef = useRef<() => void>(() => {});
  drawCurrentFrameRef.current = () => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img || img.naturalWidth === 0 || img.naturalHeight === 0) {
      return;
    }

    const cfg = configRef.current;
    const rect = getSpriteFrameRect(
      stepStateRef.current.frame,
      img.naturalWidth,
      img.naturalHeight,
      cfg.columns,
      cfg.rows,
      cfg.frameOrder,
    );

    const frameAspect = rect.sw / Math.max(1, rect.sh);
    const availW = Math.max(48, containerSize.width);
    const availH = Math.max(48, containerSize.height);

    let displayW: number;
    let displayH: number;

    if (scaleRef.current && scaleRef.current > 0) {
      displayW = Math.max(1, Math.round(rect.sw * scaleRef.current));
      displayH = Math.max(1, Math.round(rect.sh * scaleRef.current));
    } else {
      if (availW / availH > frameAspect) {
        displayH = availH;
        displayW = displayH * frameAspect;
      } else {
        displayW = availW;
        displayH = displayW / frameAspect;
      }
      displayW = Math.max(1, Math.round(displayW));
      displayH = Math.max(1, Math.round(displayH));
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.max(1, Math.round(displayW * dpr));
    const targetH = Math.max(1, Math.round(displayH * dpr));

    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    canvas.style.width = `${displayW}px`;
    canvas.style.height = `${displayH}px`;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = !pixelatedRef.current;
    if (!pixelatedRef.current) {
      ctx.imageSmoothingQuality = "high";
    }

    ctx.drawImage(
      img,
      rect.sx,
      rect.sy,
      rect.sw,
      rect.sh,
      0,
      0,
      targetW,
      targetH,
    );
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const bounds = el.getBoundingClientRect();
      if (bounds.width > 0 && bounds.height > 0) {
        setContainerSize((prev) =>
          Math.abs(prev.width - bounds.width) < 1 &&
          Math.abs(prev.height - bounds.height) < 1
            ? prev
            : { width: bounds.width, height: bounds.height },
        );
      }
    };

    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!src) {
      imageRef.current = null;
      setImageReady(null);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      if (cancelled) return;
      imageRef.current = img;
      setImageReady({
        src,
        width: img.naturalWidth,
        height: img.naturalHeight,
      });
      onImageLoadRef.current?.({
        width: img.naturalWidth,
        height: img.naturalHeight,
      });
      drawCurrentFrameRef.current();
    };
    img.src = src;

    return () => {
      cancelled = true;
    };
  }, [src]);

  useEffect(() => {
    const clampedFrame = Math.max(
      1,
      Math.min(config.totalFrames, stepStateRef.current.frame),
    );
    const nextPhase = getInitialPhase(clampedFrame, config);
    const changed =
      clampedFrame !== stepStateRef.current.frame ||
      nextPhase !== stepStateRef.current.phase;
    stepStateRef.current = {
      frame: clampedFrame,
      direction: stepStateRef.current.direction,
      phase: nextPhase,
    };
    drawCurrentFrameRef.current();
    if (changed) {
      onFrameChangeRef.current?.(clampedFrame, nextPhase);
    }
  }, [
    config.columns,
    config.rows,
    config.totalFrames,
    config.loopMode,
    config.loopStartFrame,
    config.loopEndFrame,
    config.frameOrder,
  ]);

  useEffect(() => {
    drawCurrentFrameRef.current();
  }, [pixelated, scale, containerSize, imageReady]);

  useEffect(() => {
    if (replayKey === 0) return;
    const nextPhase = getInitialPhase(1, configRef.current);
    stepStateRef.current = {
      frame: 1,
      direction: 1,
      phase: nextPhase,
    };
    drawCurrentFrameRef.current();
    onFrameChangeRef.current?.(1, nextPhase);
  }, [replayKey]);

  useEffect(() => {
    if (seekNonce === 0 || seekFrame === undefined) return;
    const clamped = Math.max(
      1,
      Math.min(configRef.current.totalFrames, Math.floor(seekFrame)),
    );
    const nextPhase = getInitialPhase(clamped, configRef.current);
    stepStateRef.current = {
      frame: clamped,
      direction: 1,
      phase: nextPhase,
    };
    drawCurrentFrameRef.current();
    onFrameChangeRef.current?.(clamped, nextPhase);
  }, [seekFrame, seekNonce]);

  useEffect(() => {
    if (!playing || !imageReady) return;

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;

    if (
      configRef.current.loopMode === "once" &&
      stepStateRef.current.phase === "done"
    ) {
      const startPhase = getInitialPhase(1, configRef.current);
      stepStateRef.current = { frame: 1, direction: 1, phase: startPhase };
      drawCurrentFrameRef.current();
      onFrameChangeRef.current?.(1, startPhase);
    }

    const tick = (now: number) => {
      const deltaMs = Math.min(250, Math.max(0, now - lastTime));
      lastTime = now;

      const frameDurationMs = 1000 / Math.max(1, fpsRef.current);
      accumulator += deltaMs;

      if (accumulator >= frameDurationMs) {
        const steps = Math.min(8, Math.floor(accumulator / frameDurationMs));
        accumulator -= steps * frameDurationMs;

        let next = stepStateRef.current;
        let completedNow = false;
        for (let i = 0; i < steps; i++) {
          const prevPhase = next.phase;
          next = stepSpriteFrame(next, configRef.current);
          if (
            configRef.current.loopMode === "once" &&
            prevPhase !== "done" &&
            next.phase === "done"
          ) {
            completedNow = true;
            break;
          }
        }

        const changed =
          next.frame !== stepStateRef.current.frame ||
          next.phase !== stepStateRef.current.phase;
        stepStateRef.current = next;

        if (changed) {
          drawCurrentFrameRef.current();
          onFrameChangeRef.current?.(next.frame, next.phase);
        }

        if (completedNow) {
          onCompleteRef.current?.();
          return;
        }
      }

      if (playingRef.current) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [playing, imageReady, replayKey]);

  return (
    <div
      ref={containerRef}
      className={`relative flex h-full w-full items-center justify-center overflow-auto ${className ?? ""}`}
    >
      <canvas
        ref={canvasRef}
        className={`block shrink-0 ${pixelated ? "[image-rendering:pixelated]" : ""}`}
      />
    </div>
  );
}
