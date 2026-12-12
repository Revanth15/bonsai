/**
 * Procedurally renders a 24-frame (6 columns x 4 rows) transparent PNG sprite sheet
 * of a Bonsai tree sprouting (frames 1-20) and gently shimmering in an idle loop (frames 21-24).
 */
export function createDemoBonsaiSpriteSheet(): {
  dataUrl: string;
  columns: number;
  rows: number;
  totalFrames: number;
  loopStartFrame: number;
  loopEndFrame: number;
  fps: number;
  name: string;
} {
  const columns = 6;
  const rows = 4;
  const cellSize = 192;
  const width = columns * cellSize;
  const height = rows * cellSize;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");

  if (!ctx) {
    return {
      dataUrl: "",
      columns,
      rows,
      totalFrames: 24,
      loopStartFrame: 21,
      loopEndFrame: 24,
      fps: 12,
      name: "bonsai-bloom-24f.png",
    };
  }

  const easeOutBack = (t: number) => {
    const c = Math.max(0, Math.min(1, t));
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
  };

  const easeOutCubic = (t: number) => {
    const c = Math.max(0, Math.min(1, t));
    return 1 - Math.pow(1 - c, 3);
  };

  for (let idx = 0; idx < columns * rows; idx += 1) {
    const col = idx % columns;
    const row = Math.floor(idx / columns);
    const ox = col * cellSize;
    const oy = row * cellSize;
    const frame = idx + 1;

    ctx.save();
    ctx.translate(ox, oy);

    const cx = cellSize / 2;
    const potY = cellSize * 0.76;

    const isLoop = frame >= 21;
    const loopAngle = isLoop ? ((frame - 21) / 4) * Math.PI * 2 : 0;
    const sway = isLoop ? Math.sin(loopAngle) * 3.5 : 0;
    const breathe = isLoop ? 1 + Math.sin(loopAngle) * 0.035 : 1;

    const potScale = easeOutBack(Math.min(1, frame / 5));
    ctx.save();
    ctx.fillStyle = "rgba(0, 0, 0, 0.18)";
    ctx.beginPath();
    ctx.ellipse(
      cx,
      potY + 21,
      38 * potScale,
      7 * potScale,
      0,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, potY);
    ctx.scale(potScale, potScale);
    ctx.fillStyle = "#3f3834";
    ctx.beginPath();
    ctx.moveTo(-34, -8);
    ctx.lineTo(34, -8);
    ctx.lineTo(26, 18);
    ctx.lineTo(-26, 18);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#574e48";
    ctx.beginPath();
    ctx.roundRect(-39, -14, 78, 9, 4);
    ctx.fill();

    ctx.fillStyle = "#2c6b49";
    ctx.beginPath();
    ctx.ellipse(0, -13, 30, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const trunkT = easeOutCubic((frame - 3) / 10);
    if (trunkT > 0.01) {
      ctx.save();
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#7c5840";

      const baseX = cx;
      const baseY = potY - 12;
      const tipX = cx + sway * 0.5 + 8 * trunkT;
      const tipY = baseY - 64 * trunkT;

      ctx.lineWidth = 10 * (0.45 + 0.55 * trunkT);
      ctx.beginPath();
      ctx.moveTo(baseX, baseY);
      ctx.bezierCurveTo(
        baseX - 18 * trunkT,
        baseY - 22 * trunkT,
        baseX + 20 * trunkT,
        baseY - 40 * trunkT,
        tipX,
        tipY,
      );
      ctx.stroke();

      const leftBranchT = easeOutCubic((frame - 7) / 6);
      if (leftBranchT > 0.01) {
        ctx.lineWidth = 5.5 * leftBranchT;
        ctx.beginPath();
        ctx.moveTo(baseX - 3, baseY - 28 * trunkT);
        ctx.quadraticCurveTo(
          baseX - 24 * leftBranchT,
          baseY - 34 * trunkT,
          baseX - 36 * leftBranchT + sway * 0.4,
          baseY - 42 * trunkT,
        );
        ctx.stroke();
      }

      const rightBranchT = easeOutCubic((frame - 9) / 6);
      if (rightBranchT > 0.01) {
        ctx.lineWidth = 5 * rightBranchT;
        ctx.beginPath();
        ctx.moveTo(baseX + 5, baseY - 42 * trunkT);
        ctx.quadraticCurveTo(
          baseX + 26 * rightBranchT,
          baseY - 46 * trunkT,
          baseX + 37 * rightBranchT + sway * 0.5,
          baseY - 52 * trunkT,
        );
        ctx.stroke();
      }
      ctx.restore();
    }

    const canopyClusters = [
      {
        start: 10,
        x: cx - 36 + sway * 0.7,
        y: potY - 58,
        rx: 26,
        ry: 16,
        color: "#227a4f",
        highlight: "#2ea06a",
      },
      {
        start: 12,
        x: cx + 36 + sway * 0.85,
        y: potY - 68,
        rx: 25,
        ry: 15,
        color: "#227a4f",
        highlight: "#33b377",
      },
      {
        start: 13,
        x: cx + 5 + sway,
        y: potY - 86,
        rx: 34,
        ry: 21,
        color: "#288f5d",
        highlight: "#4cc38a",
      },
    ];

    for (const cloud of canopyClusters) {
      const t = easeOutBack((frame - cloud.start) / 6);
      if (t <= 0.01) continue;
      ctx.save();
      ctx.translate(cloud.x, cloud.y);
      ctx.scale(t * breathe, t * breathe);

      ctx.fillStyle = cloud.color;
      ctx.beginPath();
      ctx.ellipse(0, 3, cloud.rx, cloud.ry, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = cloud.highlight;
      ctx.beginPath();
      ctx.ellipse(-4, -3, cloud.rx * 0.78, cloud.ry * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    const blossoms = [
      { x: cx - 40 + sway * 0.7, y: potY - 62, delay: 15 },
      { x: cx - 18 + sway * 0.85, y: potY - 88, delay: 16 },
      { x: cx + 12 + sway, y: potY - 96, delay: 17 },
      { x: cx + 38 + sway * 0.85, y: potY - 72, delay: 18 },
      { x: cx + 22 + sway * 0.9, y: potY - 82, delay: 18.5 },
    ];

    for (let i = 0; i < blossoms.length; i += 1) {
      const b = blossoms[i];
      const t = easeOutBack((frame - b.delay) / 3);
      if (t <= 0.01) continue;
      const pulse = isLoop
        ? 1 + Math.sin(loopAngle + i * 1.2) * 0.14
        : 1;
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.scale(t * pulse, t * pulse);
      ctx.fillStyle = "#f9a8d4";
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fdf2f8";
      ctx.beginPath();
      ctx.arc(-1, -1, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (isLoop) {
      const sparkles = [
        { x: cx - 56, y: potY - 88, phase: 0 },
        { x: cx + 56, y: potY - 94, phase: Math.PI },
        { x: cx + 4, y: potY - 122, phase: Math.PI / 2 },
      ];
      for (const sp of sparkles) {
        const alpha = 0.35 + 0.65 * Math.abs(Math.sin(loopAngle + sp.phase));
        const lift = Math.sin(loopAngle + sp.phase) * 5;
        const r = 3.5 + 2 * alpha;
        ctx.save();
        ctx.translate(sp.x, sp.y + lift);
        ctx.fillStyle = `rgba(46, 160, 106, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.quadraticCurveTo(0, 0, r, 0);
        ctx.quadraticCurveTo(0, 0, 0, r);
        ctx.quadraticCurveTo(0, 0, -r, 0);
        ctx.quadraticCurveTo(0, 0, 0, -r);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.fillStyle = isLoop
      ? "rgba(46, 160, 106, 0.8)"
      : "rgba(108, 122, 114, 0.65)";
    ctx.font = "600 11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "right";
    ctx.fillText(
      isLoop ? `∞ #${frame}` : `#${frame}`,
      cellSize - 10,
      cellSize - 10,
    );

    ctx.restore();
  }

  return {
    dataUrl: canvas.toDataURL("image/png"),
    columns,
    rows,
    totalFrames: 24,
    loopStartFrame: 21,
    loopEndFrame: 24,
    fps: 12,
    name: "bonsai-bloom-24f.png",
  };
}
