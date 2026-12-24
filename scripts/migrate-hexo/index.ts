import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { MANIFEST_FILENAME, loadManifest } from '../notion-sync/diff.ts';
import { loadSyncConfig } from '../notion-sync/index.ts';
import type { SyncConfig } from '../notion-sync/types.ts';
import { parseHexoPost, type ParsedHexoPost } from './parser.ts';
import { RateLimiter } from './rate-limiter.ts';
import { uploadExternalImageToNotion } from './uploader.ts';

export interface MigrateOptions {
  rootDir: string;
  sourceDir: string;
  dryRun: boolean;
  offline: boolean;
  limit?: number;
  file?: string;
  uploadImages: boolean;
  requestsPerSecond: number;
  notionToken?: string;
  dataSourceId?: string;
  databaseId?: string;
  apiBaseUrl?: string;
  config?: SyncConfig;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  nowImpl?: () => number;
  logger?: {
    info: (msg: string) => void;
    warn: (msg: string) => void;
    error: (msg: string) => void;
  };
}

export interface MigrateReport {
  totalParsed: number;
  skippedExisting: number;
  created: string[];
  failed: Array<{ slug: string; error: string }>;
  imagesUploaded: number;
  imagesDeadFallback: Array<{ slug: string; url: string; reason: string }>;
  totalNotionRequests: number;
}

export interface DataSourceSchemaInfo {
  titlePropName: string;
  statusPropType: 'status' | 'select';
  languagePropType: 'multi_select' | 'select' | 'rich_text' | null;
  hasSlug: boolean;
  hasCustomTime: boolean;
}

const DEFAULT_API_BASE = 'https://api.notion.com';
const RETRYABLE_STATUSES = new Set([409, 429, 500, 502, 503, 504]);

const defaultLogger = {
  info: (msg: string) => console.log(`[migrate-hexo] ${msg}`),
  warn: (msg: string) => console.warn(`[migrate-hexo] WARN: ${msg}`),
  error: (msg: string) => console.error(`[migrate-hexo] ERROR: ${msg}`),
};

export async function loadDotEnv(rootDir: string): Promise<void> {
  const envPath = path.join(rootDir, '.env');
  let raw: string;
  try {
    raw = await fs.readFile(envPath, 'utf8');
  } catch {
    return;
  }
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let value = trimmed.slice(eqIdx + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export class NotionHttpError extends Error {
  readonly status: number;
  readonly body: string;

  constructor(status: number, statusText: string, body: string) {
    super(`Notion API ${status} ${statusText}: ${body.slice(0, 300)}`);
    this.name = 'NotionHttpError';
    this.status = status;
    this.body = body;
  }
}

export async function notionRequestJson<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: string,
  token: string,
  notionVersion: string,
  rateLimiter: RateLimiter,
  fetchImpl: typeof fetch,
  sleepImpl: (ms: number) => Promise<void>,
  body?: unknown,
  maxRetries = 3,
): Promise<T> {
  let attempt = 0;
  while (true) {
    await rateLimiter.wait();
    const res = await fetchImpl(url, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        'Notion-Version': notionVersion,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });

    if (res.ok) {
      return (await res.json()) as T;
    }

    const text = await res.text();
    if (RETRYABLE_STATUSES.has(res.status) && attempt < maxRetries) {
      attempt += 1;
      const retryAfter = res.headers.get('retry-after');
      let delayMs = 1000 * 2 ** (attempt - 1);
      if (retryAfter) {
        const secs = Number(retryAfter);
        if (!Number.isNaN(secs) && secs >= 0) {
          delayMs = Math.min(secs * 1000, 60_000);
        }
      }
      await sleepImpl(delayMs);
      continue;
    }

    throw new NotionHttpError(res.status, res.statusText, text);
  }
}

export interface PendingImageAttachment {
  marker: string;
  fileUploadId: string;
  caption: string;
}

