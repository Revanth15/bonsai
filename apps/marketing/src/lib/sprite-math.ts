export type SpriteLoopMode = "intro-then-loop" | "loop" | "once" | "ping-pong";
export type SpriteFrameOrder = "row-major" | "col-major";
export type SpritePlaybackPhase = "intro" | "loop" | "done";

export interface SpriteAnimationConfig {
  columns: number;
  rows: number;
  totalFrames: number;
  loopMode: SpriteLoopMode;
  loopStartFrame: number;
  loopEndFrame: number;
  frameOrder: SpriteFrameOrder;
}

export interface SpriteStepState {
  /** 1-indexed current frame */
  frame: number;
  direction: 1 | -1;
  phase: SpritePlaybackPhase;
}

export interface SpriteFrameRect {
  col: number;
  row: number;
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export function clampSpriteConfig(
  input: Partial<SpriteAnimationConfig>,
): SpriteAnimationConfig {
  const columns = Math.max(1, Math.min(64, Math.floor(input.columns ?? 1)));
  const rows = Math.max(1, Math.min(64, Math.floor(input.rows ?? 1)));
  const maxFrames = columns * rows;
  const totalFrames = Math.max(
    1,
    Math.min(maxFrames, Math.floor(input.totalFrames ?? maxFrames)),
  );
  const loopStartFrame = Math.max(
    1,
    Math.min(totalFrames, Math.floor(input.loopStartFrame ?? 1)),
  );
  const loopEndFrame = Math.max(
    loopStartFrame,
    Math.min(totalFrames, Math.floor(input.loopEndFrame ?? totalFrames)),
  );
  return {
    columns,
    rows,
    totalFrames,
    loopMode: input.loopMode ?? "intro-then-loop",
    loopStartFrame,
    loopEndFrame,
    frameOrder: input.frameOrder ?? "row-major",
  };
}

export function getInitialPhase(
  frame: number,
  config: SpriteAnimationConfig,
): SpritePlaybackPhase {
  if (config.loopMode === "intro-then-loop") {
    return frame < config.loopStartFrame ? "intro" : "loop";
  }
  if (config.loopMode === "once") {
    return frame >= config.totalFrames ? "done" : "intro";
  }
  return "loop";
}

export function stepSpriteFrame(
  state: SpriteStepState,
  config: SpriteAnimationConfig,
): SpriteStepState {
  const { totalFrames, loopMode, loopStartFrame, loopEndFrame } = config;

  if (totalFrames <= 1) {
    return {
      frame: 1,
      direction: 1,
      phase: loopMode === "once" ? "done" : "loop",
    };
  }

  if (loopMode === "loop") {
    const nextFrame = state.frame >= totalFrames ? 1 : state.frame + 1;
    return { frame: nextFrame, direction: 1, phase: "loop" };
  }

  if (loopMode === "once") {
    if (state.frame >= totalFrames) {
      return { frame: totalFrames, direction: 1, phase: "done" };
    }
    const nextFrame = state.frame + 1;
    return {
      frame: nextFrame,
      direction: 1,
      phase: nextFrame >= totalFrames ? "done" : "intro",
    };
  }

  if (loopMode === "ping-pong") {
    let nextDir = state.direction;
    let nextFrame = state.frame + nextDir;
    if (nextFrame > totalFrames) {
      nextDir = -1;
      nextFrame = totalFrames - 1;
    } else if (nextFrame < 1) {
      nextDir = 1;
      nextFrame = 2;
    }
    return { frame: nextFrame, direction: nextDir, phase: "loop" };
  }

  // "intro-then-loop": play 1..(loopStartFrame - 1) once, then loop loopStartFrame..loopEndFrame
  if (state.frame < loopStartFrame) {
    const nextFrame = state.frame + 1;
    return {
      frame: nextFrame,
      direction: 1,
      phase: nextFrame < loopStartFrame ? "intro" : "loop",
    };
  }

  if (state.frame < loopEndFrame) {
    return {
      frame: state.frame + 1,
      direction: 1,
      phase: "loop",
    };
  }

  return {
    frame: loopStartFrame,
    direction: 1,
    phase: "loop",
  };
}

export function getSpriteFrameRect(
  frame1Indexed: number,
  naturalWidth: number,
  naturalHeight: number,
  columns: number,
  rows: number,
  frameOrder: SpriteFrameOrder = "row-major",
): SpriteFrameRect {
  const safeCols = Math.max(1, Math.floor(columns));
  const safeRows = Math.max(1, Math.floor(rows));
  const maxIndex = safeCols * safeRows - 1;
  const idx = Math.max(0, Math.min(maxIndex, Math.floor(frame1Indexed) - 1));

  const col =
    frameOrder === "col-major"
      ? Math.floor(idx / safeRows)
      : idx % safeCols;
  const row =
    frameOrder === "col-major"
      ? idx % safeRows
      : Math.floor(idx / safeCols);

  const sw = naturalWidth / safeCols;
  const sh = naturalHeight / safeRows;

  return {
    col,
    row,
    sx: col * sw,
    sy: row * sh,
    sw,
    sh,
  };
}
