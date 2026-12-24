import { normalizeHexoDate } from '../migrate-hexo/parser.ts';

export interface WxrPost {
  postId: string;
  postType: string;
  status: string;
  creator: string;
  title: string;
  wpSlug: string;
  postDate: string;
  /** ISO 8601 date string (+08:00) for Notion CustomTime, or null if absent. */
  customTime: string | null;
  rawHtml: string;
  rawTags: string[];
  rawCategories: string[];
  languages: string[];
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

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _m;
    })
    .replace(/&#(\d+);/g, (_m, dec: string) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : _m;
    })
    .replace(/&([a-zA-Z]+);/g, (full, name: string) => {
      const mapped = NAMED_ENTITIES[name.toLowerCase()];
      return mapped !== undefined ? mapped : full;
    });
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractXmlTag(block: string, tagName: string): string {
  const esc = escapeRegExp(tagName);
  const re = new RegExp(
    `<${esc}>(?:<!\\[CDATA\\[([\\s\\S]*?)\\]\\]>|([\\s\\S]*?))<\\/${esc}>`,
  );
  const match = block.match(re);
  if (!match) return '';
  return match[1] ?? match[2] ?? '';
}

function extractCategories(block: string): {
  tags: string[];
  categories: string[];
} {
  const tags: string[] = [];
  const categories: string[] = [];
  const re =
    /<category\s+domain="([^"]+)"[^>]*>(?:<!\[CDATA\[([\s\S]*?)\]\]>|([^<]*))<\/category>/g;
  for (const match of block.matchAll(re)) {
    const domain = match[1];
    const value = decodeHtmlEntities((match[2] ?? match[3] ?? '').trim());
    if (!value) continue;
    if (domain === 'post_tag') {
      tags.push(value);
    } else if (domain === 'category') {
      categories.push(value);
    }
  }
  return { tags, categories };
}

function mapLanguages(tags: string[], categories: string[]): string[] {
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

function safeDecodeURIComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Parse a WordPress WXR XML export and return all published `post` items.
 */
export function parseWxrXml(xml: string, options?: { author?: string }): WxrPost[] {
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const authorFilter = options?.author?.trim().toLowerCase();
  const posts: WxrPost[] = [];

  for (const item of items) {
    const postType = extractXmlTag(item, 'wp:post_type').trim();
    const status = extractXmlTag(item, 'wp:status').trim();
    if (postType !== 'post' || status !== 'publish') continue;

    const creator = extractXmlTag(item, 'dc:creator').trim();
    if (authorFilter && creator.toLowerCase() !== authorFilter) continue;

    const postId = extractXmlTag(item, 'wp:post_id').trim();
    const title = decodeHtmlEntities(extractXmlTag(item, 'title')).trim();
    const rawSlug = extractXmlTag(item, 'wp:post_name').trim();
    const wpSlug = safeDecodeURIComponent(rawSlug);
    const postDate = extractXmlTag(item, 'wp:post_date').trim();
    const customTime = normalizeHexoDate(postDate);
    const rawHtml = extractXmlTag(item, 'content:encoded');
    const { tags: rawTags, categories: rawCategories } = extractCategories(item);
    const languages = mapLanguages(rawTags, rawCategories);

    posts.push({
      postId,
      postType,
      status,
      creator,
      title: title || `wp-${postId}`,
      wpSlug,
      postDate,
      customTime,
      rawHtml,
      rawTags,
      rawCategories,
      languages,
    });
  }

  return posts;
}
