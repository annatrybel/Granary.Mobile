import imageCompression from 'browser-image-compression';

export function validateImageFile(file: File, maxFileSizeBytes: number): string | null {
  if (!file.type.startsWith('image/')) return 'Wybierz plik graficzny.';
  if (file.size > maxFileSizeBytes) {
    const maxSizeInMegabytes = maxFileSizeBytes / (1024 * 1024);
    return `Plik jest za duży (maksymalnie ${maxSizeInMegabytes} MB).`;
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
