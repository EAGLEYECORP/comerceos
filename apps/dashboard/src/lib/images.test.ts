import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const { processImage, ImageError } = await import('./images');

describe('processImage', () => {
  it('downsizes, converts to WebP and strips metadata', async () => {
    const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#4f46e5' } })
      .jpeg()
      .withMetadata({ exif: { IFD0: { Copyright: 'secret-gps-owner' } } })
      .toBuffer();
    const out = await processImage(big);
    expect(out.mime).toBe('image/webp');
    expect([out.width, out.height]).toEqual([2048, 1536]);
    const meta = await sharp(out.data).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.exif).toBeUndefined();
  });

  it('applies EXIF orientation', async () => {
    const portraitShotSideways = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#000' } })
      .jpeg()
      .withMetadata({ orientation: 6 })
      .toBuffer();
    const out = await processImage(portraitShotSideways);
    expect([out.width, out.height]).toEqual([200, 300]);
  });

  it('never upscales small images', async () => {
    const small = await sharp({ create: { width: 400, height: 400, channels: 4, background: '#fff' } }).png().toBuffer();
    expect((await processImage(small)).width).toBe(400);
  });

  it('rejects non-images by content, not by name', async () => {
    await expect(processImage(Buffer.from('<svg onload=alert(1)>'))).rejects.toBeInstanceOf(ImageError);
    await expect(processImage(Buffer.from('%PDF-1.7 fake'))).rejects.toBeInstanceOf(ImageError);
    await expect(processImage(Buffer.alloc(0))).rejects.toThrow(/empty/);
  });
});
