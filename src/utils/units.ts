import type { UnitSystem } from '../types';

export function kgToLb(kg: number): number {
  return Math.round(kg * 2.20462 * 10) / 10;
}

export function lbToKg(lb: number): number {
  return Math.round((lb / 2.20462) * 10) / 10;
}

export function cmToFeetInches(cm: number): { feet: number; inches: number } {
  if (!Number.isFinite(cm) || cm <= 0) {
    return { feet: 0, inches: 0 };
  }
  // Round total inches first, then split: rounding the fractional part
  // alone could produce 12 inches (e.g. 182.8 cm is 6' 0", never 5' 12").
  const totalInches = Math.round((cm / 2.54) * 10) / 10;
  const feet = Math.floor(totalInches / 12);
  const inches = Math.round((totalInches - feet * 12) * 10) / 10;
  return { feet, inches };
}

export function cmToInches(cm: number): number {
  return Math.round((cm / 2.54) * 10) / 10;
}

export function inchesToCm(inches: number): number {
  return Math.round(inches * 2.54 * 10) / 10;
}

export function feetInchesToCm(feet: number, inches: number): number {
  // Carry inches >= 12 into feet, so 5 ft 12 in == 6 ft 0 in.
  const f = Number.isFinite(feet) ? feet : 0;
  let inch = Number.isFinite(inches) ? inches : 0;
  const extraFeet = Math.floor(inch / 12);
  inch -= extraFeet * 12;
  return Math.round(((f + extraFeet) * 12 + inch) * 2.54 * 10) / 10;
}

export function formatWeight(kg: number, units: UnitSystem): string {
  return units === 'imperial' ? `${kgToLb(kg)} lb` : `${Math.round(kg * 10) / 10} kg`;
}

export function formatHeight(cm: number, units: UnitSystem): string {
  if (units === 'imperial') {
    const { feet, inches } = cmToFeetInches(cm);
    return `${feet}' ${inches}"`;
  }
  return `${Math.round(cm)} cm`;
}
