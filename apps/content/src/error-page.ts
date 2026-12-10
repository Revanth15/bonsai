function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface DocumentErrorPageOptions {
  status: number;
  adminOrigin: string;
  documentId?: string;
  method?: string;
  title?: string;
  description?: string;
  badge?: string;
}

interface ErrorCopy {
  code: string;
  pageTitle: string;
  badge: string;
  heading: string;
  description: string;
  footnote: string;
  primaryLabel: string;
  primaryHref: string;
  secondaryLabel: string;
  secondaryHref: string;
  emblem: "lock" | "clock" | "alert";
}

function resolveErrorCopy(options: DocumentErrorPageOptions): ErrorCopy {
  const safeOrigin = options.adminOrigin.replace(/\/+$/, "");
  const docHref = options.documentId
    ? `${safeOrigin}/documents/${encodeURIComponent(options.documentId)}`
    : `${safeOrigin}/login`;

  if (options.status === 410) {
    return {
      code: "410",
      pageTitle: "Link Expired · Bonsai",
      badge: options.badge ?? "410 · Link expired",
      heading: options.title ?? "This share link has expired",
      description:
        options.description ??
        "The owner set an expiration date on this link. Ask them for a fresh link, or sign in to open it from your Library if you’re the owner.",
      footnote:
        "Workspace owners can extend or remove link expiration anytime from the Share dialog.",
      primaryLabel: options.documentId ? "Open in Library" : "Sign in",
      primaryHref: docHref,
      secondaryLabel: "Go to Home",
      secondaryHref: `${safeOrigin}/`,
      emblem: "clock",
    };
  }

  if (options.status === 401 || options.status === 403) {
    return {
      code: String(options.status),
      pageTitle: "Access Required · Bonsai",
      badge:
        options.badge ??
        `${options.status} · ${options.status === 401 ? "Session expired" : "Access restricted"}`,
      heading:
        options.title ??
        (options.status === 401
          ? "Preview session expired"
          : "Access restricted"),
      description:
        options.description ??
        "Your temporary preview link is no longer valid. Open this document from your Library to start a fresh authenticated session.",
      footnote:
        "Temporary preview tokens expire automatically to keep private workspace documents secure.",
      primaryLabel: options.documentId ? "Open in Library" : "Sign in",
      primaryHref: docHref,
      secondaryLabel: "Go to Home",
      secondaryHref: `${safeOrigin}/`,
      emblem: "lock",
    };
  }

  if (options.status >= 500) {
    return {
      code: String(options.status),
      pageTitle: "Something Went Wrong · Bonsai",
      badge: options.badge ?? `${options.status} · Temporary error`,
      heading: options.title ?? "Unable to load this document",
      description:
        options.description ??
        "Something went wrong while fetching this page. Wait a moment and refresh, or open it directly from your Library.",
      footnote:
        "If this keeps happening, check your connection or reopen the document from your workspace.",
      primaryLabel: options.documentId ? "Open in Library" : "Go to Home",
      primaryHref: options.documentId ? docHref : `${safeOrigin}/`,
      secondaryLabel: "Go to Home",
      secondaryHref: `${safeOrigin}/`,
      emblem: "alert",
    };
  }

  // Unified 404 for both nonexistent and private/unauthorized documents (zero existence leak).
  return {
    code: "404",
    pageTitle: "Page Not Found · Bonsai",
    badge: options.badge ?? "404 · Not found or private",
    heading: options.title ?? "This isn’t the page you’re looking for",
    description:
      options.description ??
      "This document either doesn’t exist, was deleted, or is private to another workspace. If you’re the owner or have access, sign in to open it in your Library.",
    footnote:
      "Private documents stay hidden until signed in. Owners can enable an Unlisted link in Share settings to make a page publicly viewable.",
    primaryLabel: options.documentId ? "Sign in to open" : "Sign in",
    primaryHref: docHref,
    secondaryLabel: "Go to Home",
    secondaryHref: `${safeOrigin}/`,
    emblem: "lock",
  };
}

