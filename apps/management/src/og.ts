import type {
  PublicExamPackOgMetadata,
  PublicOgMetadata,
} from "../../../packages/core/src/index";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeAttr(value: string): string {
  return escapeXml(value);
}

function wrapTitle(title: string, maxCharsPerLine = 28, maxLines = 2): string[] {
  const words = title.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ["Bonsai Study Pack"];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine || current.length === 0) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length === maxLines - 1) {
        current = word;
      } else {
        current = word;
      }
      if (lines.length >= maxLines) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  const joined = lines.join(" ");
  if (joined.length < title.trim().length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] =
      last.length > maxCharsPerLine - 1
        ? `${last.slice(0, maxCharsPerLine - 1).trimEnd()}…`
        : `${last}…`;
  }
  return lines;
}

export function describeSharedOg(meta: PublicOgMetadata): {
  title: string;
  description: string;
  badgeLabel: string;
  countLabel: string | null;
} {
  const kindLabel =
    meta.kind === "quiz"
      ? "Quiz"
      : meta.kind === "deck"
        ? "Flashcards"
        : meta.kind === "html"
          ? "Study Guide"
          : "Study File";

  const badgeLabel =
    meta.kind === "quiz"
      ? "PRACTICE QUIZ"
      : meta.kind === "deck"
        ? "FLASHCARD DECK"
        : meta.kind === "html"
          ? "INTERACTIVE STUDY GUIDE"
          : "SHARED STUDY MATERIAL";

  const countLabel =
    meta.questionCount !== null && meta.questionCount > 0
      ? meta.kind === "quiz"
        ? `${meta.questionCount} ${meta.questionCount === 1 ? "question" : "questions"}`
        : meta.kind === "deck"
          ? `${meta.questionCount} ${meta.questionCount === 1 ? "flashcard" : "flashcards"}`
          : null
      : null;

  const title = `${meta.title} · Bonsai ${kindLabel}`;

  const parts: string[] = [];
  if (meta.subject) parts.push(meta.subject);
  if (countLabel) parts.push(countLabel);
  if (meta.isPasscodeProtected) {
    parts.push("Passcode-protected link on Bonsai");
  } else if (meta.kind === "quiz") {
    parts.push("Take this practice quiz free in your browser on Bonsai.");
  } else if (meta.kind === "deck") {
    parts.push("Study this flashcard deck free in your browser on Bonsai.");
  } else {
    parts.push("Open and save a copy to your Bonsai workspace.");
  }

  return {
    title,
    description: parts.join(" · "),
    badgeLabel,
    countLabel,
  };
}

export function renderSharedOgSvg(meta: PublicOgMetadata): string {
  const { badgeLabel, countLabel } = describeSharedOg(meta);
  const titleLines = wrapTitle(meta.title, 26, 2);

  const pills: string[] = [];
  if (meta.subject) pills.push(meta.subject);
  if (countLabel) pills.push(countLabel);
  if (meta.isPasscodeProtected) pills.push("Passcode protected");

  let pillX = 76;
  const pillSvg = pills
    .map((label) => {
      const safe = escapeXml(label);
      const width = Math.min(340, Math.max(110, label.length * 13 + 44));
      const x = pillX;
      pillX += width + 16;
      return `<g transform="translate(${x}, 422)">
        <rect width="${width}" height="48" rx="24" fill="rgba(143, 212, 176, 0.14)" stroke="rgba(143, 212, 176, 0.38)" stroke-width="1.5" />
        <text x="${width / 2}" y="31" text-anchor="middle" fill="#c9f0db" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="22" font-weight="600">${safe}</text>
      </g>`;
    })
    .join("\n");

  const titleYStart = titleLines.length === 1 ? 295 : 265;
  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="76" y="${titleYStart + idx * 78}" fill="#f6f3ec" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="62" font-weight="700" letter-spacing="-1.5">${escapeXml(line)}</text>`,
    )
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#102018" />
      <stop offset="60%" stop-color="#14291f" />
      <stop offset="100%" stop-color="#0b1510" />
    </linearGradient>
    <radialGradient id="glow" cx="85%" cy="18%" r="55%">
      <stop offset="0%" stop-color="#2ea06a" stop-opacity="0.28" />
      <stop offset="100%" stop-color="#2ea06a" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)" />
  <rect width="1200" height="630" fill="url(#glow)" />
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="none" stroke="rgba(246, 243, 236, 0.14)" stroke-width="1.5" />

  <!-- Top Badge -->
  <g transform="translate(76, 86)">
    <rect width="${Math.max(190, badgeLabel.length * 11 + 40)}" height="38" rx="19" fill="rgba(92, 212, 155, 0.16)" stroke="rgba(92, 212, 155, 0.45)" stroke-width="1.5" />
    <text x="20" y="25" fill="#8fd4b0" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" font-weight="700" letter-spacing="1.6">${escapeXml(badgeLabel)}</text>
  </g>

  <!-- Title -->
  ${titleSvg}

  <!-- Metadata Pills -->
  ${pillSvg}

  <!-- Bottom Bar -->
  <line x1="76" y1="518" x2="1124" y2="518" stroke="rgba(246, 243, 236, 0.14)" stroke-width="1.5" />
  <g transform="translate(76, 540)">
    <rect width="34" height="34" rx="8" fill="#f6f3ec" />
    <circle cx="17" cy="17" r="9" fill="#1f8a58" />
    <text x="48" y="25" fill="#f6f3ec" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="24" font-weight="700">Bonsai</text>
    <text x="148" y="24" fill="rgba(246, 243, 236, 0.65)" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="20">Study free in your browser · mybonsai.space</text>
  </g>
</svg>`;
}

