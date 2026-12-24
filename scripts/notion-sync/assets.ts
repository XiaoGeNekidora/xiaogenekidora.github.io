import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { isExpiringNotionUrl, stripVolatileQuery } from './diff.ts';
import type { LocalizedAsset, SyncImageConfig } from './types.ts';

const KNOWN_EXTENSIONS = ['.webp', '.svg', '.gif', '.png', '.jpg', '.jpeg'];

export function stableImageKey(rawUrl: string): string {
  const cleanUrl = stripVolatileQuery(rawUrl);
  return createHash('sha1').update(cleanUrl).digest('hex').slice(0, 12);
}

function detectFormatFromBufferOrHeaders(
  buffer: Buffer,
  contentType: string | null,
  rawUrl: string,
): 'svg' | 'gif' | 'raster' {
  const ct = (contentType ?? '').toLowerCase();
  const cleanPath = stripVolatileQuery(rawUrl).toLowerCase();

  if (ct.includes('image/svg+xml') || cleanPath.endsWith('.svg')) {
    return 'svg';
  }
  if (
    ct.includes('image/gif') ||
    cleanPath.endsWith('.gif') ||
    (buffer.length >= 6 &&
      buffer.subarray(0, 6).toString('ascii').startsWith('GIF8'))
  ) {
    return 'gif';
  }
  const head = buffer.subarray(0, 256).toString('utf8').trimStart();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
    return 'svg';
  }
  return 'raster';
}

async function findExistingAsset(
  slugDir: string,
  hashKey: string,
): Promise<string | null> {
  for (const ext of KNOWN_EXTENSIONS) {
    const fileName = `${hashKey}${ext}`;
    const absPath = path.join(slugDir, fileName);
    try {
      await fs.access(absPath);
      return fileName;
    } catch {
      // continue checking other extensions
    }
  }
  return null;
}

export interface LocalizeAssetInput {
  url: string;
  slug: string;
  assetsRootDir: string;
  config: SyncImageConfig;
  fetchImpl: typeof fetch;
  dryRun?: boolean;
}

export async function localizeAsset(
  input: LocalizeAssetInput,
): Promise<LocalizedAsset> {
  const { url, slug, assetsRootDir, config, fetchImpl, dryRun = false } = input;
  const expiring = isExpiringNotionUrl(url);

  if (!expiring && !config.downloadExternalImages) {
    return { kind: 'external', url };
  }

  const hashKey = stableImageKey(url);
  const slugDir = path.join(assetsRootDir, slug);
  const existingFile = await findExistingAsset(slugDir, hashKey);

  if (existingFile) {
    return {
      kind: 'local',
      relativePath: `../../assets/posts/${slug}/${existingFile}`,
      assetRelKey: `${slug}/${existingFile}`,
      cacheHit: true,
    };
  }

  if (dryRun) {
    const predictedFile = `${hashKey}.webp`;
    return {
      kind: 'local',
      relativePath: `../../assets/posts/${slug}/${predictedFile}`,
      assetRelKey: `${slug}/${predictedFile}`,
      cacheHit: false,
    };
  }

  const fetchUrl = url.split('#')[0];
  const response = await fetchImpl(fetchUrl);
  if (!response.ok) {
    throw new Error(
      `Failed to download asset (${response.status} ${response.statusText}): ${stripVolatileQuery(url)}`,
    );
  }

  const arrayBuffer = await response.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const contentType = response.headers.get('content-type');
  const format = detectFormatFromBufferOrHeaders(buffer, contentType, url);

  await fs.mkdir(slugDir, { recursive: true });

  let outputFileName: string;
  let outputBuffer: Buffer;

  if (format === 'svg') {
    outputFileName = `${hashKey}.svg`;
    outputBuffer = buffer;
  } else if (format === 'gif') {
    outputFileName = `${hashKey}.gif`;
    outputBuffer = buffer;
  } else {
    outputFileName = `${hashKey}.webp`;
    outputBuffer = await sharp(buffer)
      .rotate()
      .resize({
        width: config.maxWidth,
        withoutEnlargement: true,
      })
      .webp({ quality: config.webpQuality })
      .toBuffer();
  }

  await fs.writeFile(path.join(slugDir, outputFileName), outputBuffer);

  return {
    kind: 'local',
    relativePath: `../../assets/posts/${slug}/${outputFileName}`,
    assetRelKey: `${slug}/${outputFileName}`,
    cacheHit: false,
  };
}

/**
 * Deletes unreferenced asset files inside `<assetsRootDir>/<slug>` and removes
 * the directory if it becomes empty.
 */
export async function cleanupOrphanAssets(
  assetsRootDir: string,
  slug: string,
  referencedAssetRelKeys: Set<string>,
): Promise<string[]> {
  const slugDir = path.join(assetsRootDir, slug);
  const removed: string[] = [];

  let entries: string[];
  try {
    entries = await fs.readdir(slugDir);
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException)?.code === 'ENOENT') {
      return removed;
    }
    throw error;
  }

  for (const fileName of entries) {
    const relKey = `${slug}/${fileName}`;
    if (!referencedAssetRelKeys.has(relKey)) {
      await fs.rm(path.join(slugDir, fileName), { force: true });
      removed.push(relKey);
    }
  }

  const remaining = await fs.readdir(slugDir);
  if (remaining.length === 0) {
    await fs.rm(slugDir, { recursive: true, force: true });
  }

  return removed;
}

export async function removeSlugAssetsDir(
  assetsRootDir: string,
  slug: string,
): Promise<void> {
  const slugDir = path.join(assetsRootDir, slug);
  await fs.rm(slugDir, { recursive: true, force: true });
}
