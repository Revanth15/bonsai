import { Fragment, useMemo, useState, type ReactNode } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import { common, createLowlight } from "lowlight";
import { Check, Code, Copy } from "kubai-icons-react/line";
import { cn } from "@/lib/utils";

const lowlight = createLowlight(common);

const LANGUAGE_LABELS: Record<string, string> = {
  py: "Python",
  python: "Python",
  js: "JavaScript",
  javascript: "JavaScript",
  ts: "TypeScript",
  typescript: "TypeScript",
  jsx: "JSX",
  tsx: "TSX",
  c: "C",
  cpp: "C++",
  "c++": "C++",
  cs: "C#",
  csharp: "C#",
  java: "Java",
  go: "Go",
  rust: "Rust",
  rs: "Rust",
  sql: "SQL",
  bash: "Bash",
  sh: "Shell",
  shell: "Shell",
  zsh: "Shell",
  html: "HTML",
  xml: "XML",
  css: "CSS",
  scss: "SCSS",
  json: "JSON",
  yaml: "YAML",
  yml: "YAML",
  md: "Markdown",
  markdown: "Markdown",
  rb: "Ruby",
  ruby: "Ruby",
  php: "PHP",
  swift: "Swift",
  kotlin: "Kotlin",
  r: "R",
  graphql: "GraphQL",
  diff: "Diff",
  dockerfile: "Dockerfile",
  plaintext: "Plain Text",
  text: "Plain Text",
  txt: "Plain Text",
};

interface HastNode {
  type: string;
  value?: string;
  tagName?: string;
  properties?: { className?: string[] | string };
  children?: HastNode[];
}

function renderHastNodes(nodes: HastNode[], prefix: string): ReactNode[] {
  return nodes.map((node, idx) => {
    const key = `${prefix}-${idx}`;
    if (node.type === "text") {
      return <Fragment key={key}>{node.value ?? ""}</Fragment>;
    }
    if (node.type === "element") {
      const cls = node.properties?.className;
      const className = Array.isArray(cls) ? cls.join(" ") : cls;
      return (
        <span key={key} className={className}>
          {node.children ? renderHastNodes(node.children, key) : null}
        </span>
      );
    }
    return null;
  });
}

function formatLanguageLabel(lang?: string): string {
  if (!lang) return "Code";
  const lower = lang.trim().toLowerCase();
  return LANGUAGE_LABELS[lower] ?? lang.trim().toUpperCase();
}

function parseFenceMeta(info: string): { language?: string; filename?: string } {
  const trimmed = info.trim();
  if (!trimmed) return {};
  const titleMatch = /(?:title|file|filename)=["']([^"']+)["']/i.exec(trimmed);
  const parts = trimmed.split(/\s+/);
  const language = parts[0] || undefined;
  let filename = titleMatch?.[1];
  if (!filename && parts.length > 1 && !parts[1].includes("=")) {
    filename = parts.slice(1).join(" ");
  }
  return { language, filename };
}

const SAFE_SVG_TAGS = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "ellipse",
  "rect",
  "line",
  "polyline",
  "polygon",
  "text",
  "tspan",
  "defs",
  "lineargradient",
  "radialgradient",
  "stop",
  "marker",
  "clippath",
  "title",
  "desc",
]);

const SAFE_SVG_ATTRS = new Set([
  "viewbox",
  "width",
  "height",
  "xmlns",
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "opacity",
  "d",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "points",
  "transform",
  "text-anchor",
  "dominant-baseline",
  "font-size",
  "font-weight",
  "font-family",
  "letter-spacing",
  "dx",
  "dy",
  "id",
  "offset",
  "stop-color",
  "stop-opacity",
  "markerwidth",
  "markerheight",
  "refx",
  "refy",
  "orient",
  "preserveaspectratio",
  "aria-label",
  "role",
]);

