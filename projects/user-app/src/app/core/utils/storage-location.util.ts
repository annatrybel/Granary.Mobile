export type StorageLocationEnum = 'Fridge' | 'Pantry' | 'Freezer';
export type PantryLocationName = 'Lodówka' | 'Zamrażarka' | 'Spiżarnia';
export type StorageKind = 'fridge' | 'pantry' | 'freezer';

const ENUM_TO_POLISH: Record<StorageLocationEnum, PantryLocationName> = {
  Fridge: 'Lodówka',
  Pantry: 'Spiżarnia',
  Freezer: 'Zamrażarka'
};

export function normalizeStorageLocation(
  ...values: Array<string | null | undefined>
): StorageLocationEnum | null {
  for (const raw of values) {
    const text = (raw ?? '').trim().toLowerCase();
    if (!text) continue;

    if (text === '2' || text.includes('freezer') || text.includes('zamraż') || text.includes('zamraz')) {
      return 'Freezer';
    }
    if (text === '1' || text.includes('pantry') || text.includes('spiż') || text.includes('spiz')) {
      return 'Pantry';
    }
    if (text === '0' || text.includes('fridge') || text.includes('lodówk') || text.includes('lodowk')) {
      return 'Fridge';
    }
  }

  return null;
}

export function toStorageLocationEnum(
  value?: string | null,
  fallback: StorageLocationEnum = 'Fridge'
): StorageLocationEnum {
  return normalizeStorageLocation(value) ?? fallback;
}

export function toPolishLocationName(
  location?: StorageLocationEnum | string | null,
  fallback: PantryLocationName = 'Lodówka'
): PantryLocationName {
  const normalized = normalizeStorageLocation(location);
  return normalized ? ENUM_TO_POLISH[normalized] : fallback;
}

export function toStorageKind(
  storageLocation?: string | null,
  locationName?: string | null,
  fallback: StorageKind = 'fridge'
): StorageKind {
  const normalized = normalizeStorageLocation(storageLocation, locationName);
  return normalized ? (normalized.toLowerCase() as StorageKind) : fallback;
}

export function isPantryLocationName(value: string | null | undefined): value is PantryLocationName {
  return value === 'Lodówka' || value === 'Zamrażarka' || value === 'Spiżarnia';
}
