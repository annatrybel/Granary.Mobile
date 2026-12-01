import imageCompression from 'browser-image-compression';

export type ImageValidationError =
  | { readonly kind: 'invalidType' }
  | { readonly kind: 'tooLarge'; readonly maxMb: number };

export function validateImageFile(
  file: File,
  maxFileSizeBytes: number
): ImageValidationError | null {
  if (!file.type.startsWith('image/')) {
    return { kind: 'invalidType' };
  }
  if (file.size > maxFileSizeBytes) {
    return { kind: 'tooLarge', maxMb: maxFileSizeBytes / (1024 * 1024) };
  }
  return null;
}

export async function compressAndConvertToJpeg(file: File): Promise<File> {
  const compressedBlob = await imageCompression(file, {
    maxSizeMB: 1,
    maxWidthOrHeight: 1600,
    useWebWorker: true,
    fileType: 'image/jpeg'
  });

  return new File([compressedBlob], 'photo.jpg', { type: 'image/jpeg' });
}