function buildCaptionRichText(caption: string) {
  const trimmed = caption.trim();
  if (!trimmed) return [];
  return [{ type: 'text', text: { content: trimmed.slice(0, 2000) } }];
}

export async function attachImageToBlock(params: {
  blockId: string;
  parentBlockId: string;
  fileUploadId: string;
  caption: string;
  apiBase: string;
  token: string;
  notionVersion: string;
  rateLimiter: RateLimiter;
  fetchImpl: typeof fetch;
  sleepImpl: (ms: number) => Promise<void>;
}): Promise<'replaced'> {
  const imagePayload = {
    type: 'file_upload',
    file_upload: { id: params.fileUploadId },
    caption: buildCaptionRichText(params.caption),
  };

  // Directly insert the file_upload image block after the marker block and delete the marker.
  // (Live testing confirmed PATCH /v1/blocks/{id} rejects replacing external -> file_upload with 400.)
  await notionRequestJson(
    'PATCH',
    `${params.apiBase}/v1/blocks/${params.parentBlockId}/children`,
    params.token,
    params.notionVersion,
    params.rateLimiter,
    params.fetchImpl,
    params.sleepImpl,
    {
      children: [
        {
          object: 'block',
          type: 'image',
          image: imagePayload,
        },
      ],
      position: {
        type: 'after_block',
        after_block: { id: params.blockId },
      },
    },
  );
  await notionRequestJson(
    'DELETE',
    `${params.apiBase}/v1/blocks/${params.blockId}`,
    params.token,
    params.notionVersion,
    params.rateLimiter,
    params.fetchImpl,
    params.sleepImpl,
  );
  return 'replaced';
}

interface NotionBlockListResponse {
  results?: Array<{
    id?: string;
    type?: string;
    has_children?: boolean;
    paragraph?: {
      rich_text?: Array<{ plain_text?: string }>;
    };
    image?: {
      caption?: Array<{ plain_text?: string }>;
    };
  }>;
  has_more?: boolean;
  next_cursor?: string | null;
}

export async function bindPendingImagesOnPage(params: {
  pageId: string;
  pending: Map<string, PendingImageAttachment>;
  apiBase: string;
  token: string;
  notionVersion: string;
  rateLimiter: RateLimiter;
  fetchImpl: typeof fetch;
  sleepImpl: (ms: number) => Promise<void>;
  logger: NonNullable<MigrateOptions['logger']>;
  logPrefix: string;
  slug: string;
}): Promise<{ bound: number; failed: Array<{ marker: string; error: string }> }> {
  let bound = 0;
  const failed: Array<{ marker: string; error: string }> = [];

  async function walk(parentId: string, depth: number): Promise<void> {
    if (params.pending.size === 0 || depth > 5) return;
    let cursor: string | undefined;

    while (params.pending.size > 0) {
      const qs = cursor
        ? `page_size=100&start_cursor=${encodeURIComponent(cursor)}`
        : 'page_size=100';
      const res = await notionRequestJson<NotionBlockListResponse>(
        'GET',
        `${params.apiBase}/v1/blocks/${parentId}/children?${qs}`,
        params.token,
        params.notionVersion,
        params.rateLimiter,
        params.fetchImpl,
        params.sleepImpl,
      );

      for (const block of res.results ?? []) {
        if (params.pending.size === 0) return;
        const blockId = block.id;
        if (!blockId) continue;

        let candidateKey = '';
        if (block.type === 'paragraph') {
          candidateKey = (block.paragraph?.rich_text ?? [])
            .map((c) => c.plain_text ?? '')
            .join('')
            .trim();
        } else if (block.type === 'image') {
          candidateKey = (block.image?.caption ?? [])
            .map((c) => c.plain_text ?? '')
            .join('')
            .trim();
        }

        if (candidateKey) {
          const attachment = params.pending.get(candidateKey);
          if (attachment) {
            params.pending.delete(candidateKey);
            try {
              await attachImageToBlock({
                blockId,
                parentBlockId: parentId,
                fileUploadId: attachment.fileUploadId,
                caption: attachment.caption,
                apiBase: params.apiBase,
                token: params.token,
                notionVersion: params.notionVersion,
                rateLimiter: params.rateLimiter,
                fetchImpl: params.fetchImpl,
                sleepImpl: params.sleepImpl,
              });
              bound += 1;
            } catch (error) {
              const msg = error instanceof Error ? error.message : String(error);
              failed.push({ marker: attachment.marker, error: msg });
              const hint =
                error instanceof NotionHttpError && error.status === 403
                  ? ' (Ensure "Update content" capability is enabled on your Notion Integration!)'
                  : '';
              params.logger.warn(
                `${params.logPrefix} ${params.slug}: failed to attach image ${attachment.marker}: ${msg}${hint}`,
              );
            }
            continue;
          }
        }

        if (block.has_children && params.pending.size > 0) {
          await walk(blockId, depth + 1);
        }
      }

      if (res.has_more && res.next_cursor) {
        cursor = res.next_cursor;
      } else {
        break;
      }
    }
  }

  await walk(params.pageId, 0);

  for (const unmatched of params.pending.values()) {
    failed.push({ marker: unmatched.marker, error: 'placeholder image block not found on page' });
    params.logger.warn(
      `${params.logPrefix} ${params.slug}: placeholder ${unmatched.marker} was not found on created page ${params.pageId}`,
    );
  }

  return { bound, failed };
}

