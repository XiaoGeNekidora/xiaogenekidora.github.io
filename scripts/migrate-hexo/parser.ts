import path from 'node:path';
import { sanitizeSlug } from '../notion-sync/notion-client.ts';

export interface ParsedHexoPost {
  filePath: string;
  sourceKind: 'post' | 'draft';
  slug: string;
  title: string;
  /** ISO 8601 date string for Notion CustomTime, or null if absent. */
  customTime: string | null;
  /** Mapped Notion Language multi-select values (`中文` / `English` / `日本語`). */
  languages: string[];
  /** Original raw Hexo tags/categories kept only for dry-run reporting. */
  rawTags: string[];
  rawCategories: string[];
  /** Preprocessed Notion-flavored Markdown v2 body. */
  markdown: string;
  /** Unique external HTTP(S) image URLs found in the markdown body. */
  imageUrls: string[];
}

const LANGUAGE_MAP: Record<string, string> = {
  chinese: '中文',
  zh: '中文',
  'zh-cn': '中文',
  'zh-hans': '中文',
  'zh-tw': '中文',
  中文: '中文',
  english: 'English',
  en: 'English',
  'en-us': 'English',
  japanese: '日本語',
  ja: '日本語',
  jp: '日本語',
  日本語: '日本語',
};

function pad2(n: string | number): string {
  return String(n).padStart(2, '0');
}

/**
 * Normalize Hexo frontmatter dates like `2024-3-21 20:17:00` into strict
 * ISO 8601 (`2024-03-21T20:17:00+08:00`) accepted by Notion Date properties.
 */
export function normalizeHexoDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/^['"]|['"]$/g, '');
  if (!trimmed) return null;

  // Already ISO-8601 with timezone
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed)) {
    return trimmed;
  }

  const m = trimmed.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?$/,
  );
  if (!m) return null;

  const [, year, month, day, hour, minute, second] = m;
  const datePart = `${year}-${pad2(month)}-${pad2(day)}`;
  if (!hour || !minute) {
    return datePart;
  }
  return `${datePart}T${pad2(hour)}:${pad2(minute)}:${pad2(second ?? '00')}+08:00`;
}

function unquoteYaml(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return trimmed;
}

function parseInlineArray(value: string): string[] {
  const inner = value.trim().slice(1, -1).trim();
  if (!inner) return [];
  return inner
    .split(',')
    .map((part) => unquoteYaml(part))
    .filter(Boolean);
}

interface HexoFrontmatter {
  title?: string;
  date?: string;
  tags: string[];
  categories: string[];
  bodyStartIndex: number;
}

function parseFrontmatter(content: string): HexoFrontmatter {
  const match = content.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) {
    return { tags: [], categories: [], bodyStartIndex: 0 };
  }

  const fmText = match[1];
  const result: HexoFrontmatter = {
    tags: [],
    categories: [],
    bodyStartIndex: match[0].length,
  };

  let currentList: 'tags' | 'categories' | null = null;
  for (const rawLine of fmText.split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (/^-\s+/.test(trimmed) && currentList) {
      const val = unquoteYaml(trimmed.replace(/^-\s+/, ''));
      if (val) result[currentList].push(val);
      continue;
    }

    const kv = rawLine.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!kv) {
      currentList = null;
      continue;
    }

    const key = kv[1].toLowerCase();
    const rawVal = kv[2].trim();
    currentList = null;

    if (key === 'title') {
      result.title = unquoteYaml(rawVal);
    } else if (key === 'date') {
      result.date = unquoteYaml(rawVal);
    } else if (key === 'tags' || key === 'tag') {
      if (!rawVal) {
        currentList = 'tags';
      } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
        result.tags.push(...parseInlineArray(rawVal));
      } else {
        result.tags.push(unquoteYaml(rawVal));
      }
    } else if (key === 'categories' || key === 'category') {
      if (!rawVal) {
        currentList = 'categories';
      } else if (rawVal.startsWith('[') && rawVal.endsWith(']')) {
        result.categories.push(...parseInlineArray(rawVal));
      } else {
        result.categories.push(unquoteYaml(rawVal));
      }
    }
  }

  return result;
}

function extractLanguages(tags: string[], categories: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const candidate of [...tags, ...categories]) {
    const mapped = LANGUAGE_MAP[candidate.trim().toLowerCase()];
    if (mapped && !seen.has(mapped)) {
      seen.add(mapped);
      out.push(mapped);
    }
  }
  return out;
}

