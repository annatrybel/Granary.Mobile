export const MAX_ITEM_QUANTITY = 1000;

export function normalizeUnit(unit: string | null | undefined): string {
  return (unit ?? '').toLowerCase().replace('.', '').trim();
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