export function inspectSchema(
  properties: Record<string, { type?: string }>,
  config: SyncConfig,
): DataSourceSchemaInfo {
  const p = config.properties;

  let titlePropName = '';
  for (const [name, prop] of Object.entries(properties)) {
    if (prop?.type === 'title') {
      titlePropName = name;
      break;
    }
  }
  if (!titlePropName) {
    throw new Error('Could not find a title property in Notion data source schema.');
  }

  const statusType = properties[p.status]?.type;
  if (statusType !== 'status' && statusType !== 'select') {
    throw new Error(
      `Property "${p.status}" must be status or select in Notion (found: ${statusType ?? 'missing'}).`,
    );
  }

  let languagePropType: DataSourceSchemaInfo['languagePropType'] = null;
  if (p.language) {
    const lt = properties[p.language]?.type;
    if (lt === 'multi_select' || lt === 'select' || lt === 'rich_text') {
      languagePropType = lt;
    }
  }

  return {
    titlePropName,
    statusPropType: statusType,
    languagePropType,
    hasSlug: Boolean(properties[p.slug]),
    hasCustomTime: Boolean(p.customTime && properties[p.customTime]),
  };
}

async function scanHexoPosts(sourceDir: string): Promise<ParsedHexoPost[]> {
  const results: ParsedHexoPost[] = [];
  const subdirs: Array<{ name: string; kind: 'post' | 'draft' }> = [
    { name: '_posts', kind: 'post' },
    { name: '_drafts', kind: 'draft' },
  ];

  for (const { name, kind } of subdirs) {
    const dir = path.join(sourceDir, name);
    let entries: string[];
    try {
      entries = await fs.readdir(dir);
    } catch {
      continue;
    }
    for (const entry of entries.sort()) {
      if (!entry.endsWith('.md')) continue;
      const fullPath = path.join(dir, entry);
      const stat = await fs.stat(fullPath);
      if (!stat.isFile()) continue;
      const raw = await fs.readFile(fullPath, 'utf8');
      results.push(parseHexoPost(fullPath, raw, kind));
    }
  }

  return results;
}