function renderHeroSvg(
  code: string,
  emblem: "lock" | "clock" | "alert",
): string {
  const digits =
    code.length === 3 ? [code[0], code[1], code[2]] : ["4", "0", "4"];
  const leftDigit = escapeHtml(digits[0]);
  const rightDigit = escapeHtml(digits[2]);

  const emblemPaths =
    emblem === "clock"
      ? `<circle cx="280" cy="112" r="18" fill="none" stroke="currentColor" stroke-width="2.4" class="emblem-stroke" />
         <path d="M280 102v11l7 4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" class="emblem-stroke" />`
      : emblem === "alert"
        ? `<path d="M280 96v18" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" class="emblem-stroke" />
           <circle cx="280" cy="124" r="2.2" class="emblem-fill" />`
        : `<rect x="266" y="110" width="28" height="22" rx="6" fill="none" stroke="currentColor" stroke-width="2.4" class="emblem-stroke" />
           <path d="M272 110v-6a8 8 0 0 1 16 0v6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" class="emblem-stroke" />
           <circle cx="280" cy="121" r="2.4" class="emblem-fill" />`;

  return `<svg class="hero-svg" viewBox="0 0 560 220" role="img" aria-label="${escapeHtml(code)} illustration" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="portalGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#2ea06a" stop-opacity="0.34" />
      <stop offset="55%" stop-color="#2ea06a" stop-opacity="0.10" />
      <stop offset="100%" stop-color="#2ea06a" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="digitGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="currentColor" stop-opacity="0.96" />
      <stop offset="100%" stop-color="currentColor" stop-opacity="0.36" />
    </linearGradient>
    <linearGradient id="horizonFade" gradientUnits="userSpaceOnUse" x1="24" y1="184" x2="536" y2="184">
      <stop offset="0%" stop-color="#2ea06a" stop-opacity="0" />
      <stop offset="25%" stop-color="#2ea06a" stop-opacity="0.28" />
      <stop offset="50%" stop-color="#4cc38a" stop-opacity="0.55" />
      <stop offset="75%" stop-color="#2ea06a" stop-opacity="0.28" />
      <stop offset="100%" stop-color="#2ea06a" stop-opacity="0" />
    </linearGradient>
  </defs>

  <!-- Subtle atmospheric orbital rings & stars (GitHub 404 horizon aesthetic) -->
  <circle cx="280" cy="196" r="142" fill="none" class="arc" stroke-width="1" />
  <circle cx="280" cy="196" r="198" fill="none" class="arc" stroke-width="1" stroke-dasharray="3 6" />
  <circle cx="280" cy="196" r="254" fill="none" class="arc-faint" stroke-width="1" />

  <g class="stars">
    <circle cx="72" cy="52" r="1.5" opacity="0.5" />
    <circle cx="118" cy="34" r="1.1" opacity="0.35" />
    <circle cx="192" cy="44" r="1.6" opacity="0.45" />
    <circle cx="372" cy="38" r="1.4" opacity="0.45" />
    <circle cx="446" cy="56" r="1.7" opacity="0.55" />
    <circle cx="494" cy="96" r="1.2" opacity="0.35" />
    <circle cx="84" cy="134" r="1.2" opacity="0.35" />
    <circle cx="470" cy="146" r="1.4" opacity="0.4" />
  </g>

  <!-- Soft radial emerald aura behind the center portal -->
  <circle cx="280" cy="112" r="96" fill="url(#portalGlow)" />

  <!-- Ground horizon line & subtle hills -->
  <path d="M36 184 Q158 158 280 176 T524 184" fill="none" class="hill" stroke-width="1.2" />
  <line x1="24" y1="184" x2="536" y2="184" stroke="url(#horizonFade)" stroke-width="1.5" />

  <!-- Left & Right monumental numerals -->
  <text x="150" y="148" text-anchor="middle" class="numeral" fill="url(#digitGrad)">${leftDigit}</text>
  <text x="410" y="148" text-anchor="middle" class="numeral" fill="url(#digitGrad)">${rightDigit}</text>

  <!-- Center 0 / 1 transformed into frosted Bonsai-lock portal -->
  <circle cx="280" cy="112" r="52" class="portal-ring-outer" stroke-width="1.2" />
  <circle cx="280" cy="112" r="42" class="portal-disc" stroke-width="1.5" />
  <ellipse cx="280" cy="176" rx="34" ry="5" fill="#2ea06a" opacity="0.2" />
  ${emblemPaths}

  <!-- Tiny floating code accents -->
  <g class="float-badge">
    <rect x="334" y="54" width="38" height="20" rx="10" class="chip-bg" stroke-width="1" />
    <text x="353" y="67.5" text-anchor="middle" class="chip-text">&lt;/&gt;</text>
  </g>
</svg>`;
}

