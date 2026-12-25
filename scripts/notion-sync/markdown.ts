import type { LocalizedAsset, NotionPageMeta } from './types.ts';

export interface MarkdownTransformContext {
  slug: string;
  /** Map of normalized 32-char lowercase Notion page ID (no hyphens) -> blog slug. */
  publishedSlugByPageId: Map<string, string>;
  resolveAsset: (url: string) => Promise<LocalizedAsset>;
  warn: (message: string) => void;
}

export interface MarkdownTransformResult {
  markdown: string;
  assetRelKeys: string[];
}

export function normalizeNotionId(rawId: string): string {
  return rawId.replaceAll('-', '').toLowerCase();
}

function escapeHtmlAttr(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function unescapeHtmlAttr(value: string): string {
  return value
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}

function escapeMarkdownAlt(value: string): string {
  return value
    // Strip Markdown links [label](url) -> label so alt text stays readable.
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Unescape common markdown escapes before re-escaping brackets.
    .replace(/\\([\\`*_{}[\]()#+\-.!~])/g, '$1')
    .replaceAll('\n', ' ')
    .replaceAll('[', '\\[')
    .replaceAll(']', '\\]')
    .trim();
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrString)) !== null) {
    attrs[match[1]] = unescapeHtmlAttr(match[2] ?? match[3] ?? '');
  }
  return attrs;
}

async function runWithLimit<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const count = Math.min(Math.max(1, limit), items.length);
  await Promise.all(
    Array.from({ length: count }, async () => {
      while (true) {
        const current = index;
        index += 1;
        if (current >= items.length) return;
        await worker(items[current]);
      }
    }),
  );
}

/**
 * Normalizes Notion-flavored Markdown v2 tags into semantic HTML/Markdown that
 * Astro renders cleanly without client-side JavaScript (except tiny tab switching).
 * Called strictly on non-code-block segments so fenced code examples stay intact.
 */
function normalizeNotionTags(markdown: string, warn: (msg: string) => void): string {
  let result = markdown;

  // Remove empty spacer tags and Notion's inline TOC (PostLayout provides a sticky TOC).
  result = result.replace(/^\s*<p\s*\/>\s*$/gm, '');
  result = result.replace(/^\s*<table-of-contents\b[^>]*\/>\s*$/gm, '');

  // Unwrap Notion v2 <p>...</p> blocks so CommonMark and remark-math parse inline syntax inside.
  result = result.replace(
    /^([ \t]*)<p>([ \t]*\n)?([\s\S]*?)(\n[ \t]*)?<\/p>[ \t]*$/gm,
    (_full, indent: string, _leadNl: string | undefined, inner: string) => {
      const lines = inner
        .replace(/^\n+|\n+$/g, '')
        .split('\n')
        .map((line) => {
          const stripped = line.trimEnd();
          if (!stripped.trim()) return '';
          if (indent && !stripped.startsWith(indent)) {
            return `${indent}${stripped.trimStart()}`;
          }
          return stripped;
        });
      return lines.join('\n');
    },
  );

  // Convert colored <p color="...">...</p> blocks into div wrappers with blank lines.
  result = result.replace(
    /^([ \t]*)<p\s+color\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>([\s\S]*?)<\/p>[ \t]*$/gm,
    (_full, _indent: string, doubleVal: string, singleVal: string, inner: string) => {
      const colorName = (doubleVal ?? singleVal ?? '').replace(/[^a-z0-9_-]/gi, '');
      const body = inner.replace(/^\n+|\n+$/g, '').trim();
      return `\n<div class="notion-color-${colorName}">\n\n${body}\n\n</div>\n`;
    },
  );

  // Convert standalone HTML heading blocks <h1>...</h1>..<h3>...</h3> to Markdown headings for TOC.
  result = result.replace(
    /^<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>\s*$/gm,
    (_full, level: string, inner: string) => {
      const hashes = '#'.repeat(Number(level));
      const text = inner.trim().replace(/\s*\n\s*/g, ' ');
      return `\n${hashes} ${text}\n`;
    },
  );

  // Convert <link-preview url="..." source="..." /> to Markdown link.
  result = result.replace(
    /<link-preview\b([^>]*?)\/>/g,
    (_full, rawAttrs: string) => {
      const attrs = parseAttributes(rawAttrs);
      const target = attrs.source || attrs.url;
      if (!target) return '';
      return `[${target}](${target})`;
    },
  );

  // Convert <quote>...</quote>
  result = result.replace(
    /<quote\b[^>]*>([\s\S]*?)<\/quote>/g,
    (_full, inner: string) => {
      const body = inner.replace(/^\n+|\n+$/g, '').trim();
      return `\n<blockquote class="notion-quote">\n\n${body}\n\n</blockquote>\n`;
    },
  );

  // Convert <columns> / <column ratio="...">...</column> with blank lines so Markdown images inside parse properly.
  result = result.replace(/<columns\b[^>]*>/g, '\n<div class="notion-columns">\n');
  result = result.replace(/<\/columns>/g, '\n</div>\n');
  result = result.replace(/<column\b([^>]*)>/g, (_full, rawAttrs: string) => {
    const attrs = parseAttributes(rawAttrs);
    const ratioNum = Number(attrs.ratio);
    const style =
      Number.isFinite(ratioNum) && ratioNum > 0
        ? ` style="--col-ratio: ${ratioNum}"`
        : '';
    return `\n<div class="notion-column"${style}>\n\n`;
  });
  result = result.replace(/<\/column>/g, '\n\n</div>\n');

  // Convert <tabs><tab icon="...">Title\n\nBody</tab></tabs>
  result = result.replace(
    /<tabs\b[^>]*>([\s\S]*?)<\/tabs>/g,
    (_full, tabsInner: string) => {
      const tabs: Array<{ label: string; body: string }> = [];
      const tabRe = /<tab\b([^>]*)>([\s\S]*?)<\/tab>/g;
      let match: RegExpExecArray | null;
      while ((match = tabRe.exec(tabsInner)) !== null) {
        const attrs = parseAttributes(match[1]);
        const inner = match[2].replace(/^\n+|\n+$/g, '');
        const parts = inner.split(/\n{2,}/);
        const title = (parts.shift() ?? `Tab ${tabs.length + 1}`).trim();
        const label = attrs.icon ? `${attrs.icon} ${title}` : title;
        const body = parts.join('\n\n').trim();
        tabs.push({ label, body });
      }
      if (tabs.length === 0) return '';

      const buttons = tabs
        .map(
          (tab, idx) =>
            `<button type="button" class="notion-tab-btn" role="tab" aria-selected="${idx === 0 ? 'true' : 'false'}" data-tab-index="${idx}">${escapeHtmlAttr(tab.label)}</button>`,
        )
        .join('\n');

      const panels = tabs
        .map(
          (tab, idx) =>
            `<div class="notion-tab-panel" role="tabpanel" data-tab-panel="${idx}"${idx === 0 ? '' : ' hidden'}>\n\n${tab.body}\n\n</div>`,
        )
        .join('\n');

      return `\n<div class="notion-tabs">\n<div class="notion-tab-list" role="tablist">\n${buttons}\n</div>\n${panels}\n</div>\n`;
    },
  );

  // Convert <callout icon="..." color="...">...</callout>
  result = result.replace(
    /<callout([^>]*)>([\s\S]*?)<\/callout>/g,
    (_full, rawAttrs: string, inner: string) => {
      const attrs = parseAttributes(rawAttrs);
      const color = attrs.color ? ` data-color="${escapeHtmlAttr(attrs.color)}"` : '';
      const icon = attrs.icon ? ` data-icon="${escapeHtmlAttr(attrs.icon)}"` : '';
      const trimmedInner = inner.replace(/^\n+|\n+$/g, '');
      const header = attrs.icon
        ? `<div class="notion-callout-icon" aria-hidden="true">${escapeHtmlAttr(attrs.icon)}</div>\n`
        : '';
      return `\n<aside class="notion-callout"${color}${icon}>\n${header}<div class="notion-callout-content">\n\n${trimmedInner}\n\n</div>\n</aside>\n`;
    },
  );

  // Convert <toggle>summary\n\nbody</toggle>
  result = result.replace(
    /<toggle([^>]*)>([\s\S]*?)<\/toggle>/g,
    (_full, _rawAttrs: string, inner: string) => {
      const normalizedInner = inner.replace(/^\n+|\n+$/g, '');
      const parts = normalizedInner.split(/\n{2,}/);
      const summary = (parts.shift() ?? 'Details').trim();
      const body = parts.join('\n\n').trim();
      if (!body) {
        return `\n<details class="notion-toggle">\n<summary>${summary}</summary>\n</details>\n`;
      }
      return `\n<details class="notion-toggle">\n<summary>${summary}</summary>\n\n${body}\n\n</details>\n`;
    },
  );

  // Convert <span color="...">...</span> to CSS class hook
  result = result.replace(
    /<span\s+color\s*=\s*(?:"([^"]*)"|'([^']*)')\s*>/g,
    (_full, doubleVal: string, singleVal: string) => {
      const colorName = (doubleVal ?? singleVal ?? '').replace(/[^a-z0-9_-]/gi, '');
      return `<span class="notion-color-${colorName}">`;
    },
  );

  // Unescape ruby-family HTML tags that Notion Markdown v2 exports with a leading backslash
  // (e.g. `\<ruby>呉音\<rt>ごおん\</rt>\</ruby>`), leaving inline code and non-ruby escapes intact.
  result = result
    .split(/(`[^`\n]+`)/g)
    .map((segment, idx) =>
      idx % 2 === 0
        ? segment.replace(/\\<(\/?(?:ruby|rt|rp|rb)(?:\s[^>]*)?)>/gi, '<$1>')
        : segment,
    )
    .join('');

  // Warn about <unknown .../> blocks instead of failing silently
  const unknownMatches = result.match(/<unknown\b[^>]*\/?>/g);
  if (unknownMatches && unknownMatches.length > 0) {
    warn(
      `Found ${unknownMatches.length} <unknown> Notion block(s); review rendered output manually.`,
    );
  }

  // Collapse excessive blank lines
  result = result.replace(/\n{4,}/g, '\n\n\n');
  return result;
}

function extractNotionPageIdFromUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (host !== 'www.notion.so' && host !== 'notion.so' && !host.endsWith('.notion.site')) {
      return null;
    }
    const idMatch = parsed.pathname.match(
      /([0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:$|\b)/i,
    );
    return idMatch ? normalizeNotionId(idMatch[1]) : null;
  } catch {
    return null;
  }
}

export async function transformNotionMarkdown(
  rawMarkdown: string,
  context: MarkdownTransformContext,
): Promise<MarkdownTransformResult> {
  const assetRelKeys = new Set<string>();
  const urlCache = new Map<string, LocalizedAsset>();

  const resolveCached = async (url: string): Promise<LocalizedAsset> => {
    const cached = urlCache.get(url);
    if (cached) return cached;
    const resolved = await context.resolveAsset(url);
    urlCache.set(url, resolved);
    if (resolved.kind === 'local') {
      assetRelKeys.add(resolved.assetRelKey);
    }
    return resolved;
  };

  const content = rawMarkdown.replace(/\r\n/g, '\n');

  const PAIRED_IMAGE_RE = /^([ \t]*)<image\b((?:[^>"']|"[^"]*"|'[^']*')*?)(?<!\/)>([\s\S]*?)<\/image>/gm;
  const SELF_CLOSING_IMAGE_RE = /^([ \t]*)<image\b((?:[^>"']|"[^"]*"|'[^']*')*?)\/>/gm;
  const MD_IMAGE_RE = /!\[([^\]]*)\]\((?:<([^>]+)>|([^\s)]+))(\s+"[^"]*")?\)/g;
  const HTML_IMG_RE = /(<img\b[^>]*\bsrc\s*=\s*["'])(https?:\/\/[^"']+)(["'][^>]*>)/gi;

  // Split around fenced code blocks so we never mutate code examples.
  const segments = content.split(/(```[\s\S]*?```)/g);
  for (let i = 0; i < segments.length; i += 2) {
    let segment = normalizeNotionTags(segments[i], (msg) =>
      context.warn(`[${context.slug}] ${msg}`),
    );

    // Prefetch all unique HTTP(S) image URLs in this segment with bounded concurrency (4).
    const urlsToResolve = new Set<string>();
    for (const match of segment.matchAll(PAIRED_IMAGE_RE)) {
      const src = parseAttributes(match[2]).source;
      if (src && (src.startsWith('http://') || src.startsWith('https://'))) {
        urlsToResolve.add(src);
      }
    }
    for (const match of segment.matchAll(SELF_CLOSING_IMAGE_RE)) {
      const src = parseAttributes(match[2]).source;
      if (src && (src.startsWith('http://') || src.startsWith('https://'))) {
        urlsToResolve.add(src);
      }
    }
    for (const match of segment.matchAll(MD_IMAGE_RE)) {
      const src = match[2] ?? match[3];
      if (src && (src.startsWith('http://') || src.startsWith('https://'))) {
        urlsToResolve.add(src);
      }
    }
    for (const match of segment.matchAll(HTML_IMG_RE)) {
      const src = unescapeHtmlAttr(match[2]);
      if (src && (src.startsWith('http://') || src.startsWith('https://'))) {
        urlsToResolve.add(src);
      }
    }

    if (urlsToResolve.size > 0) {
      await runWithLimit([...urlsToResolve], 4, async (url) => {
        await resolveCached(url);
      });
    }

    const resolveSyncTarget = (url: string): string => {
      const localized = urlCache.get(url);
      if (!localized) return url;
      return localized.kind === 'local' ? localized.relativePath : localized.url;
    };

    // 1. Rewrite Notion v2 paired <image source="...">caption</image>
    segment = segment.replace(
      PAIRED_IMAGE_RE,
      (fullMatch, indent: string, rawAttrs: string, rawCaption: string) => {
        const src = parseAttributes(rawAttrs).source;
        if (!src || (!src.startsWith('http://') && !src.startsWith('https://'))) {
          return fullMatch;
        }
        const targetUrl = resolveSyncTarget(src);
        const caption = rawCaption.trim();
        const alt = escapeMarkdownAlt(caption);
        if (indent.length > 0) {
          return `${indent}![${alt}](${targetUrl})`;
        }
        if (caption) {
          return `\n<figure class="notion-figure">\n\n![${alt}](${targetUrl})\n\n<figcaption>\n\n${caption}\n\n</figcaption>\n</figure>\n`;
        }
        return `\n![](${targetUrl})\n`;
      },
    );

    // 2. Rewrite Notion v2 self-closing <image source="..." />
    segment = segment.replace(
      SELF_CLOSING_IMAGE_RE,
      (fullMatch, indent: string, rawAttrs: string) => {
        const src = parseAttributes(rawAttrs).source;
        if (!src || (!src.startsWith('http://') && !src.startsWith('https://'))) {
          return fullMatch;
        }
        const targetUrl = resolveSyncTarget(src);
        if (indent.length > 0) {
          return `${indent}![](${targetUrl})`;
        }
        return `\n![](${targetUrl})\n`;
      },
    );

    // 3. Rewrite Markdown images: ![alt](url) or ![alt](<url>)
    segment = segment.replace(
      MD_IMAGE_RE,
      (fullMatch, alt: string, angleUrl: string | undefined, plainUrl: string | undefined, titlePart: string | undefined) => {
        const url = angleUrl ?? plainUrl;
        if (!url || (!url.startsWith('http://') && !url.startsWith('https://'))) {
          return fullMatch;
        }
        const targetUrl = resolveSyncTarget(url);
        return `![${alt}](${targetUrl}${titlePart ?? ''})`;
      },
    );

    // 4. Rewrite HTML <img src="..."> tags
    segment = segment.replace(
      HTML_IMG_RE,
      (_fullMatch, prefix: string, rawUrl: string, suffix: string) => {
        const url = unescapeHtmlAttr(rawUrl);
        const targetUrl = resolveSyncTarget(url);
        return `${prefix}${targetUrl}${suffix}`;
      },
    );

    // 5. Trim accidental whitespace around Markdown link URLs and rewrite internal Notion page links
    segment = segment.replace(
      /(?<!\!)\[([^\]]+)\]\(\s*(https?:\/\/[^\s)]+?)\s*\)/g,
      (fullMatch, text: string, url: string) => {
        const targetId = extractNotionPageIdFromUrl(url);
        if (targetId) {
          const targetSlug = context.publishedSlugByPageId.get(targetId);
          if (targetSlug) {
            return `[${text}](/posts/${targetSlug})`;
          }
        }
        return fullMatch === `[${text}](${url})` ? fullMatch : `[${text}](${url})`;
      },
    );

    segments[i] = segment;
  }

  return {
    markdown: `${segments.join('').trim()}\n`,
    assetRelKeys: [...assetRelKeys],
  };
}

function yamlQuote(value: string): string {
  return JSON.stringify(value);
}

export function buildFrontmatter(
  meta: NotionPageMeta,
  cover?: LocalizedAsset | null,
): string {
  const lines: string[] = [
    '---',
    `title: ${yamlQuote(meta.title)}`,
    `slug: ${yamlQuote(meta.slug)}`,
    `publishedAt: ${yamlQuote(meta.publishedAt)}`,
    `updatedAt: ${yamlQuote(meta.updatedAt ?? meta.lastEditedTime)}`,
  ];

  if (meta.languages.length > 0) {
    lines.push('languages:');
    for (const lang of meta.languages) {
      lines.push(`  - ${yamlQuote(lang)}`);
    }
  } else {
    lines.push('languages: []');
  }

  if (meta.tags.length > 0) {
    lines.push('tags:');
    for (const tag of meta.tags) {
      lines.push(`  - ${yamlQuote(tag)}`);
    }
  } else {
    lines.push('tags: []');
  }

  if (meta.category) {
    lines.push(`category: ${yamlQuote(meta.category)}`);
  }

  if (meta.summary) {
    lines.push(`summary: ${yamlQuote(meta.summary)}`);
  }

  lines.push(`notionId: ${yamlQuote(meta.pageId)}`);

  if (cover?.kind === 'local') {
    lines.push(`cover: ${yamlQuote(cover.relativePath)}`);
  } else if (cover?.kind === 'external') {
    lines.push(`coverUrl: ${yamlQuote(cover.url)}`);
  }

  lines.push('---');
  return `${lines.join('\n')}\n\n`;
}
