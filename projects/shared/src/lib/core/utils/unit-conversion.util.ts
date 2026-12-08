export const MAX_ITEM_QUANTITY = 1000;

export type CanonicalUnit = 'pcs' | 'pkg' | 'g' | 'kg' | 'ml' | 'l';

export const CANONICAL_UNITS: readonly CanonicalUnit[] = ['pcs', 'g', 'kg', 'ml', 'l', 'pkg'];

const UNIT_ALIAS_MAP: Record<string, string> = {
  szt: 'pcs',
  sztuka: 'pcs',
  sztuki: 'pcs',
  sztuk: 'pcs',
  pc: 'pcs',
  pcs: 'pcs',
  piece: 'pcs',
  pieces: 'pcs',
  op: 'pkg',
  opak: 'pkg',
  opakowanie: 'pkg',
  opakowania: 'pkg',
  pkg: 'pkg',
  pack: 'pkg',
  packs: 'pkg',
  package: 'pkg',
  packages: 'pkg',
  g: 'g',
  gr: 'g',
  gram: 'g',
  gramy: 'g',
  grams: 'g',
  kg: 'kg',
  kilogram: 'kg',
  kilograms: 'kg',
  ml: 'ml',
  mililitr: 'ml',
  milliliter: 'ml',
  milliliters: 'ml',
  millilitre: 'ml',
  millilitres: 'ml',
  l: 'l',
  litr: 'l',
  litry: 'l',
  liter: 'l',
  liters: 'l',
  litre: 'l',
  litres: 'l',
  łyżka: 'tbsp',
  lyzka: 'tbsp',
  tbsp: 'tbsp',
  łyżeczka: 'tsp',
  lyzeczka: 'tsp',
  tsp: 'tsp',
  szklanka: 'cup',
  cup: 'cup',
  szczypta: 'pinch',
  pinch: 'pinch',
};

export function normalizeUnit(unit: string | null | undefined): string {
  const cleaned = (unit ?? '').toLowerCase().replace(/\./g, '').trim();
  return UNIT_ALIAS_MAP[cleaned] ?? cleaned;
}

export function toCanonicalUnit(unit: string | null | undefined): string {
  const trimmed = (unit ?? '').trim();
  if (!trimmed) return 'pcs';
  const cleaned = trimmed.toLowerCase().replace(/\./g, '');
  return UNIT_ALIAS_MAP[cleaned] ?? trimmed;
}

export function getAllowedUnits(
  unit: string | null | undefined,
  allowAllUnits = false
): readonly string[] {
  if (allowAllUnits) {
    return CANONICAL_UNITS;
  }

  const normalized = normalizeUnit(unit);
  if (normalized === 'g' || normalized === 'kg') return ['g', 'kg'];
  if (normalized === 'ml' || normalized === 'l') return ['ml', 'l'];
  return [toCanonicalUnit(unit)];
}

export function getQuantityStep(unit: string | null | undefined): number {
  const normalized = normalizeUnit(unit);
  if (normalized === 'g' || normalized === 'ml') return 50;
  if (normalized === 'kg' || normalized === 'l') return 0.5;
  return 1;
}

export function getMinQuantity(unit: string | null | undefined): number {
  return getQuantityStep(unit) >= 1 ? 1 : 0.1;
}

export function getMaxQuantity(
  unit: string | null | undefined,
  convertsToBaseUnit = false
): number {
  const normalized = normalizeUnit(unit);
  if (convertsToBaseUnit && (normalized === 'kg' || normalized === 'l')) {
    return MAX_ITEM_QUANTITY / 1000;
  }
  return MAX_ITEM_QUANTITY;
}

export function clampQuantity(value: number, min: number, max = MAX_ITEM_QUANTITY): number {
  const rounded = Math.round(value * 100) / 100;
  return Math.min(max, Math.max(min, rounded));
}

export function convertQuantityForUnitChange(
  quantity: number,
  fromUnit: string,
  toUnit: string,
  convertsToBaseUnit = false
): number {
  const oldNorm = normalizeUnit(fromUnit);
  const newNorm = normalizeUnit(toUnit);
  const min = getMinQuantity(toUnit);
  const max = getMaxQuantity(toUnit, convertsToBaseUnit);

  if (oldNorm === newNorm) {
    return clampQuantity(quantity, min, max);
  }

  let next = quantity;
  if ((oldNorm === 'g' && newNorm === 'kg') || (oldNorm === 'ml' && newNorm === 'l')) {
    next = quantity / 1000;
  } else if ((oldNorm === 'kg' && newNorm === 'g') || (oldNorm === 'l' && newNorm === 'ml')) {
    next = Math.round(quantity * 1000);
  }

  return clampQuantity(next, min, max);
}