export function renderDocumentErrorHtml(
  options: DocumentErrorPageOptions,
): string {
  const copy = resolveErrorCopy(options);
  const safeOrigin = escapeHtml(options.adminOrigin.replace(/\/+$/, ""));
  const heroSvg = renderHeroSvg(copy.code, copy.emblem);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="robots" content="noindex,nofollow" />
<title>${escapeHtml(copy.pageTitle)}</title>
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<style>
  :root {
    color-scheme: dark light;
    --bg: #0b0d0c;
    --surface: rgba(23, 25, 24, 0.86);
    --surface-solid: #171918;
    --surface-hover: #212523;
    --border: rgba(255, 255, 255, 0.09);
    --border-strong: rgba(255, 255, 255, 0.16);
    --text: #ededed;
    --secondary: #a3a3a3;
    --muted: #767676;
    --accent: #2ea06a;
    --accent-hover: #268a5a;
    --accent-text: #4cc38a;
    --accent-soft: rgba(46, 160, 106, 0.14);
    --accent-border: rgba(46, 160, 106, 0.35);
    --arc: rgba(255, 255, 255, 0.065);
    --arc-faint: rgba(255, 255, 255, 0.032);
    --portal-bg: #121614;
    --portal-ring: rgba(76, 195, 138, 0.38);
    --portal-outer: rgba(255, 255, 255, 0.08);
    --chip-bg: #151917;
    --chip-border: rgba(76, 195, 138, 0.35);
    --canvas-glow-1: rgba(46, 160, 106, 0.17);
    --canvas-glow-2: rgba(56, 189, 248, 0.08);
    --canvas-glow-3: rgba(46, 160, 106, 0.07);
  }
  @media (prefers-color-scheme: light) {
    :root {
      --bg: #eef4f8;
      --surface: rgba(255, 255, 255, 0.88);
      --surface-solid: #ffffff;
      --surface-hover: #f3f5f7;
      --border: rgba(15, 23, 42, 0.09);
      --border-strong: rgba(15, 23, 42, 0.16);
      --text: #14171a;
      --secondary: #4b5563;
      --muted: #6b7280;
      --accent: #1f8a58;
      --accent-hover: #197349;
      --accent-text: #197349;
      --accent-soft: rgba(31, 138, 88, 0.10);
      --accent-border: rgba(31, 138, 88, 0.30);
      --arc: rgba(15, 23, 42, 0.07);
      --arc-faint: rgba(15, 23, 42, 0.035);
      --portal-bg: #ffffff;
      --portal-ring: rgba(31, 138, 88, 0.40);
      --portal-outer: rgba(15, 23, 42, 0.08);
      --chip-bg: #ffffff;
      --chip-border: rgba(31, 138, 88, 0.32);
      --canvas-glow-1: rgba(167, 234, 210, 0.58);
      --canvas-glow-2: rgba(186, 224, 250, 0.52);
      --canvas-glow-3: rgba(209, 242, 232, 0.45);
    }
  }
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    min-height: 100%;
    font-family: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    background: var(--bg);
    color: var(--text);
    -webkit-font-smoothing: antialiased;
  }
  body {
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    background:
      radial-gradient(900px 520px at 50% -8%, var(--canvas-glow-1), transparent 65%),
      radial-gradient(700px 440px at 85% 95%, var(--canvas-glow-2), transparent 60%),
      radial-gradient(620px 420px at 15% 88%, var(--canvas-glow-3), transparent 60%),
      var(--bg);
  }
  .topbar {
    width: 100%;
    max-width: 960px;
    margin: 0 auto;
    padding: 20px 24px 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    text-decoration: none;
    color: var(--text);
    font-size: 15px;
    font-weight: 600;
    letter-spacing: -0.02em;
  }
  .brand-mark {
    width: 28px;
    height: 28px;
    border-radius: 8px;
    background: var(--accent);
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 12px;
    font-weight: 700;
    box-shadow: 0 2px 10px rgba(46, 160, 106, 0.28);
  }
  .stage {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 24px 20px 48px;
  }
  .container {
    width: 100%;
    max-width: 580px;
    text-align: center;
  }
  .hero-svg {
    width: 100%;
    max-width: 520px;
    height: auto;
    display: block;
    margin: 0 auto 8px;
    color: var(--text);
  }
  .arc { stroke: var(--arc); }
  .arc-faint { stroke: var(--arc-faint); }
  .hill { stroke: var(--arc); }
  .stars { fill: var(--accent-text); }
  .numeral {
    font-size: 104px;
    font-weight: 750;
    letter-spacing: -0.05em;
    font-family: Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .portal-ring-outer { fill: none; stroke: var(--portal-outer); }
  .portal-disc { fill: var(--portal-bg); stroke: var(--portal-ring); }
  .emblem-stroke { stroke: var(--accent-text); }
  .emblem-fill { fill: var(--accent-text); }
  .chip-bg { fill: var(--chip-bg); stroke: var(--chip-border); }
  .chip-text {
    fill: var(--accent-text);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 10px;
    font-weight: 700;
  }
  .status-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 4px 12px;
    border-radius: 999px;
    border: 1px solid var(--accent-border);
    background: var(--accent-soft);
    color: var(--accent-text);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11.5px;
    font-weight: 600;
    letter-spacing: 0.01em;
    margin-bottom: 14px;
  }
  .status-dot {
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--accent-text);
  }
  h1 {
    margin: 0 0 10px;
    font-size: clamp(22px, 4vw, 28px);
    line-height: 1.2;
    font-weight: 650;
    letter-spacing: -0.03em;
    color: var(--text);
  }
  .desc {
    margin: 0 auto 24px;
    max-width: 460px;
    font-size: 14.5px;
    line-height: 1.6;
    color: var(--secondary);
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: center;
    gap: 10px;
    margin-bottom: 28px;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 40px;
    padding: 0 18px;
    border-radius: 10px;
    font-size: 13.5px;
    font-weight: 600;
    text-decoration: none;
    transition: background-color 140ms ease, border-color 140ms ease, transform 140ms ease;
    cursor: pointer;
  }
  .btn:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .btn-primary {
    background: var(--accent);
    color: #ffffff;
    border: 1px solid transparent;
    box-shadow: 0 4px 16px rgba(46, 160, 106, 0.25);
  }
  .btn-primary:hover {
    background: var(--accent-hover);
  }
  .btn-secondary {
    background: var(--surface);
    color: var(--text);
    border: 1px solid var(--border-strong);
  }
  .btn-secondary:hover {
    background: var(--surface-hover);
  }
  .footnote {
    margin: 0 auto;
    max-width: 460px;
    padding-top: 20px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    line-height: 1.6;
    color: var(--muted);
  }
