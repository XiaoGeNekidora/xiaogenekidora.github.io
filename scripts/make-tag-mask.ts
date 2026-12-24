import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

/**
 * Convert a monochrome black-on-white image into a crisp 512x512 transparent
 * black RGBA alpha-mask PNG suitable for CSS `mask-image` tag watermarks.
 *
 * Usage:
 *   npm run tag:mask -- <input.png> <output.png>
 */
export async function convertToMonochromeMask(
  inputPath: string,
  outputPath: string,
  size = 512,
): Promise<{ opaquePixels: number; cornerAlphas: number[] }> {
  const trimmed = await sharp(inputPath)
    .greyscale()
    .trim({ threshold: 20 })
    .toBuffer();

  const innerSize = Math.round(size * 0.8);
  const { data, info } = await sharp(trimmed)
    .resize(innerSize, innerSize, {
      fit: 'contain',
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .extend({
      top: Math.floor((size - innerSize) / 2),
      bottom: Math.ceil((size - innerSize) / 2),
      left: Math.floor((size - innerSize) / 2),
      right: Math.ceil((size - innerSize) / 2),
      background: { r: 255, g: 255, b: 255, alpha: 1 },
    })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const rgba = Buffer.alloc(info.width * info.height * 4);
  let opaquePixels = 0;

  for (let i = 0; i < info.width * info.height; i += 1) {
    const lum = data[i];
    const rawAlpha = Math.round((240 - lum) * 1.4);
    const alpha = rawAlpha < 18 ? 0 : Math.min(255, rawAlpha);
    if (alpha > 0) opaquePixels += 1;

    const off = i * 4;
    rgba[off] = 0;
    rgba[off + 1] = 0;
    rgba[off + 2] = 0;
    rgba[off + 3] = alpha;
  }

  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await sharp(rgba, {
    raw: { width: info.width, height: info.height, channels: 4 },
  })
    .png({ compressionLevel: 9 })
    .toFile(outputPath);

  const w = info.width;
  const h = info.height;
  const cornerAlphas = [
    rgba[3],
    rgba[(w - 1) * 4 + 3],
    rgba[(h - 1) * w * 4 + 3],
    rgba[((h - 1) * w + (w - 1)) * 4 + 3],
  ];

  return { opaquePixels, cornerAlphas };
}

async function main() {
  const [inputPath, outputPath] = process.argv.slice(2);
  if (!inputPath || !outputPath) {
    console.error('Usage: npm run tag:mask -- <input.png> <output.png>');
    process.exit(1);
  }
  const result = await convertToMonochromeMask(inputPath, outputPath);
  console.log(
    `[tag:mask] Saved ${outputPath} (opaquePixels=${result.opaquePixels}, cornerAlphas=[${result.cornerAlphas.join(', ')}])`,
  );
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith('make-tag-mask.ts')) {
  main().catch((err) => {
    console.error(`[tag:mask] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  });
}
