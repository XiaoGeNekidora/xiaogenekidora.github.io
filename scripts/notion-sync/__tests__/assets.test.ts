import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cleanupOrphanAssets,
  localizeAsset,
  stableImageKey,
} from '../assets.ts';

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'notion-assets-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((d) => fs.rm(d, { recursive: true, force: true })));
});

describe('assets pipeline', () => {
  it('converts Notion S3 PNG to WebP and hits cache when signature changes', async () => {
    const assetsRootDir = await makeTempDir();
    const pngBuffer = await sharp({
      create: {
        width: 40,
        height: 40,
        channels: 4,
        background: { r: 37, g: 99, b: 235, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    let downloads = 0;
    const mockFetch: typeof fetch = async () => {
      downloads += 1;
      return new Response(new Uint8Array(pngBuffer), {
        status: 200,
        headers: { 'content-type': 'image/png' },
      });
    };

    const url1 =
      'https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/img-1.png?X-Amz-Signature=sig1';
    const url2 =
      'https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/img-1.png?X-Amz-Signature=sig2';

    expect(stableImageKey(url1)).toBe(stableImageKey(url2));

    const first = await localizeAsset({
      url: url1,
      slug: 'post-a',
      assetsRootDir,
      config: { maxWidth: 1600, webpQuality: 80, downloadExternalImages: false },
      fetchImpl: mockFetch,
    });
    expect(first.kind).toBe('local');
    if (first.kind === 'local') {
      expect(first.cacheHit).toBe(false);
      expect(first.assetRelKey.endsWith('.webp')).toBe(true);
    }
    expect(downloads).toBe(1);

    const second = await localizeAsset({
      url: url2,
      slug: 'post-a',
      assetsRootDir,
      config: { maxWidth: 1600, webpQuality: 80, downloadExternalImages: false },
      fetchImpl: mockFetch,
    });
    expect(second.kind).toBe('local');
    if (second.kind === 'local') {
      expect(second.cacheHit).toBe(true);
    }
    // Cache hit => zero extra downloads
    expect(downloads).toBe(1);
  });

  it('passes through SVG without rasterizing and keeps external URLs by default', async () => {
    const assetsRootDir = await makeTempDir();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>';
    const mockFetch: typeof fetch = async () =>
      new Response(svg, {
        status: 200,
        headers: { 'content-type': 'image/svg+xml' },
      });

    const svgResult = await localizeAsset({
      url: 'https://prod-files-secure.s3.us-west-2.amazonaws.com/ws/logo.svg?X-Amz-Signature=1',
      slug: 'post-b',
      assetsRootDir,
      config: { maxWidth: 1600, webpQuality: 80, downloadExternalImages: false },
      fetchImpl: mockFetch,
    });
    expect(svgResult.kind).toBe('local');
    if (svgResult.kind === 'local') {
      expect(svgResult.assetRelKey.endsWith('.svg')).toBe(true);
    }

    const extResult = await localizeAsset({
      url: 'https://images.unsplash.com/photo-1234',
      slug: 'post-b',
      assetsRootDir,
      config: { maxWidth: 1600, webpQuality: 80, downloadExternalImages: false },
      fetchImpl: async () => {
        throw new Error('Should not fetch external URL');
      },
    });
    expect(extResult).toEqual({
      kind: 'external',
      url: 'https://images.unsplash.com/photo-1234',
    });
  });

  it('cleans up orphan assets and removes empty slug directories', async () => {
    const assetsRootDir = await makeTempDir();
    const slugDir = path.join(assetsRootDir, 'post-c');
    await fs.mkdir(slugDir, { recursive: true });
    await fs.writeFile(path.join(slugDir, 'keep.webp'), 'ok');
    await fs.writeFile(path.join(slugDir, 'drop.webp'), 'old');

    const removed = await cleanupOrphanAssets(
      assetsRootDir,
      'post-c',
      new Set(['post-c/keep.webp']),
    );
    expect(removed).toEqual(['post-c/drop.webp']);
    expect(await fs.readdir(slugDir)).toEqual(['keep.webp']);

    await cleanupOrphanAssets(assetsRootDir, 'post-c', new Set());
    await expect(fs.access(slugDir)).rejects.toThrow();
  });
});
