import imageCompression from 'browser-image-compression';

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

export const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const IMAGE_FILE_ACCEPT = ALLOWED_IMAGE_MIME_TYPES.join(',');

export type ImageValidationError =
  | { readonly kind: 'invalidType' }
  | { readonly kind: 'tooLarge'; readonly maxMb: number };

export function validateImageFile(
  file: File,
  maxFileSizeBytes: number = MAX_IMAGE_SIZE_BYTES
): ImageValidationError | null {
  const mime = (file.type || '').toLowerCase();
  if (!(ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mime)) {
    return { kind: 'invalidType' };
  }
  if (file.size > maxFileSizeBytes) {
    return { kind: 'tooLarge', maxMb: maxFileSizeBytes / (1024 * 1024) };
  }
  return null;
}

export async function compressAndConvertToJpeg(
  file: File,
  maxOutputBytes: number = MAX_IMAGE_SIZE_BYTES
): Promise<File> {
  if (!file.type || !file.type.toLowerCase().startsWith('image/') || file.type.toLowerCase() === 'image/svg+xml') {
    throw new Error('INVALID_IMAGE_TYPE');
  }

  const compressedBlob = await imageCompression(file, {
    maxSizeMB: 1,
    maxWidthOrHeight: 1600,
    useWebWorker: true,
    fileType: 'image/jpeg'
  });

  if (compressedBlob.size > maxOutputBytes) {
    throw new Error('IMAGE_TOO_LARGE');
  }

  return new File([compressedBlob], 'photo.jpg', { type: 'image/jpeg' });
}
