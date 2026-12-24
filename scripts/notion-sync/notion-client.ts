import type {
  ApiCounters,
  NotionPageMeta,
  PageMarkdownResult,
  SyncConfig,
  SyncLogger,
} from './types.ts';

export class NotionApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly body: unknown;

  constructor(message: string, status: number, code?: string, body?: unknown) {
    super(message);
    this.name = 'NotionApiError';
    this.status = status;
    this.code = code;
    this.body = body;
  }
}

export interface NotionClientOptions {
  token: string;
  config: SyncConfig;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  counters: ApiCounters;
  logger: SyncLogger;
  maxRetries?: number;
  maxRetryDelayMs?: number;
}

const DEFAULT_BASE_URL = 'https://api.notion.com';
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function sanitizeSlug(raw: string, fallbackPageId: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9\u4e00-\u9fa5-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');

  if (cleaned) return cleaned;
  return fallbackPageId.replaceAll('-', '').slice(0, 12).toLowerCase();
}

function readPlainTextArray(items: unknown): string {
  if (!Array.isArray(items)) return '';
  return items
    .map((item) => {
      if (item && typeof item === 'object' && 'plain_text' in item) {
        return String((item as { plain_text?: unknown }).plain_text ?? '');
      }
      return '';
    })
    .join('')
    .trim();
}

function readFileUrl(fileObj: unknown): string | undefined {
  if (!fileObj || typeof fileObj !== 'object') return undefined;
  const f = fileObj as Record<string, unknown>;
  if (f.type === 'external' && f.external && typeof f.external === 'object') {
    const url = (f.external as { url?: unknown }).url;
    return typeof url === 'string' && url ? url : undefined;
  }
  if (f.type === 'file' && f.file && typeof f.file === 'object') {
    const url = (f.file as { url?: unknown }).url;
    return typeof url === 'string' && url ? url : undefined;
  }
  return undefined;
}

function extractPageMeta(
  page: Record<string, unknown>,
  config: SyncConfig,
): NotionPageMeta {
  const props = (page.properties ?? {}) as Record<string, Record<string, unknown>>;
  const p = config.properties;
  const pageId = String(page.id ?? '');

  // Title fallback: look for configured name first, else any property with type === 'title'
  let titleProp = props[p.title];
  if (!titleProp) {
    titleProp = Object.values(props).find((val) => val?.type === 'title') ?? {};
  }
  const title = readPlainTextArray(titleProp?.title) || 'Untitled';

  const slugProp = props[p.slug];
  const rawSlug =
    slugProp?.type === 'rich_text'
      ? readPlainTextArray(slugProp.rich_text)
      : slugProp?.type === 'title'
        ? readPlainTextArray(slugProp.title)
        : '';
  const slug = sanitizeSlug(rawSlug, pageId);

  const statusProp = props[p.status];
  let status = '';
  if (statusProp?.type === 'status' && statusProp.status && typeof statusProp.status === 'object') {
    status = String((statusProp.status as { name?: unknown }).name ?? '');
  } else if (statusProp?.type === 'select' && statusProp.select && typeof statusProp.select === 'object') {
    status = String((statusProp.select as { name?: unknown }).name ?? '');
  }

  const lastEditedTime = String(page.last_edited_time ?? new Date().toISOString());
  const createdTime = String(page.created_time ?? lastEditedTime);

  const pubProp = props[p.publishedAt];
  let publishedAt = createdTime.slice(0, 10);
  if (pubProp?.type === 'created_time' && typeof pubProp.created_time === 'string' && pubProp.created_time) {
    publishedAt = pubProp.created_time;
  } else if (pubProp?.type === 'date' && pubProp.date && typeof pubProp.date === 'object') {
    const start = (pubProp.date as { start?: unknown }).start;
    if (typeof start === 'string' && start) {
      publishedAt = start;
    }
  }

  let updatedAt: string | undefined;
  if (p.lastEditedAt) {
    const editProp = props[p.lastEditedAt];
    if (editProp?.type === 'last_edited_time' && typeof editProp.last_edited_time === 'string' && editProp.last_edited_time) {
      updatedAt = editProp.last_edited_time;
    } else if (editProp?.type === 'date' && editProp.date && typeof editProp.date === 'object') {
      const start = (editProp.date as { start?: unknown }).start;
      if (typeof start === 'string' && start) {
        updatedAt = start;
      }
    }
  }

  // Optional CustomTime override: when non-null, overrides BOTH publishedAt and updatedAt
  // while keeping top-level page.last_edited_time untouched for incremental diffing.
  if (p.customTime) {
    const customProp = props[p.customTime];
    if (customProp?.type === 'date' && customProp.date && typeof customProp.date === 'object') {
      const start = (customProp.date as { start?: unknown }).start;
      if (typeof start === 'string' && start.trim()) {
        publishedAt = start.trim();
        updatedAt = start.trim();
      }
    }
  }

  const tagsProp = props[p.tags];
  const tags: string[] = [];
  if (tagsProp?.type === 'multi_select' && Array.isArray(tagsProp.multi_select)) {
    for (const item of tagsProp.multi_select) {
      if (item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string') {
        tags.push((item as { name: string }).name);
      }
    }
  } else if (tagsProp?.type === 'select' && tagsProp.select && typeof tagsProp.select === 'object') {
    const name = (tagsProp.select as { name?: unknown }).name;
    if (typeof name === 'string' && name) {
      tags.push(name);
    }
  }

  const languages: string[] = [];
  if (p.language) {
    const langProp = props[p.language];
    if (langProp?.type === 'multi_select' && Array.isArray(langProp.multi_select)) {
      for (const item of langProp.multi_select) {
        if (item && typeof item === 'object' && typeof (item as { name?: unknown }).name === 'string') {
          const name = (item as { name: string }).name.trim();
          if (name) languages.push(name);
        }
      }
    } else if (langProp?.type === 'select' && langProp.select && typeof langProp.select === 'object') {
      const name = (langProp.select as { name?: unknown }).name;
      if (typeof name === 'string' && name.trim()) languages.push(name.trim());
    } else if (langProp?.type === 'status' && langProp.status && typeof langProp.status === 'object') {
      const name = (langProp.status as { name?: unknown }).name;
      if (typeof name === 'string' && name.trim()) languages.push(name.trim());
    } else if (langProp?.type === 'rich_text') {
      const text = readPlainTextArray(langProp.rich_text);
      if (text) languages.push(text);
    }
  }

  const catProp = p.category ? props[p.category] : undefined;
  let category: string | undefined;
  if (catProp?.type === 'select' && catProp.select && typeof catProp.select === 'object') {
    const name = (catProp.select as { name?: unknown }).name;
    if (typeof name === 'string' && name) category = name;
  }

  const summaryProp = p.summary ? props[p.summary] : undefined;
  const rawSummary =
    summaryProp?.type === 'rich_text' ? readPlainTextArray(summaryProp.rich_text) : '';
  const summary = rawSummary || undefined;

  let coverUrl: string | undefined;
  const coverProp = p.cover ? props[p.cover] : undefined;
  if (coverProp?.type === 'files' && Array.isArray(coverProp.files) && coverProp.files.length > 0) {
    coverUrl = readFileUrl(coverProp.files[0]);
  }
  if (!coverUrl && page.cover) {
    coverUrl = readFileUrl(page.cover);
  }

  const inTrash = Boolean(page.in_trash || page.archived);

  return {
    pageId,
    title,
    slug,
    status,
    publishedAt,
    lastEditedTime,
    updatedAt: updatedAt ?? lastEditedTime,
    tags,
    languages,
    category,
    summary,
    coverUrl,
    inTrash,
  };
}