</style>
</head>
<body>
  <header class="topbar">
    <a class="brand" href="${safeOrigin}/">
      <span class="brand-mark" aria-hidden="true">&lt;/&gt;</span>
      <span>Bonsai</span>
    </a>
  </header>
  <main class="stage">
    <section class="container" aria-labelledby="err-heading">
      ${heroSvg}
      <div class="status-pill">
        <span class="status-dot" aria-hidden="true"></span>
        <span>${escapeHtml(copy.badge)}</span>
      </div>
      <h1 id="err-heading">${escapeHtml(copy.heading)}</h1>
      <p class="desc">${escapeHtml(copy.description)}</p>
      <div class="actions">
        <a class="btn btn-primary" href="${escapeHtml(copy.primaryHref)}">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
          <span>${escapeHtml(copy.primaryLabel)}</span>
        </a>
        <a class="btn btn-secondary" href="${escapeHtml(copy.secondaryHref)}">
          <span>${escapeHtml(copy.secondaryLabel)}</span>
        </a>
      </div>
      <p class="footnote">${escapeHtml(copy.footnote)}</p>
    </section>
  </main>
</body>
</html>`;
}

export function documentErrorPageResponse(
  options: DocumentErrorPageOptions,
): Response {
  const html = renderDocumentErrorHtml(options);
  return new Response(options.method === "HEAD" ? null : html, {
    status: options.status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": "inline",
      "Cache-Control": "no-store, no-transform",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors ${options.adminOrigin}`,
    },
  });
}
