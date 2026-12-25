import { createMarkdownProcessor, type MarkdownRenderer } from '@astrojs/markdown-remark';
import rehypeKatex from 'rehype-katex';
import remarkMath from 'remark-math';

export interface PreviewExtractOptions {
  maxChars?: number;
  maxBlocks?: number;
}

export interface PreviewExtractResult {
  markdown: string;
  truncated: boolean;
}

export interface RenderedPreview {
  html: string;
  truncated: boolean;
}

const DEFAULT_MAX_CHARS = 2000;
const DEFAULT_MAX_BLOCKS = 12;
const MAX_CODE_BLOCK_LINES = 10;
const VISUAL_LINE_UNITS = 72;
const MAX_VISUAL_LINES = 16;

function estimateVisualLines(blocks: string[]): number {
  let total = 0;
  for (let i = 0; i < blocks.length; i += 1) {
    const block = blocks[i];
    if (i > 0) {
      total += isHeadingBlock(block) ? 1.2 : 0.6;
    }
    const stripped = block
      .replace(/```[^\n]*\n?|\n?```/g, '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]+>/g, '');
    for (const rawLine of stripped.split('\n')) {
      const line = rawLine.trim();
      if (!line) continue;
      let units = 0;
      for (const ch of line) {
        units += /[\u3000-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(ch) ? 2 : 1;
      }
      total += Math.max(1, Math.ceil(units / VISUAL_LINE_UNITS));
    }
  }
  return total;
}

const SKIP_BLOCK_OPENERS: Array<{ tag: string; pattern: RegExp }> = [
  { tag: 'figure', pattern: /^<figure\b/i },
  { tag: 'table', pattern: /^<table\b/i },
  { tag: 'div', pattern: /^<div\b[^>]*class="[^"]*\bnotion-(?:columns|tabs)\b/i },
];

function visibleTextLength(block: string): number {
  return block
    .replace(/```[\s\S]*?```/g, (m) => m.slice(0, 80))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/[#>*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim().length;
}

function isHeadingBlock(block: string): boolean {
  return /^#{1,6}\s+\S/.test(block.trim()) && !block.trim().includes('\n');
}

function consumeNestedHtmlBlock(
  lines: string[],
  startIdx: number,
  tag: string,
): number {
  const openRe = new RegExp(`<${tag}\\b`, 'gi');
  const closeRe = new RegExp(`</${tag}>`, 'gi');
  let depth = 0;
  let i = startIdx;

  while (i < lines.length) {
    const line = lines[i];
    const opens = (line.match(openRe) ?? []).length;
    const closes = (line.match(closeRe) ?? []).length;
    depth += opens - closes;
    i += 1;
    if (depth <= 0) break;
  }

  return i;
}

function findManualMoreMarker(lines: string[]): number {
  let inFence = false;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (/^(`{3,}|~{3,})/.test(trimmed)) {
      inFence = !inFence;
      continue;
    }
    if (!inFence && /^<!--\s*more\s*-->$/i.test(trimmed)) {
      return i;
    }
  }
  return -1;
}

/**
 * Extract an atomic block-safe Markdown excerpt from a post body so previews
 * never slice inside fenced code blocks, display math, or HTML containers.
 */
export function extractPreviewMarkdown(
  body: string | undefined,
  options: PreviewExtractOptions = {},
): PreviewExtractResult {
  if (!body) return { markdown: '', truncated: false };

  const maxChars = options.maxChars ?? DEFAULT_MAX_CHARS;
  const maxBlocks = options.maxBlocks ?? DEFAULT_MAX_BLOCKS;
  const lines = body.replace(/\r\n/g, '\n').split('\n');

  const moreIdx = findManualMoreMarker(lines);
  if (moreIdx !== -1) {
    return {
      markdown: lines.slice(0, moreIdx).join('\n').trim(),
      truncated: true,
    };
  }

  const blocks: string[] = [];
  let totalChars = 0;
  let truncated = false;
  let i = 0;

  while (i < lines.length) {
    // Skip blank lines
    if (!lines[i].trim()) {
      i += 1;
      continue;
    }

    if (blocks.length >= maxBlocks || totalChars >= maxChars) {
      truncated = true;
      break;
    }

    const trimmed = lines[i].trim();

    // Horizontal rules
    if (/^(?:---+|\*\*\*+|___+)$/.test(trimmed)) {
      i += 1;
      continue;
    }

    // Standalone Markdown image lines -> skip in preview
    if (/^!\[[^\]]*\]\([^)]*\)$/.test(trimmed)) {
      truncated = true;
      i += 1;
      continue;
    }

    // Heavy HTML media/layout blocks -> skip in preview
    const skipOpener = SKIP_BLOCK_OPENERS.find((o) => o.pattern.test(trimmed));
    if (skipOpener) {
      truncated = true;
      i = consumeNestedHtmlBlock(lines, i, skipOpener.tag);
      continue;
    }

    // Fenced code blocks
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const fence = fenceMatch[1][0];
      const fenceLen = fenceMatch[1].length;
      const closeRe = new RegExp(`^\\s*${fence}{${fenceLen},}\\s*$`);
      const blockLines = [lines[i]];
      i += 1;
      while (i < lines.length) {
        blockLines.push(lines[i]);
        if (closeRe.test(lines[i])) {
          i += 1;
          break;
        }
        i += 1;
      }

      if (blockLines.length > MAX_CODE_BLOCK_LINES) {
        truncated = true;
        if (blocks.length > 0) break;
        continue;
      }

      const block = blockLines.join('\n');
      blocks.push(block);
      totalChars += visibleTextLength(block);
      continue;
    }

    // Display math blocks: $$ ... $$
    if (trimmed === '$$' || (trimmed.startsWith('$$') && !trimmed.endsWith('$$'))) {
      const blockLines = [lines[i]];
      i += 1;
      while (i < lines.length) {
        blockLines.push(lines[i]);
        if (lines[i].trim().endsWith('$$')) {
          i += 1;
          break;
        }
        i += 1;
      }
      const block = blockLines.join('\n');
      blocks.push(block);
      totalChars += visibleTextLength(block);
      continue;
    }

    // Callout / toggle / generic HTML block wrappers: skip if encountered early
    if (/^<(?:aside|details)\b/i.test(trimmed)) {
      truncated = true;
      const tag = /^<aside\b/i.test(trimmed) ? 'aside' : 'details';
      i = consumeNestedHtmlBlock(lines, i, tag);
      continue;
    }

    // Single-line ATX heading
    if (/^#{1,6}\s+/.test(trimmed)) {
      blocks.push(trimmed);
      totalChars += visibleTextLength(trimmed);
      i += 1;
      continue;
    }

    // Regular paragraph / blockquote / list block until next blank line or structural opener
    const blockLines: string[] = [];
    while (i < lines.length && lines[i].trim()) {
      const cur = lines[i].trim();
      if (
        blockLines.length > 0 &&
        (/^(`{3,}|~{3,})/.test(cur) ||
          cur === '$$' ||
          /^#{1,6}\s+/.test(cur) ||
          SKIP_BLOCK_OPENERS.some((o) => o.pattern.test(cur)) ||
          /^<(?:aside|details)\b/i.test(cur))
      ) {
        break;
      }
      blockLines.push(lines[i]);
      i += 1;
    }

    const block = blockLines.join('\n').trim();
    if (block) {
      blocks.push(block);
      totalChars += visibleTextLength(block);
    }
  }

  // Drop trailing orphan headings so previews never end awkwardly on a bare title.
  while (blocks.length > 1 && isHeadingBlock(blocks[blocks.length - 1])) {
    blocks.pop();
    truncated = true;
  }

  // Flag visually tall previews (e.g. CJK-heavy posts under maxChars/maxBlocks)
  // so SSR renders the fade mask + floating pill instead of hard-clipping at max-height.
  if (!truncated && estimateVisualLines(blocks) > MAX_VISUAL_LINES) {
    truncated = true;
  }

  return {
    markdown: blocks.join('\n\n'),
    truncated,
  };
}