function parseHtmlAttr(attrStr: string, name: string): string {
  const re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
  const m = attrStr.match(re);
  return (m?.[1] ?? m?.[2] ?? '').trim();
}

export function preprocessHexoMarkdown(rawBody: string): {
  markdown: string;
  imageUrls: string[];
} {
  const normalized = rawBody.replace(/\r\n/g, '\n');
  const imageUrls = new Set<string>();

  // Split around fenced code blocks so code samples stay untouched.
  const segments = normalized.split(/(```[\s\S]*?```)/g);
  for (let i = 0; i < segments.length; i += 2) {
    let seg = segments[i];

    // 1. Strip <!-- more --> comments
    seg = seg.replace(/^[ \t]*<!--\s*more\s*-->[ \t]*$/gim, '');

    // 2. Convert Hexo {% mathjax %}...{% endmathjax %}
    seg = seg.replace(
      /\{%\s*mathjax\s*%\}([\s\S]*?)\{%\s*endmathjax\s*%\}/gi,
      (_full, expr: string, offset: number, whole: string) => {
        const trimmed = expr.trim();
        const lineStart = whole.lastIndexOf('\n', offset - 1) + 1;
        const lineEndIdx = whole.indexOf('\n', offset + _full.length);
        const lineEnd = lineEndIdx === -1 ? whole.length : lineEndIdx;
        const before = whole.slice(lineStart, offset).trim();
        const after = whole.slice(offset + _full.length, lineEnd).trim();
        const isStandalone = trimmed.includes('\n') || (!before && !after);
        if (isStandalone) {
          return `\n\n$$\n${trimmed}\n$$\n\n`;
        }
        return `$${trimmed}$`;
      },
    );

    // 3. Unwrap linked images: [![alt](imgUrl)](linkUrl) -> standalone block image
    seg = seg.replace(
      /\[!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\]\([^)]+\)/g,
      (_full, alt: string, imgUrl: string) => {
        const cleanUrl = imgUrl.replaceAll('&#37;', '%').trim();
        if (/^https?:\/\//i.test(cleanUrl)) imageUrls.add(cleanUrl);
        return `\n\n![${alt.trim()}](${cleanUrl})\n\n`;
      },
    );

    // 4. Convert standalone raw HTML <img ...> tags to standalone Markdown images
    seg = seg.replace(/<img\b([^>]*)>/gi, (full, rawAttrs: string) => {
      const src = parseHtmlAttr(rawAttrs, 'src').replaceAll('&#37;', '%').trim();
      if (!/^https?:\/\//i.test(src)) return full;
      const alt = parseHtmlAttr(rawAttrs, 'alt');
      imageUrls.add(src);
      return `\n\n![${alt}](${src})\n\n`;
    });

    // 5. Decode &#37; in Markdown links and ensure all Markdown images occupy their own block
    seg = seg.replace(
      /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
      (_full, alt: string, imgUrl: string) => {
        const cleanUrl = imgUrl.replaceAll('&#37;', '%').trim();
        if (/^https?:\/\//i.test(cleanUrl)) imageUrls.add(cleanUrl);
        return `\n\n![${alt.trim()}](${cleanUrl})\n\n`;
      },
    );

    seg = seg.replace(
      /(?<!\!)\[([^\]]+)\]\(([^)]+)\)/g,
      (_full, text: string, url: string) => {
        const cleanUrl = url.replaceAll('&#37;', '%').trim();
        return `[${text}](${cleanUrl})`;
      },
    );

    // 6. Collapse excessive blank lines
    seg = seg.replace(/\n{3,}/g, '\n\n');
    segments[i] = seg;
  }

  return {
    markdown: segments.join('').trim(),
    imageUrls: [...imageUrls],
  };
}

export function parseHexoPost(
  filePath: string,
  rawContent: string,
  sourceKind: 'post' | 'draft',
): ParsedHexoPost {
  const normalized = rawContent.replace(/\r\n/g, '\n');
  const fm = parseFrontmatter(normalized);
  const baseName = path.basename(filePath, '.md');
  const slug = sanitizeSlug(baseName, baseName);
  const title = fm.title?.trim() || baseName;
  const customTime = normalizeHexoDate(fm.date);
  const languages = extractLanguages(fm.tags, fm.categories);
  const rawBody = normalized.slice(fm.bodyStartIndex);
  const { markdown, imageUrls } = preprocessHexoMarkdown(rawBody);

  return {
    filePath,
    sourceKind,
    slug,
    title,
    customTime,
    languages,
    rawTags: fm.tags,
    rawCategories: fm.categories,
    markdown,
    imageUrls,
  };
}