export function injectSharedOgMeta(
  html: string,
  meta: PublicOgMetadata,
  canonicalUrl: string,
  origin: string,
): string {
  const { title, description } = describeSharedOg(meta);
  const dynamicImageUrl = `${origin}/og/shared/${meta.id}.svg`;
  const fallbackPngUrl = `${origin}/og-image.png`;

  const replacements: Array<[RegExp, string]> = [
    [
      /<title>[^<]*<\/title>/i,
      `<title>${escapeAttr(title)}</title>\n    <meta name="robots" content="noindex, nofollow" />`,
    ],
    [
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${escapeAttr(description)}" />`,
    ],
    [
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${escapeAttr(title)}" />`,
    ],
    [
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${escapeAttr(description)}" />`,
    ],
    [
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />\n    <meta property="og:image" content="${escapeAttr(dynamicImageUrl)}" />\n    <meta property="og:image:type" content="image/svg+xml" />\n    <meta property="og:image" content="${escapeAttr(fallbackPngUrl)}" />`,
    ],
    [
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${escapeAttr(title)}" />`,
    ],
    [
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${escapeAttr(description)}" />`,
    ],
    [
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:image" content="${escapeAttr(dynamicImageUrl)}" />`,
    ],
  ];

  let out = html;
  for (const [pattern, replacement] of replacements) {
    out = out.replace(pattern, replacement);
  }
  return out;
}

export function describeSharedExamOg(meta: PublicExamPackOgMetadata): {
  title: string;
  description: string;
  badgeLabel: string;
} {
  const title = `${meta.title} · Bonsai Exam Pack`;
  const parts: string[] = [meta.spaceName];
  if (meta.topicCount > 0) {
    parts.push(`${meta.topicCount} syllabus ${meta.topicCount === 1 ? "topic" : "topics"}`);
  }
  if (meta.materialCount > 0) {
    parts.push(`${meta.materialCount} study ${meta.materialCount === 1 ? "item" : "items"}`);
  }
  parts.push("Clone this exam pack & track weak spots free on Bonsai.");
  return {
    title,
    description: parts.join(" · "),
    badgeLabel: "SHARED EXAM PACK",
  };
}

