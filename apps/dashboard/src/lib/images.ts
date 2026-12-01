import 'server-only';
import sharp from 'sharp';

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
const MAX_EDGE = 2048;
const ACCEPTED = new Set(['jpeg', 'png', 'webp', 'avif', 'gif', 'tiff', 'heif']);

export class ImageError extends Error {}

/**
 * Normalises an uploaded product image: honours EXIF orientation, strips
 * metadata (location, camera), caps the longest edge at 2048px and re-encodes
 * as WebP. Detects the format from the bytes, not the file name or MIME type.
 */
export async function processImage(input: Buffer): Promise<{ data: Buffer; width: number; height: number; mime: 'image/webp' }> {
  if (input.byteLength === 0) throw new ImageError('The file is empty.');
  if (input.byteLength > MAX_UPLOAD_BYTES) throw new ImageError('Images must be 20 MB or smaller.');
  let meta: sharp.Metadata;
  try {
    meta = await sharp(input, { limitInputPixels: 100_000_000 }).metadata();
  } catch {
    throw new ImageError('That file isn’t a supported image.');
  }
  if (!meta.format || !ACCEPTED.has(meta.format)) throw new ImageError('Use a JPEG, PNG, WebP, AVIF or GIF image.');

  const { data, info } = await sharp(input, { limitInputPixels: 100_000_000, animated: false })
    .rotate()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, mime: 'image/webp' };
}
