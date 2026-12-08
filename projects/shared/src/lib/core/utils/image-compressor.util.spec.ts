import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_SIZE_BYTES, validateImageFile } from './image-compressor.util';

describe('validateImageFile', () => {
  it('accepts JPEG, PNG, and WebP files within the 5 MB limit', () => {
    const jpeg = new File([new Uint8Array(10)], 'photo.jpg', { type: 'image/jpeg' });
    const png = new File([new Uint8Array(10)], 'icon.png', { type: 'image/png' });
    const webp = new File([new Uint8Array(10)], 'banner.webp', { type: 'image/webp' });

    expect(validateImageFile(jpeg)).toBeNull();
    expect(validateImageFile(png)).toBeNull();
    expect(validateImageFile(webp)).toBeNull();
  });

  it('rejects SVG, GIF, and non-image files that backend RasterImageValidator disallows', () => {
    const svg = new File(['<svg></svg>'], 'icon.svg', { type: 'image/svg+xml' });
    const gif = new File([new Uint8Array(10)], 'anim.gif', { type: 'image/gif' });
    const text = new File(['hello'], 'notes.txt', { type: 'text/plain' });

    expect(validateImageFile(svg)).toEqual({ kind: 'invalidType' });
    expect(validateImageFile(gif)).toEqual({ kind: 'invalidType' });
    expect(validateImageFile(text)).toEqual({ kind: 'invalidType' });
  });

  it('rejects files exceeding the 5 MB limit', () => {
    const oversized = new File([new Uint8Array(MAX_IMAGE_SIZE_BYTES + 1)], 'huge.png', { type: 'image/png' });

    expect(validateImageFile(oversized)).toEqual({ kind: 'tooLarge', maxMb: 5 });
  });
});