const UNSAFE_ATTR_VALUE_RE = /javascript:|vbscript:|data:|expression\s*\(|url\s*\(/i;

function sanitizeSvgNode(node: Element, doc: Document): Element | null {
  const tag = node.tagName.toLowerCase();
  if (!SAFE_SVG_TAGS.has(tag)) return null;

  const clean = doc.createElementNS("http://www.w3.org/2000/svg", node.tagName);
  for (const attr of Array.from(node.attributes)) {
    const name = attr.name.toLowerCase();
    if (name.startsWith("on") || !SAFE_SVG_ATTRS.has(name)) continue;
    if (UNSAFE_ATTR_VALUE_RE.test(attr.value)) continue;
    clean.setAttribute(attr.name, attr.value);
  }

  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      if (tag === "text" || tag === "tspan" || tag === "title" || tag === "desc") {
        clean.appendChild(doc.createTextNode(child.textContent ?? ""));
      }
    } else if (child.nodeType === Node.ELEMENT_NODE) {
      const sanitizedChild = sanitizeSvgNode(child as Element, doc);
      if (sanitizedChild) clean.appendChild(sanitizedChild);
    }
  }
  return clean;
}

export function sanitizeSvgMarkup(rawSvg: string): string | null {
  if (typeof DOMParser === "undefined") return null;
  try {
    const parser = new DOMParser();
    const parsed = parser.parseFromString(rawSvg, "image/svg+xml");
    const root = parsed.documentElement;
    if (!root || root.tagName.toLowerCase() !== "svg") return null;
    if (parsed.querySelector("parsererror")) return null;

    const outDoc = document.implementation.createDocument(
      "http://www.w3.org/2000/svg",
      "svg",
      null,
    );
    const cleaned = sanitizeSvgNode(root, outDoc);
    if (!cleaned) return null;
    cleaned.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    return new XMLSerializer().serializeToString(cleaned);
  } catch {
    return null;
  }
}

export function SafeSvg({
  svg,
  className,
}: {
  svg: string;
  className?: string;
}) {
  const sanitized = useMemo(() => sanitizeSvgMarkup(svg), [svg]);
  if (!sanitized) return null;
  return (
    <div
      className={cn(
        "my-2 flex max-w-full items-center justify-center overflow-x-auto rounded-lg border border-border bg-surface-sub p-3 [&_svg]:h-auto [&_svg]:max-h-[320px] [&_svg]:max-w-full",
        className,
      )}
      dangerouslySetInnerHTML={{ __html: sanitized }}
    />
  );
}

function KatexSpan({
  expr,
  displayMode = false,
}: {
  expr: string;
  displayMode?: boolean;
}) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(expr, {
        displayMode,
        throwOnError: false,
        trust: false,
        strict: "ignore",
      });
    } catch {
      return null;
    }
  }, [expr, displayMode]);

  if (!html) {
    return (
      <code className="rounded bg-surface-hover px-1 py-0.5 font-mono text-[0.9em]">
        {expr}
      </code>
    );
  }

  return displayMode ? (
    <div
      className="my-2 overflow-x-auto py-1 text-center"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  ) : (
    <span
      className="inline-block align-baseline"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * Pure React inline tokenizer: supports inline math ($...$ and \(...\)),
 * inline code (`...`), bold (**...**), italic (*...*), strikethrough (~~...~~),
 * and safe http(s) links [text](url). Never renders raw HTML.
 */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tokenRe =
    /(\$\$(?:\\\$|[^$])+\$\$|\$(?:\\\$|[^$\n])+\$|\\\((?:\\\)|.)+?\\\)|`[^`\n]+`|\*\*[^*\n]+?\*\*|~~[^~\n]+?~~|\*[^*\n]+?\*|\[[^\]]+\]\(([^)]+)\))/g;

  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let seq = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${seq++}`;

    if (token.startsWith("$$") && token.endsWith("$$")) {
      nodes.push(
        <KatexSpan key={key} expr={token.slice(2, -2).trim()} displayMode />,
      );
    } else if (token.startsWith("$") && token.endsWith("$")) {
      nodes.push(<KatexSpan key={key} expr={token.slice(1, -1).trim()} />);
    } else if (token.startsWith("\\(") && token.endsWith("\\)")) {
      nodes.push(<KatexSpan key={key} expr={token.slice(2, -2).trim()} />);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded border border-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[0.88em] text-foreground"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key} className="font-semibold text-foreground">
          {renderInline(token.slice(2, -2), key)}
        </strong>,
      );
    } else if (token.startsWith("~~") && token.endsWith("~~")) {
      nodes.push(
        <del key={key} className="opacity-75">
          {renderInline(token.slice(2, -2), key)}
        </del>,
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={key} className="italic">
          {renderInline(token.slice(1, -1), key)}
        </em>,
      );
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch && isSafeHttpUrl(linkMatch[2].trim())) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2].trim()}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary-text underline underline-offset-2 hover:opacity-85"
          >
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else {
      nodes.push(token);
    }

    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