export async function prepareMarkdownWithUploads(params: {
  markdown: string;
  uploadImages: boolean;
  rateLimiter: RateLimiter;
  notionToken: string;
  notionVersion: string;
  apiBase: string;
  fetchImpl: typeof fetch;
  sleepImpl: (ms: number) => Promise<void>;
  logger: NonNullable<MigrateOptions['logger']>;
  logPrefix: string;
  slug: string;
  report: MigrateReport;
  urlFallbacks?: (url: string) => string[];
}): Promise<{
  markdown: string;
  pending: Map<string, PendingImageAttachment>;
  totalImages: number;
}> {
  const pending = new Map<string, PendingImageAttachment>();
  if (!params.uploadImages) {
    return { markdown: params.markdown, pending, totalImages: 0 };
  }

  let totalImages = 0;
  let counter = 0;
  const segments = params.markdown.split(/(```[\s\S]*?```)/g);

  for (let i = 0; i < segments.length; i += 2) {
    const imgRe = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)/g;
    const matches = [...segments[i].matchAll(imgRe)];
    if (matches.length === 0) continue;

    let out = '';
    let lastEnd = 0;

    for (const match of matches) {
      const start = match.index ?? 0;
      const full = match[0];
      const alt = match[1] ?? '';
      const imgUrl = match[2];
      totalImages += 1;

      out += segments[i].slice(lastEnd, start);
      lastEnd = start + full.length;

      let uploadRes = await uploadExternalImageToNotion({
        url: imgUrl,
        rateLimiter: params.rateLimiter,
        notionToken: params.notionToken,
        notionVersion: params.notionVersion,
        apiBaseUrl: params.apiBase,
        fetchImpl: params.fetchImpl,
        sleepImpl: params.sleepImpl,
      });

      if (!uploadRes.ok && params.urlFallbacks) {
        const candidates = params.urlFallbacks(imgUrl);
        for (const fallbackUrl of candidates) {
          const retryRes = await uploadExternalImageToNotion({
            url: fallbackUrl,
            rateLimiter: params.rateLimiter,
            notionToken: params.notionToken,
            notionVersion: params.notionVersion,
            apiBaseUrl: params.apiBase,
            fetchImpl: params.fetchImpl,
            sleepImpl: params.sleepImpl,
          });
          if (retryRes.ok) {
            params.logger.info(
              `${params.logPrefix} ${params.slug}: image recovered via fallback URL ${fallbackUrl}`,
            );
            uploadRes = retryRes;
            break;
          }
        }
      }

      if (uploadRes.ok) {
        // Pure alphanumeric marker has zero Markdown formatting syntax so Notion keeps it verbatim.
        const marker = `NOTIONIMGSLOT${counter}END`;
        counter += 1;
        pending.set(marker, {
          marker,
          fileUploadId: uploadRes.fileUploadId,
          caption: alt.trim(),
        });
        out += `\n\n${marker}\n\n`;
      } else {
        params.logger.warn(
          `${params.logPrefix} ${params.slug}: image fallback to external URL (${uploadRes.reason}): ${imgUrl}`,
        );
        params.report.imagesDeadFallback.push({
          slug: params.slug,
          url: imgUrl,
          reason: uploadRes.reason,
        });
        out += `\n\n${full}\n\n`;
      }
    }

    out += segments[i].slice(lastEnd);
    segments[i] = out;
  }

  return {
    markdown: segments.join(''),
    pending,
    totalImages,
  };
}

export function buildNotionProperties(
  post: Pick<ParsedHexoPost, 'title' | 'slug' | 'customTime' | 'languages'>,
  schema: DataSourceSchemaInfo,
  config: SyncConfig,
): Record<string, unknown> {
  const p = config.properties;
  const props: Record<string, unknown> = {
    [schema.titlePropName]: {
      title: [{ type: 'text', text: { content: post.title.slice(0, 2000) } }],
    },
    [p.status]: {
      [schema.statusPropType]: { name: 'Draft' },
    },
  };

  if (schema.hasSlug) {
    props[p.slug] = {
      rich_text: [{ type: 'text', text: { content: post.slug } }],
    };
  }

  if (p.language && schema.languagePropType && post.languages.length > 0) {
    if (schema.languagePropType === 'multi_select') {
      props[p.language] = {
        multi_select: post.languages.map((name) => ({ name })),
      };
    } else if (schema.languagePropType === 'select') {
      props[p.language] = { select: { name: post.languages[0] } };
    } else {
      props[p.language] = {
        rich_text: [{ type: 'text', text: { content: post.languages.join(', ') } }],
      };
    }
  }

  if (p.customTime && schema.hasCustomTime && post.customTime) {
    props[p.customTime] = {
      date: { start: post.customTime },
    };
  }

  // Intentionally omit `Tag` so user can re-curate tags manually in Notion.
  return props;
}