export function renderSharedExamOgSvg(meta: PublicExamPackOgMetadata): string {
  const { badgeLabel } = describeSharedExamOg(meta);
  const titleLines = wrapTitle(meta.title, 26, 2);
  const pills: string[] = [meta.spaceName];
  if (meta.topicCount > 0) {
    pills.push(`${meta.topicCount} ${meta.topicCount === 1 ? "topic" : "topics"}`);
  }
  if (meta.materialCount > 0) {
    pills.push(`${meta.materialCount} study ${meta.materialCount === 1 ? "item" : "items"}`);
  }

  let pillX = 76;
  const pillSvg = pills
    .map((label) => {
      const safe = escapeXml(label);
      const width = Math.min(340, Math.max(110, label.length * 13 + 44));
      const x = pillX;
      pillX += width + 16;
      return `<g transform="translate(${x}, 422)">
        <rect width="${width}" height="48" rx="24" fill="rgba(143, 212, 176, 0.14)" stroke="rgba(143, 212, 176, 0.38)" stroke-width="1.5" />
        <text x="${width / 2}" y="31" text-anchor="middle" fill="#c9f0db" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="22" font-weight="600">${safe}</text>
      </g>`;
    })
    .join("\n");

  const titleYStart = titleLines.length === 1 ? 295 : 265;
  const titleSvg = titleLines
    .map(
      (line, idx) =>
        `<text x="76" y="${titleYStart + idx * 78}" fill="#f6f3ec" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="62" font-weight="700" letter-spacing="-1.5">${escapeXml(line)}</text>`,
    )
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#102018" />
      <stop offset="60%" stop-color="#14291f" />
      <stop offset="100%" stop-color="#0b1510" />
    </linearGradient>
    <radialGradient id="glow" cx="85%" cy="18%" r="55%">
      <stop offset="0%" stop-color="#2ea06a" stop-opacity="0.28" />
      <stop offset="100%" stop-color="#2ea06a" stop-opacity="0" />
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)" />
  <rect width="1200" height="630" fill="url(#glow)" />
  <rect x="28" y="28" width="1144" height="574" rx="28" fill="none" stroke="rgba(246, 243, 236, 0.14)" stroke-width="1.5" />
  <g transform="translate(76, 86)">
    <rect width="${Math.max(210, badgeLabel.length * 11 + 40)}" height="38" rx="19" fill="rgba(92, 212, 155, 0.16)" stroke="rgba(92, 212, 155, 0.45)" stroke-width="1.5" />
    <text x="20" y="25" fill="#8fd4b0" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="16" font-weight="700" letter-spacing="1.6">${escapeXml(badgeLabel)}</text>
  </g>
  ${titleSvg}
  ${pillSvg}
  <line x1="76" y1="518" x2="1124" y2="518" stroke="rgba(246, 243, 236, 0.14)" stroke-width="1.5" />
  <g transform="translate(76, 540)">
    <rect width="34" height="34" rx="8" fill="#f6f3ec" />
    <circle cx="17" cy="17" r="9" fill="#1f8a58" />
    <text x="48" y="25" fill="#f6f3ec" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="24" font-weight="700">Bonsai</text>
    <text x="148" y="24" fill="rgba(246, 243, 236, 0.65)" font-family="Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="20">Shared Exam Pack · mybonsai.space</text>
  </g>
</svg>`;
}

export function injectSharedExamOgMeta(
  html: string,
  meta: PublicExamPackOgMetadata,
  canonicalUrl: string,
  origin: string,
): string {
  const { title, description } = describeSharedExamOg(meta);
  const dynamicImageUrl = `${origin}/og/shared/exam/${meta.id}.svg`;
  const fallbackPngUrl = `${origin}/og-image.png`;

  const replacements: Array<[RegExp, string]> = [
    [
      /<title>[^<]*<\/title>/i,
      `<title>${escapeAttr(title)}</title>\n    <meta name="robots" content="noindex, nofollow" />`,
    ],
    [
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${escapeAttr(description)}" />`,
    ],
    [
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:title" content="${escapeAttr(title)}" />`,
    ],
    [
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:description" content="${escapeAttr(description)}" />`,
    ],
    [
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta property="og:url" content="${escapeAttr(canonicalUrl)}" />\n    <meta property="og:image" content="${escapeAttr(dynamicImageUrl)}" />\n    <meta property="og:image:type" content="image/svg+xml" />\n    <meta property="og:image" content="${escapeAttr(fallbackPngUrl)}" />`,
    ],
    [
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:title" content="${escapeAttr(title)}" />`,
    ],
    [
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:description" content="${escapeAttr(description)}" />`,
    ],
    [
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:image" content="${escapeAttr(dynamicImageUrl)}" />`,
    ],
  ];

  let out = html;
  for (const [pattern, replacement] of replacements) {
    out = out.replace(pattern, replacement);
  }
  return out;
}