export function CodeBlock({
  content,
  language,
  filename,
  className,
}: {
  content: string;
  language?: string;
  filename?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const normalizedContent = useMemo(
    () => content.replace(/\r\n/g, "\n").replace(/\n$/, ""),
    [content],
  );

  const { highlightedNodes, resolvedLanguage } = useMemo(() => {
    const rawLang = language?.trim().toLowerCase();
    const isPlain =
      rawLang === "text" || rawLang === "txt" || rawLang === "plaintext";

    if (isPlain) {
      return {
        highlightedNodes: null as ReactNode[] | null,
        resolvedLanguage: "plaintext",
      };
    }

    try {
      if (rawLang && lowlight.registered(rawLang)) {
        const tree = lowlight.highlight(rawLang, normalizedContent);
        return {
          highlightedNodes: renderHastNodes(
            tree.children as unknown as HastNode[],
            "hl",
          ),
          resolvedLanguage: rawLang,
        };
      }
      if (!rawLang && normalizedContent.trim().length > 0) {
        const auto = lowlight.highlightAuto(normalizedContent);
        const detected = auto.data?.language;
        return {
          highlightedNodes: renderHastNodes(
            auto.children as unknown as HastNode[],
            "hl",
          ),
          resolvedLanguage: detected || undefined,
        };
      }
    } catch {
      // Fallback to plain text if highlighting fails on malformed input.
    }

    return {
      highlightedNodes: null as ReactNode[] | null,
      resolvedLanguage: rawLang || undefined,
    };
  }, [normalizedContent, language]);

  const lineCount = useMemo(
    () => (normalizedContent ? normalizedContent.split("\n").length : 1),
    [normalizedContent],
  );
  const showLineNumbers = lineCount > 1;
  const displayLang = formatLanguageLabel(resolvedLanguage ?? language);

  const handleCopy = () => {
    void navigator.clipboard
      ?.writeText(normalizedContent)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      })
      .catch(() => {});
  };

  return (
    <div
      data-testid="code-block"
      data-language={resolvedLanguage ?? language ?? "code"}
      className={cn(
        "quiz-code-block my-2.5 overflow-hidden rounded-lg border border-border",
        className,
      )}
    >
      <div className="quiz-code-header flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <Code
            className="h-3.5 w-3.5 shrink-0 text-primary-text"
            aria-hidden="true"
          />
          <span className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[10.5px] font-semibold tracking-wide text-foreground">
            {displayLang}
          </span>
          {filename ? (
            <span className="truncate font-mono text-[11px] text-secondary">
              {filename}
            </span>
          ) : null}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex cursor-pointer items-center gap-1 rounded border-0 bg-transparent px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground print:hidden"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-primary-text" trigger="parent" aria-hidden="true" />
              <span className="text-primary-text">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" trigger="parent" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="flex overflow-x-auto">
        {showLineNumbers ? (
          <div
            aria-hidden="true"
            className="quiz-code-gutter select-none border-r border-border px-2.5 py-3 text-right font-mono text-[12px] leading-[1.65]"
          >
            {Array.from({ length: lineCount }, (_, idx) => (
              <div key={idx}>{idx + 1}</div>
            ))}
          </div>
        ) : null}
        <pre className="m-0 flex-1 overflow-x-auto p-3 font-mono text-[12.5px] leading-[1.65] text-foreground">
          <code>{highlightedNodes ?? normalizedContent}</code>
        </pre>
      </div>
    </div>
  );
}