export async function runMigration(options: MigrateOptions): Promise<MigrateReport> {
  const logger = options.logger ?? defaultLogger;
  const config = options.config ?? (await loadSyncConfig(options.rootDir));
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl =
    options.sleepImpl ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const apiBase = (options.apiBaseUrl ?? DEFAULT_API_BASE).replace(/\/+$/, '');
  const rateLimiter = new RateLimiter({
    requestsPerSecond: options.requestsPerSecond,
    nowImpl: options.nowImpl,
    sleepImpl,
  });

  const allPosts = await scanHexoPosts(options.sourceDir);
  let candidates = allPosts;

  if (options.file) {
    const target = options.file.replace(/\.md$/, '').toLowerCase();
    candidates = allPosts.filter(
      (post) =>
        post.slug === target ||
        path.basename(post.filePath, '.md').toLowerCase() === target,
    );
    if (candidates.length === 0) {
      throw new Error(`No post matched --file="${options.file}" in ${options.sourceDir}`);
    }
  }

  const report: MigrateReport = {
    totalParsed: allPosts.length,
    skippedExisting: 0,
    created: [],
    failed: [],
    imagesUploaded: 0,
    imagesDeadFallback: [],
    totalNotionRequests: 0,
  };

  if (options.offline) {
    const totalImages = candidates.reduce((acc, p) => acc + p.imageUrls.length, 0);
    const missingDates = candidates.filter((p) => !p.customTime).length;
    const withLangs = candidates.filter((p) => p.languages.length > 0).length;
    const langCounts = new Map<string, number>();
    for (const p of candidates) {
      for (const l of p.languages) langCounts.set(l, (langCounts.get(l) ?? 0) + 1);
    }
    const maxMdLen = Math.max(0, ...candidates.map((p) => p.markdown.length));
    logger.info(
      `[OFFLINE DRY-RUN] Parsed ${candidates.length} post(s) from ${options.sourceDir}`,
    );
    logger.info(
      `  With language: ${withLangs}/${candidates.length} (${[...langCounts.entries()].map(([k, v]) => `${k}=${v}`).join(', ')})`,
    );
    logger.info(
      `  Missing date (CustomTime=null): ${missingDates}, Total unique external image refs: ${totalImages}, Max markdown length: ${maxMdLen} chars`,
    );
    const previewList = candidates.slice(0, options.limit ?? 5);
    for (const post of previewList) {
      logger.info(
        `  - [${post.sourceKind}] ${post.slug} | "${post.title}" | CustomTime=${post.customTime ?? 'null'} | Langs=[${post.languages.join(', ')}] | imgs=${post.imageUrls.length}`,
      );
    }
    return report;
  }

  const token = options.notionToken ?? process.env.NOTION_TOKEN;
  if (!token) {
    throw new Error('Missing NOTION_TOKEN. Set it in .env or environment.');
  }

  const manifest = await loadManifest(path.join(options.rootDir, MANIFEST_FILENAME));
  let dataSourceId =
    options.dataSourceId ??
    process.env.NOTION_DATA_SOURCE_ID ??
    manifest.dataSourceId;

  if (!dataSourceId) {
    const dbId = options.databaseId ?? process.env.NOTION_DATABASE_ID;
    if (!dbId) {
      throw new Error('Missing NOTION_DATA_SOURCE_ID or NOTION_DATABASE_ID.');
    }
    const dbInfo = await notionRequestJson<{ data_sources?: Array<{ id?: string }> }>(
      'GET',
      `${apiBase}/v1/databases/${dbId}`,
      token,
      config.notionVersion,
      rateLimiter,
      fetchImpl,
      sleepImpl,
    );
    dataSourceId = dbInfo.data_sources?.[0]?.id;
    if (!dataSourceId) {
      throw new Error(`Database ${dbId} returned no data_sources.`);
    }
  }

  // 1. Inspect data source schema
  const dsInfo = await notionRequestJson<{
    properties?: Record<string, { type?: string }>;
  }>(
    'GET',
    `${apiBase}/v1/data_sources/${dataSourceId}`,
    token,
    config.notionVersion,
    rateLimiter,
    fetchImpl,
    sleepImpl,
  );
  const schema = inspectSchema(dsInfo.properties ?? {}, config);
  logger.info(
    `Schema OK: title="${schema.titlePropName}", status=${schema.statusPropType}, language=${schema.languagePropType ?? 'none'}, slug=${schema.hasSlug}, customTime=${schema.hasCustomTime}`,
  );
  if (!schema.hasCustomTime && config.properties.customTime) {
    logger.warn(
      `Property "${config.properties.customTime}" not found in Notion; CustomTime will be omitted.`,
    );
  }

  // 2. Query all existing slugs for idempotent deduplication
  const existingSlugs = new Set<string>();
  if (schema.hasSlug) {
    let cursor: string | undefined;
    const slugProp = config.properties.slug;
    while (true) {
      const qUrl = `${apiBase}/v1/data_sources/${dataSourceId}/query?filter_properties=${encodeURIComponent(slugProp)}`;
      const qRes = await notionRequestJson<{
        results?: Array<{
          in_trash?: boolean;
          properties?: Record<string, { type?: string; rich_text?: Array<{ plain_text?: string }> }>;
        }>;
        has_more?: boolean;
        next_cursor?: string | null;
      }>(
        'POST',
        qUrl,
        token,
        config.notionVersion,
        rateLimiter,
        fetchImpl,
        sleepImpl,
        { page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) },
      );

      for (const page of qRes.results ?? []) {
        if (page.in_trash) continue;
        const prop = page.properties?.[slugProp];
        const slugText = (prop?.rich_text ?? [])
          .map((t) => t.plain_text ?? '')
          .join('')
          .trim()
          .toLowerCase();
        if (slugText) existingSlugs.add(slugText);
      }

      if (qRes.has_more && qRes.next_cursor) {
        cursor = qRes.next_cursor;
      } else {
        break;
      }
    }
    logger.info(`Found ${existingSlugs.size} existing slug(s) in Notion (will skip duplicates).`);
  }

  const queue: ParsedHexoPost[] = [];
  for (const post of candidates) {
    if (existingSlugs.has(post.slug.toLowerCase())) {
      report.skippedExisting += 1;
      continue;
    }
    queue.push(post);
  }

  const selected =
    typeof options.limit === 'number' ? queue.slice(0, options.limit) : queue;

  logger.info(
    `Plan: ${selected.length} to create as Draft, ${report.skippedExisting} already in Notion (${options.dryRun ? 'DRY-RUN' : 'LIVE'}, rate<=${options.requestsPerSecond} req/s, uploadImages=${options.uploadImages}).`,
  );

  for (let i = 0; i < selected.length; i += 1) {
    const post = selected[i];
    const tagPrefix = `[${i + 1}/${selected.length}]`;

    if (options.dryRun) {
      logger.info(
        `${tagPrefix} [DRY-RUN] Would create Draft "${post.slug}" | CustomTime=${post.customTime ?? 'null'} | Langs=[${post.languages.join(', ')}] | imgs=${post.imageUrls.length}`,
      );
      continue;
    }

    try {
      const prepared = await prepareMarkdownWithUploads({
        markdown: post.markdown,
        uploadImages: options.uploadImages,
        rateLimiter,
        notionToken: token,
        notionVersion: config.notionVersion,
        apiBase,
        fetchImpl,
        sleepImpl,
        logger,
        logPrefix: tagPrefix,
        slug: post.slug,
        report,
      });

      const properties = buildNotionProperties(post, schema, config);
      const createdPage = await notionRequestJson<{ id?: string }>(
        'POST',
        `${apiBase}/v1/pages`,
        token,
        config.notionVersion,
        rateLimiter,
        fetchImpl,
        sleepImpl,
        {
          parent: { data_source_id: dataSourceId },
          properties,
          markdown: prepared.markdown,
        },
      );

      let uploadedForPost = 0;
      if (prepared.pending.size > 0 && createdPage.id) {
        const bindRes = await bindPendingImagesOnPage({
          pageId: createdPage.id,
          pending: prepared.pending,
          apiBase,
          token,
          notionVersion: config.notionVersion,
          rateLimiter,
          fetchImpl,
          sleepImpl,
          logger,
          logPrefix: tagPrefix,
          slug: post.slug,
        });
        uploadedForPost = bindRes.bound;
        report.imagesUploaded += bindRes.bound;
        if (bindRes.failed.length > 0) {
          report.failed.push({
            slug: post.slug,
            error: `${bindRes.failed.length} image(s) failed to bind on created page ${createdPage.id}: ${bindRes.failed.map((f) => `${f.marker} (${f.error})`).join('; ')}`,
          });
        }
      }

      report.created.push(post.slug);
      logger.info(
        `${tagPrefix} Created Draft: ${post.slug} | langs=[${post.languages.join(', ')}] | CustomTime=${post.customTime ?? 'null'} | imgs=${uploadedForPost}/${prepared.totalImages}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      report.failed.push({ slug: post.slug, error: message });
      logger.error(`${tagPrefix} Failed "${post.slug}": ${message}`);
    }
  }

  report.totalNotionRequests = rateLimiter.totalCalls;
  logger.info(
    `Summary: +${report.created.length} created, =${report.skippedExisting} skipped, !${report.failed.length} failed | Images: ${report.imagesUploaded} uploaded, ${report.imagesDeadFallback.length} fallback | Notion API calls: ${report.totalNotionRequests}`,
  );

  return report;
}

function parseCliArgs(argv: string[]) {
  const cwd = process.cwd();
  let sourceDir = path.resolve(cwd, '../test-blog-secret/source');
  let dryRun = false;
  let offline = false;
  let limit: number | undefined;
  let file: string | undefined;
  let uploadImages = true;
  let requestsPerSecond = 2;

  for (const arg of argv) {
    if (arg === '--dry-run') dryRun = true;
    else if (arg === '--offline') offline = true;
    else if (arg === '--no-upload-images') uploadImages = false;
    else if (arg.startsWith('--source=')) sourceDir = path.resolve(arg.slice('--source='.length));
    else if (arg.startsWith('--file=')) file = arg.slice('--file='.length).trim();
    else if (arg.startsWith('--limit=')) {
      const n = Number(arg.slice('--limit='.length));
      if (!Number.isInteger(n) || n <= 0) throw new Error(`Invalid --limit="${arg}"`);
      limit = n;
    } else if (arg.startsWith('--rate=')) {
      const r = Number(arg.slice('--rate='.length));
      if (!Number.isFinite(r) || r <= 0) throw new Error(`Invalid --rate="${arg}"`);
      requestsPerSecond = r;
    }
  }

  return { rootDir: cwd, sourceDir, dryRun, offline, limit, file, uploadImages, requestsPerSecond };
}

async function main() {
  const args = parseCliArgs(process.argv.slice(2));
  if (!args.offline) {
    await loadDotEnv(args.rootDir);
  }
  const report = await runMigration(args);
  if (report.failed.length > 0) {
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  main().catch((error) => {
    console.error(`[migrate-hexo] FATAL: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
