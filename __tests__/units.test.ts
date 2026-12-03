import { cmToFeetInches, feetInchesToCm } from '../src/utils/units';
import {
  heightToFeetInches,
  targetWeightDisplay,
  targetWeightToKg,
} from '../src/utils/measurements';
import { isSafeTargetWeight } from '../src/utils/nutrition';
import { validateGoalSafety } from '../src/utils/goalValidation';

describe('height unit conversions', () => {
  it('never returns 12 inches (182.8 cm is 6 ft 0 in, not 5 ft 12 in)', () => {
    expect(cmToFeetInches(182.8)).toEqual({ feet: 6, inches: 0 });
    expect(heightToFeetInches(182.8)).toEqual({ feet: 6, inches: 0 });
    expect(cmToFeetInches(121.8)).toEqual({ feet: 4, inches: 0 });
    expect(cmToFeetInches(170)).toEqual({ feet: 5, inches: 6.9 });
  });

  it('carries inches >= 12 into feet on the way back', () => {
    expect(feetInchesToCm(5, 12)).toBe(feetInchesToCm(6, 0));
    expect(feetInchesToCm(5, 12)).toBe(182.9);
  });
});

describe('target weight units', () => {
  it('converts an imperial target to kg instead of storing lb as kg', () => {
    // The old bug: an imperial user typing 143 (lb) got a 143 kg target.
    expect(targetWeightToKg(143, 'imperial')).toBeCloseTo(64.9, 1);
    expect(targetWeightToKg(65, 'metric')).toBe(65);
  });

  it('round-trips a stored target weight through the display unit', () => {
    expect(targetWeightDisplay(65, 'imperial')).toBeCloseTo(143.3, 1);
    expect(targetWeightDisplay(65, 'metric')).toBe(65);
  });
});

describe('goal safety with bad measurements', () => {
  it('blocks instead of treating a zero BMI as underweight', () => {
    const result = validateGoalSafety({ weightKg: 0, heightCm: 0, goal: 'loss', targetWeightKg: 60 });
    expect(result.blocked).toBe(true);
    expect(result.underweightWeightLossBlocked).toBe(false);
    expect(result.messages[0]).toMatch(/valid height/);
  });

  it('rejects a maintain target far from the current weight', () => {
    expect(isSafeTargetWeight('maintain', 70, 50, 170)).toBe(false);
    expect(isSafeTargetWeight('maintain', 70, 70, 170)).toBe(true);
    expect(isSafeTargetWeight('maintain', 70, 70.8, 170)).toBe(true);
  });
});