export function RichMarkdown({
  text,
  inline = false,
  className,
}: {
  text: string;
  inline?: boolean;
  className?: string;
}) {
  if (inline) {
    return (
      <span className={className}>{renderInline(text, "inline")}</span>
    );
  }

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const { language: lang, filename } = parseFenceMeta(trimmed.slice(3));
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push(
        <CodeBlock
          key={`b-${blockKey++}`}
          language={lang}
          filename={filename}
          content={codeLines.join("\n")}
        />,
      );
      continue;
    }

    // Display math block $$ ... $$
    if (trimmed.startsWith("$$")) {
      if (trimmed.endsWith("$$") && trimmed.length > 4) {
        blocks.push(
          <KatexSpan
            key={`b-${blockKey++}`}
            expr={trimmed.slice(2, -2).trim()}
            displayMode
          />,
        );
        i += 1;
        continue;
      }
      const mathLines: string[] = [trimmed.slice(2)];
      i += 1;
      while (i < lines.length && !lines[i].trim().endsWith("$$")) {
        mathLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        mathLines.push(lines[i].trim().slice(0, -2));
        i += 1;
      }
      blocks.push(
        <KatexSpan
          key={`b-${blockKey++}`}
          expr={mathLines.join("\n").trim()}
          displayMode
        />,
      );
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2], `h-${blockKey}`);
      const cls =
        level === 1
          ? "mt-3 mb-1.5 text-[16px] font-semibold text-foreground"
          : level === 2
            ? "mt-3 mb-1.5 text-[14.5px] font-semibold text-foreground"
            : "mt-2.5 mb-1 text-[13.5px] font-semibold text-foreground";
      blocks.push(
        <div key={`b-${blockKey++}`} className={cls}>
          {content}
        </div>,
      );
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)+\|?\s*$/.test(lines[i + 1])
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const headers = parseRow(lines[i]);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
        bodyRows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`b-${blockKey++}`}
          className="my-2 overflow-x-auto rounded-lg border border-border"
        >
          <table className="w-full border-collapse text-left text-[12.5px]">
            <thead className="bg-surface">
              <tr>
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="border-b border-border px-3 py-1.5 font-semibold text-foreground"
                  >
                    {renderInline(h, `th-${blockKey}-${idx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="border-b border-border last:border-b-0"
                >
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-3 py-1.5 text-secondary"
                    >
                      {renderInline(cell, `td-${blockKey}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`b-${blockKey++}`}
          className="my-2 border-l-2 border-primary-border bg-surface-sub px-3 py-1.5 text-[13px] text-secondary"
        >
          {renderInline(quoteLines.join(" "), `bq-${blockKey}`)}
        </blockquote>,
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul
          key={`b-${blockKey++}`}
          className="my-1.5 list-disc space-y-1 pl-5 text-[13.5px] leading-[1.6]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ul-${blockKey}-${idx}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={`b-${blockKey++}`}
          className="my-1.5 list-decimal space-y-1 pl-5 text-[13.5px] leading-[1.6]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `ol-${blockKey}-${idx}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !lines[i].trim().startsWith("$$") &&
      !/^#{1,4}\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith(">") &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p
        key={`b-${blockKey++}`}
        className="my-1.5 text-[13.5px] leading-[1.65] text-foreground first:mt-0 last:mb-0"
      >
        {paraLines.map((pl, idx) => (
          <Fragment key={idx}>
            {idx > 0 ? <br /> : null}
            {renderInline(pl, `p-${blockKey}-${idx}`)}
          </Fragment>
        ))}
      </p>,
    );
  }

  return <div className={cn("min-w-0", className)}>{blocks}</div>;
}