/**
 * Tiny rehype plugin for card previews:
 * - Demotes h1-h6 to `<div class="preview-heading preview-hN">` (no duplicate IDs / document outline pollution)
 * - Turns `<a>` into `<span class="preview-link">` (no nested links or hidden focus traps)
 * - Removes stray `<img>` elements
 */
function rehypePreviewSanitize() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function transformNode(node: any): any | null {
    if (!node || typeof node !== 'object') return node;

    if (node.type === 'element') {
      const tag = String(node.tagName || '').toLowerCase();

      if (tag === 'img' || tag === 'figure' || tag === 'figcaption') {
        return null;
      }

      if (/^h[1-6]$/.test(tag)) {
        node.tagName = 'div';
        node.properties = {
          className: ['preview-heading', `preview-${tag}`],
        };
      } else if (tag === 'a') {
        const rawHref = typeof node.properties?.href === 'string' ? node.properties.href.trim() : '';
        const isSafeHref =
          rawHref !== '' &&
          (/^(?:https?:|mailto:)/i.test(rawHref) ||
            rawHref.startsWith('/') ||
            rawHref.startsWith('#') ||
            rawHref.startsWith('./') ||
            rawHref.startsWith('../'));

        if (!isSafeHref) {
          node.tagName = 'span';
          node.properties = {
            className: ['preview-link'],
          };
        } else {
          const existingClasses = Array.isArray(node.properties?.className)
            ? node.properties.className
            : typeof node.properties?.className === 'string'
              ? node.properties.className.split(/\s+/).filter(Boolean)
              : [];
          const className = existingClasses.includes('preview-link')
            ? existingClasses
            : [...existingClasses, 'preview-link'];
          const nextProps: Record<string, unknown> = {
            ...node.properties,
            href: rawHref,
            className,
          };
          if (/^https?:\/\//i.test(rawHref)) {
            nextProps.target = '_blank';
            nextProps.rel = 'noopener noreferrer';
          }
          node.properties = nextProps;
        }
      }
    }

    if (Array.isArray(node.children)) {
      node.children = node.children
        .map(transformNode)
        .filter((child: unknown) => child !== null);
    }

    return node;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (tree: any) => {
    transformNode(tree);
  };
}

let cachedProcessor: Promise<MarkdownRenderer> | null = null;

function getPreviewProcessor(): Promise<MarkdownRenderer> {
  if (!cachedProcessor) {
    cachedProcessor = createMarkdownProcessor({
      remarkPlugins: [remarkMath],
      rehypePlugins: [rehypeKatex, rehypePreviewSanitize],
      shikiConfig: {
        themes: {
          light: 'github-light',
          dark: 'github-dark',
        },
        wrap: false,
      },
    });
  }
  return cachedProcessor;
}

export async function renderPostPreview(
  body: string | undefined,
  options?: PreviewExtractOptions,
): Promise<RenderedPreview> {
  const { markdown, truncated } = extractPreviewMarkdown(body, options);
  if (!markdown) {
    return { html: '', truncated: false };
  }

  const processor = await getPreviewProcessor();
  const rendered = await processor.render(markdown);
  return {
    html: rendered.code,
    truncated,
  };
}