export class NotionRestClient {
  private readonly token: string;
  private readonly config: SyncConfig;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleepImpl: (ms: number) => Promise<void>;
  private readonly counters: ApiCounters;
  private readonly logger: SyncLogger;
  private readonly maxRetries: number;
  private readonly maxRetryDelayMs: number;
  private statusFilterKind: 'status' | 'select' = 'status';

  constructor(options: NotionClientOptions) {
    this.token = options.token;
    this.config = options.config;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleepImpl = options.sleepImpl ?? defaultSleep;
    this.counters = options.counters;
    this.logger = options.logger;
    this.maxRetries = options.maxRetries ?? 3;
    this.maxRetryDelayMs = options.maxRetryDelayMs ?? 60_000;
  }

  private async requestJson<T>(
    method: 'GET' | 'POST',
    endpointPath: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}${endpointPath}`;
    let attempt = 0;

    while (true) {
      const response = await this.fetchImpl(url, {
        method,
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Notion-Version': this.config.notionVersion,
          'Content-Type': 'application/json',
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      if (response.ok) {
        return (await response.json()) as T;
      }

      const text = await response.text();
      let parsedBody: unknown = text;
      let code: string | undefined;
      let message = `Notion API ${response.status} ${response.statusText}`;
      try {
        const json = JSON.parse(text) as { code?: unknown; message?: unknown };
        parsedBody = json;
        if (typeof json.code === 'string') code = json.code;
        if (typeof json.message === 'string') message = `${message}: ${json.message}`;
      } catch {
        // non-JSON body
      }

      if (RETRYABLE_STATUSES.has(response.status) && attempt < this.maxRetries) {
        attempt += 1;
        this.counters.retries += 1;

        const retryAfterHeader = response.headers.get('retry-after');
        let delayMs = Math.min(1000 * 2 ** (attempt - 1), this.maxRetryDelayMs);
        if (retryAfterHeader) {
          const seconds = Number(retryAfterHeader);
          if (!Number.isNaN(seconds) && seconds >= 0) {
            delayMs = Math.min(seconds * 1000, this.maxRetryDelayMs);
          }
        }
        this.logger.warn(
          `Notion API returned ${response.status}; retrying (${attempt}/${this.maxRetries}) in ${Math.round(delayMs)}ms...`,
        );
        await this.sleepImpl(delayMs);
        continue;
      }

      throw new NotionApiError(message, response.status, code, parsedBody);
    }
  }

  async resolveDataSourceId(databaseId: string): Promise<string> {
    this.counters.databaseResolves += 1;
    const data = await this.requestJson<{
      data_sources?: Array<{ id?: string; name?: string }>;
    }>('GET', `/v1/databases/${databaseId}`);

    const first = data.data_sources?.[0]?.id;
    if (!first) {
      throw new Error(
        `Database ${databaseId} did not return any data_sources. Ensure it is shared with your integration or set NOTION_DATA_SOURCE_ID directly.`,
      );
    }
    return first;
  }

  async queryPublishedPages(dataSourceId: string): Promise<NotionPageMeta[]> {
    const p = this.config.properties;
    const filterProps = [
      ...new Set(
        [
          p.title,
          p.slug,
          p.status,
          p.publishedAt,
          p.lastEditedAt,
          p.customTime,
          p.tags,
          p.language,
          p.category,
          p.summary,
          p.cover,
        ].filter((name): name is string => typeof name === 'string' && name.trim().length > 0),
      ),
    ];
    const qs = filterProps
      .map((name) => `filter_properties=${encodeURIComponent(name)}`)
      .join('&');

    const results: NotionPageMeta[] = [];
    let cursor: string | undefined;

    while (true) {
      const payload: Record<string, unknown> = {
        page_size: 100,
        filter: {
          property: p.status,
          [this.statusFilterKind]: { equals: this.config.publishedStatus },
        },
        ...(cursor ? { start_cursor: cursor } : {}),
      };

      let pageResponse: {
        results?: Array<Record<string, unknown>>;
        has_more?: boolean;
        next_cursor?: string | null;
      };

      try {
        this.counters.metadataQueries += 1;
        pageResponse = await this.requestJson(
          'POST',
          `/v1/data_sources/${dataSourceId}/query?${qs}`,
          payload,
        );
      } catch (error) {
        // Fallback once if user configured Status column as Select instead of Status type.
        if (
          error instanceof NotionApiError &&
          error.status === 400 &&
          this.statusFilterKind === 'status' &&
          error.message.toLowerCase().includes('select')
        ) {
          this.logger.info(
            `Property "${p.status}" appears to be a Select column; retrying query with select filter.`,
          );
          this.statusFilterKind = 'select';
          payload.filter = {
            property: p.status,
            select: { equals: this.config.publishedStatus },
          };
          this.counters.metadataQueries += 1;
          pageResponse = await this.requestJson(
            'POST',
            `/v1/data_sources/${dataSourceId}/query?${qs}`,
            payload,
          );
        } else {
          throw error;
        }
      }

      for (const rawPage of pageResponse.results ?? []) {
        const meta = extractPageMeta(rawPage, this.config);
        if (!meta.inTrash) {
          results.push(meta);
        }
      }

      if (pageResponse.has_more && pageResponse.next_cursor) {
        cursor = pageResponse.next_cursor;
      } else {
        break;
      }
    }

    return results;
  }

  async retrieveSinglePage(pageId: string): Promise<NotionPageMeta> {
    this.counters.pageRetrieves += 1;
    const rawPage = await this.requestJson<Record<string, unknown>>(
      'GET',
      `/v1/pages/${pageId}`,
    );
    return extractPageMeta(rawPage, this.config);
  }

  async fetchPageMarkdown(
    pageId: string,
    depth = 0,
    extraBudget = { remaining: 10 },
  ): Promise<PageMarkdownResult> {
    this.counters.markdownFetches += 1;
    const res = await this.requestJson<{
      markdown?: string;
      truncated?: boolean;
      unknown_block_ids?: string[];
    }>('GET', `/v1/pages/${pageId}/markdown?markdown_version=v2`);

    let markdown = res.markdown ?? '';
    const unknownBlockIds = Array.isArray(res.unknown_block_ids)
      ? res.unknown_block_ids
      : [];

    if (res.truncated && unknownBlockIds.length > 0 && depth < 2 && extraBudget.remaining > 0) {
      for (const blockId of unknownBlockIds) {
        if (extraBudget.remaining <= 0) break;
        extraBudget.remaining -= 1;
        try {
          const subtree = await this.fetchPageMarkdown(blockId, depth + 1, extraBudget);
          if (subtree.markdown.trim()) {
            const unknownTagPattern = new RegExp(
              `<unknown[^>]*${blockId}[^>]*\\/>`,
              'i',
            );
            if (unknownTagPattern.test(markdown)) {
              markdown = markdown.replace(unknownTagPattern, subtree.markdown);
            } else {
              markdown = `${markdown}\n\n${subtree.markdown}`;
            }
          }
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          this.logger.warn(
            `Could not expand unknown block ${blockId} on page ${pageId}: ${detail}`,
          );
        }
      }
    }

    return {
      markdown,
      truncated: Boolean(res.truncated),
      unknownBlockIds,
    };
  }
}
