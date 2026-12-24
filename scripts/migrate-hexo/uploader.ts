import path from 'node:path';
import sharp from 'sharp';
import type { RateLimiter } from './rate-limiter.ts';

export type UploadImageResult =
  | { ok: true; fileUploadId: string }
  | { ok: false; reason: string };

export interface UploadExternalImageOptions {
  url: string;
  rateLimiter: RateLimiter;
  notionToken: string;
  notionVersion: string;
  apiBaseUrl?: string;
  fetchImpl?: typeof fetch;
  sleepImpl?: (ms: number) => Promise<void>;
  /** Keep safely under Notion Free workspace 5 MB limit by default. */
  maxBytes?: number;
  downloadTimeoutMs?: number;
}

const DEFAULT_API_BASE = 'https://api.notion.com';
const DEFAULT_MAX_BYTES = Math.floor(4.6 * 1024 * 1024);
const RETRYABLE_STATUSES = new Set([409, 429, 500, 502, 503, 504]);

function safeEncodeUrl(rawUrl: string): string {
  try {
    return new URL(rawUrl).href;
  } catch {
    return encodeURI(rawUrl);
  }
}

function guessExtension(contentType: string | null, rawUrl: string): {
  ext: string;
  mime: string;
  kind: 'svg' | 'gif' | 'webp' | 'png' | 'jpeg' | 'other';
} {
  const ct = (contentType ?? '').toLowerCase();
  let pathname = '';
  try {
    pathname = new URL(rawUrl).pathname.toLowerCase();
  } catch {
    pathname = rawUrl.toLowerCase();
  }

  if (ct.includes('svg') || pathname.endsWith('.svg')) {
    return { ext: '.svg', mime: 'image/svg+xml', kind: 'svg' };
  }
  if (ct.includes('gif') || pathname.endsWith('.gif')) {
    return { ext: '.gif', mime: 'image/gif', kind: 'gif' };
  }
  if (ct.includes('webp') || pathname.endsWith('.webp')) {
    return { ext: '.webp', mime: 'image/webp', kind: 'webp' };
  }
  if (ct.includes('png') || pathname.endsWith('.png')) {
    return { ext: '.png', mime: 'image/png', kind: 'png' };
  }
  if (ct.includes('jpeg') || ct.includes('jpg') || pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) {
    return { ext: '.jpg', mime: 'image/jpeg', kind: 'jpeg' };
  }
  return { ext: '.bin', mime: ct.split(';')[0].trim() || 'application/octet-stream', kind: 'other' };
}

function buildSafeFilename(rawUrl: string, ext: string): string {
  try {
    const base = path.basename(new URL(rawUrl).pathname);
    const stem = decodeURIComponent(base)
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    return `${stem || 'image'}${ext}`;
  } catch {
    return `image${ext}`;
  }
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  rateLimiter: RateLimiter,
  fetchImpl: typeof fetch,
  sleepImpl: (ms: number) => Promise<void>,
  maxRetries = 3,
): Promise<Response> {
  let attempt = 0;
  while (true) {
    await rateLimiter.wait();
    const res = await fetchImpl(url, init);
    if (res.ok || !RETRYABLE_STATUSES.has(res.status) || attempt >= maxRetries) {
      return res;
    }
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
  }
}

export async function uploadExternalImageToNotion(
  options: UploadExternalImageOptions,
): Promise<UploadImageResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepImpl =
    options.sleepImpl ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const apiBase = (options.apiBaseUrl ?? DEFAULT_API_BASE).replace(/\/+$/, '');
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = options.downloadTimeoutMs ?? 15_000;

  // 1. Download from external host (does NOT consume Notion rate limiter).
  let dlResponse: Response;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    dlResponse = await fetchImpl(safeEncodeUrl(options.url), {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; NotionBlogMigrator/1.0; +https://github.com)',
        Accept: 'image/*,*/*;q=0.8',
      },
      redirect: 'follow',
      signal: controller.signal,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: `download failed: ${msg}` };
  } finally {
    clearTimeout(timer);
  }

  if (!dlResponse.ok) {
    return {
      ok: false,
      reason: `HTTP ${dlResponse.status} ${dlResponse.statusText}`,
    };
  }

  const contentType = dlResponse.headers.get('content-type');
  const rawBuffer = Buffer.from(await dlResponse.arrayBuffer());
  if (rawBuffer.length === 0) {
    return { ok: false, reason: 'empty response body' };
  }

  const ctLower = (contentType ?? '').toLowerCase();
  if (ctLower.includes('text/html')) {
    return { ok: false, reason: `expected image, got ${contentType}` };
  }

  let { ext, mime, kind } = guessExtension(contentType, options.url);
  let uploadBuffer = rawBuffer;

  // Re-encode oversized or unrecognized raster images via sharp so they stay under Notion Free 5 MB cap.
  if (kind !== 'svg' && kind !== 'gif' && (rawBuffer.length > maxBytes || kind === 'other')) {
    try {
      uploadBuffer = await sharp(rawBuffer)
        .rotate()
        .resize({ width: 2000, withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      ext = '.webp';
      mime = 'image/webp';
      kind = 'webp';
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return { ok: false, reason: `unsupported/corrupt image (${msg})` };
    }
  }

  if (uploadBuffer.length > maxBytes) {
    return {
      ok: false,
      reason: `image exceeds ${Math.round(maxBytes / 1024 / 1024 * 10) / 10}MB limit (${Math.round(uploadBuffer.length / 1024)}KB)`,
    };
  }

  const filename = buildSafeFilename(options.url, ext);

  // 2. Create Notion file_upload object (rate-limited).
  const initRes = await fetchWithRetry(
    `${apiBase}/v1/file_uploads`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.notionToken}`,
        'Notion-Version': options.notionVersion,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        mode: 'single_part',
        filename,
        content_type: mime,
      }),
    },
    options.rateLimiter,
    fetchImpl,
    sleepImpl,
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    return {
      ok: false,
      reason: `file_uploads init failed (${initRes.status}): ${errText.slice(0, 160)}`,
    };
  }

  const initJson = (await initRes.json()) as { id?: string; upload_url?: string };
  const fileUploadId = initJson.id;
  if (!fileUploadId) {
    return { ok: false, reason: 'file_uploads init did not return an id' };
  }

  // 3. Send binary bytes via multipart/form-data (rate-limited).
  const form = new FormData();
  form.append(
    'file',
    new Blob([new Uint8Array(uploadBuffer)], { type: mime }),
    filename,
  );

  const sendUrl = initJson.upload_url ?? `${apiBase}/v1/file_uploads/${fileUploadId}/send`;
  const sendRes = await fetchWithRetry(
    sendUrl,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.notionToken}`,
        'Notion-Version': options.notionVersion,
      },
      body: form,
    },
    options.rateLimiter,
    fetchImpl,
    sleepImpl,
  );

  if (!sendRes.ok) {
    const errText = await sendRes.text();
    return {
      ok: false,
      reason: `file_uploads send failed (${sendRes.status}): ${errText.slice(0, 160)}`,
    };
  }

  return { ok: true, fileUploadId };
}
