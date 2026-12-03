import type { UnitSystem } from '../types';
import { kgToLb, lbToKg } from './units';

/**
 * Canonical measurement helpers. All height/weight values stored in the
 * app and database are metric (cm / kg). Screens that let the user type
 * in imperial units must convert through these helpers, never by inline
 * arithmetic, so the same rounding and carry rules apply everywhere.
 *
 * Valid ranges (also enforced by the zod schemas in validation.ts):
 * height 120-230 cm, weight 30-250 kg.
 */
export const HEIGHT_MIN_CM = 120;
export const HEIGHT_MAX_CM = 230;
export const WEIGHT_MIN_KG = 30;
export const WEIGHT_MAX_KG = 250;

/** Split cm into feet/inches, carrying when inches rounds to 12 (e.g. 182.8 cm is 6' 0", never 5' 12"). */
export function heightToFeetInches(cm: number): { feet: number; inches: number } {
  if (!Number.isFinite(cm) || cm <= 0) {
    return { feet: 0, inches: 0 };
  }
  const totalInches = Math.round((cm / 2.54) * 10) / 10;
  const feet = Math.floor(totalInches / 12);
  const inches = Math.round((totalInches - feet * 12) * 10) / 10;
  return { feet, inches };
}

/** Convert feet/inches back to cm, carrying inches >= 12 into feet. */
export function feetInchesToCmSafe(feet: number, inches: number): number {
  const f = Number.isFinite(feet) ? feet : 0;
  let inch = Number.isFinite(inches) ? inches : 0;
  const extraFeet = Math.floor(inch / 12);
  inch -= extraFeet * 12;
  return Math.round(((f + extraFeet) * 12 + inch) * 2.54 * 10) / 10;
}

/** Target weight as the user types it (kg in metric, lb in imperial) -> kg for storage. */
export function targetWeightToKg(value: number, units: UnitSystem): number {
  return units === 'imperial' ? lbToKg(value) : value;
}

/** Stored target weight in kg -> the value to show in the current unit system. */
export function targetWeightDisplay(kg: number, units: UnitSystem): number {
  return units === 'imperial' ? kgToLb(kg) : Math.round(kg * 10) / 10;
}

export function targetWeightUnitLabel(units: UnitSystem): string {
  return units === 'imperial' ? 'lb' : 'kg';
}

export function isValidMeasurement(heightCm: number, weightKg: number): boolean {
  return (
    Number.isFinite(heightCm) &&
    Number.isFinite(weightKg) &&
    heightCm >= HEIGHT_MIN_CM &&
    heightCm <= HEIGHT_MAX_CM &&
    weightKg >= WEIGHT_MIN_KG &&
    weightKg <= WEIGHT_MAX_KG
  );
}
