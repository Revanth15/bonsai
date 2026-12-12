import { describe, expect, it } from "vitest";
import {
  clampSpriteConfig,
  getInitialPhase,
  getSpriteFrameRect,
  stepSpriteFrame,
  type SpriteStepState,
} from "../apps/marketing/src/lib/sprite-math";

describe("SpriteAnimator frame stepping and slicing", () => {
  it("plays frames 1-20 once then loops 21-24 continuously in intro-then-loop mode", () => {
    const config = clampSpriteConfig({
      columns: 6,
      rows: 4,
      totalFrames: 24,
      loopMode: "intro-then-loop",
      loopStartFrame: 21,
      loopEndFrame: 24,
    });

    let state: SpriteStepState = {
      frame: 1,
      direction: 1,
      phase: getInitialPhase(1, config),
    };
    const visited: number[] = [state.frame];
    const phases: string[] = [state.phase];

    // Step through 30 transitions: 1..20 once, then 21,22,23,24,21,22,23,24,21,22,23
    for (let i = 0; i < 30; i += 1) {
      state = stepSpriteFrame(state, config);
      visited.push(state.frame);
      phases.push(state.phase);
    }

    expect(visited.slice(0, 20)).toEqual(
      Array.from({ length: 20 }, (_, i) => i + 1),
    );
    expect(phases.slice(0, 20).every((p) => p === "intro")).toBe(true);
    expect(visited.slice(20)).toEqual([21, 22, 23, 24, 21, 22, 23, 24, 21, 22, 23]);
    expect(phases.slice(20).every((p) => p === "loop")).toBe(true);
  });

  it("supports loop, once, and ping-pong playback modes", () => {
    const loopCfg = clampSpriteConfig({
      columns: 4,
      rows: 1,
      loopMode: "loop",
    });
    let s: SpriteStepState = { frame: 1, direction: 1, phase: "loop" };
    const loopSeq = [1];
    for (let i = 0; i < 5; i += 1) {
      s = stepSpriteFrame(s, loopCfg);
      loopSeq.push(s.frame);
    }
    expect(loopSeq).toEqual([1, 2, 3, 4, 1, 2]);

    const onceCfg = clampSpriteConfig({
      columns: 3,
      rows: 1,
      loopMode: "once",
    });
    s = { frame: 1, direction: 1, phase: "intro" };
    s = stepSpriteFrame(s, onceCfg);
    expect(s).toEqual({ frame: 2, direction: 1, phase: "intro" });
    s = stepSpriteFrame(s, onceCfg);
    expect(s).toEqual({ frame: 3, direction: 1, phase: "done" });
    s = stepSpriteFrame(s, onceCfg);
    expect(s).toEqual({ frame: 3, direction: 1, phase: "done" });

    const pingCfg = clampSpriteConfig({
      columns: 3,
      rows: 1,
      loopMode: "ping-pong",
    });
    s = { frame: 1, direction: 1, phase: "loop" };
    const pingSeq = [1];
    for (let i = 0; i < 6; i += 1) {
      s = stepSpriteFrame(s, pingCfg);
      pingSeq.push(s.frame);
    }
    expect(pingSeq).toEqual([1, 2, 3, 2, 1, 2, 3]);
  });

  it("slices sprite rectangles accurately in row-major and col-major orders", () => {
    // 600x400 sheet with 6 cols x 4 rows -> each cell is 100x100
    const frame21RowMajor = getSpriteFrameRect(21, 600, 400, 6, 4, "row-major");
    // 0-indexed 20 -> row 3, col 2
    expect(frame21RowMajor).toEqual({
      col: 2,
      row: 3,
      sx: 200,
      sy: 300,
      sw: 100,
      sh: 100,
    });

    const frame5ColMajor = getSpriteFrameRect(5, 600, 400, 6, 4, "col-major");
    // 0-indexed 4 with 4 rows -> col 1, row 0
    expect(frame5ColMajor).toEqual({
      col: 1,
      row: 0,
      sx: 100,
      sy: 0,
      sw: 100,
      sh: 100,
    });
  });
});
