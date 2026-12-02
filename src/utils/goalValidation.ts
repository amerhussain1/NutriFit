export type GoalMode = 'standard' | 'lean_gain' | 'recomp';

export type GoalInput =
  | 'loss'
  | 'gain'
  | 'maintain'
  | 'weight_loss'
  | 'weight_gain'
  | 'weight_maintain';

export const UNDERWEIGHT_WEIGHT_LOSS_MESSAGE =
  "Your current BMI indicates you are underweight. For your health and safety, calorie-deficit weight loss plans are unavailable. We recommend selecting Maintain Weight or Healthy Weight Gain instead.";

export const OVERWEIGHT_WEIGHT_GAIN_MESSAGE =
  "Your current BMI falls in the overweight range. Gaining additional weight may increase health risks unless you are focusing on lean muscle growth. Do you want to continue with a Lean Muscle Gain plan, or switch to Weight Loss / Maintain?";

export const TARGET_WEIGHT_GAIN_MESSAGE =
  "For a Weight Gain goal, your target weight must be greater than your current weight.";

export const TARGET_WEIGHT_LOSS_MESSAGE =
  "For a Weight Loss goal, your target weight must be less than your current weight.";

export const SWITCH_TO_WEIGHT_LOSS = 'Switch to Weight Loss';
export const CONTINUE_WITH_LEAN_GAIN = 'Continue with Lean Gain';

export function normalizeGoalType(goal: GoalInput | string): 'loss' | 'gain' | 'maintain' {
  const value = String(goal ?? '').toLowerCase().trim();
  if (value === 'loss' || value === 'weight_loss' || value === 'weightloss') return 'loss';
  if (value === 'gain' || value === 'weight_gain' || value === 'weightgain') return 'gain';
  return 'maintain';
}

export function toGoalType(goal: GoalInput | string): 'loss' | 'gain' | 'maintain' {
  return normalizeGoalType(goal);
}

export function calculateBmi(weightKg: number | string, heightCm: number | string): number {
  const weight = Number(weightKg);
  const height = Number(heightCm);
  if (!Number.isFinite(weight) || !Number.isFinite(height) || height <= 0) {
    return 0;
  }
  return weight / ((height / 100) ** 2);
}

export const computeBmi = calculateBmi;
export const getBmi = calculateBmi;

export function bmiRounded(weightKg: number | string, heightCm: number | string): number {
  return Number(calculateBmi(weightKg, heightCm).toFixed(1));
}

export function isUnderweightBmi(value: number): boolean {
  return Number(value.toFixed(1)) <= 18.5;
}

export function isOverweightBmi(value: number): boolean {
  return Number(value.toFixed(1)) >= 25;
}

export function isObeseBmi(value: number): boolean {
  return Number(value.toFixed(1)) >= 30;
}

export interface GoalValidationInput {
  weightKg: number | string;
  heightCm: number | string;
  goal: GoalInput | string;
  targetWeightKg?: number | string;
  goalMode?: GoalMode;
  confirmedOverweightGain?: boolean;
  leanGainConfirmed?: boolean;
}

export interface GoalValidationResult {
  bmi: number;
  bmiValue: number;
  goal: 'loss' | 'gain' | 'maintain';
  goalMode: GoalMode;
  targetWeightKg: number;
  valid: boolean;
  blocked: boolean;
  requiresConfirmation: boolean;
  confirmationMessage?: string;
  messages: string[];
  errors: string[];
  underweightWeightLossBlocked: boolean;
  overweightWeightGainWarning: boolean;
}

export const INVALID_MEASUREMENTS_MESSAGE =
  'Enter a valid height (120–230 cm) and weight (30–250 kg) first.';

export function validateGoalSafety(input: GoalValidationInput): GoalValidationResult {
  const weight = Number(input.weightKg);
  const height = Number(input.heightCm);
  const measurementsInvalid =
    !Number.isFinite(weight) ||
    !Number.isFinite(height) ||
    weight < 30 ||
    weight > 250 ||
    height < 120 ||
    height > 230;
  if (measurementsInvalid) {
    return {
      bmi: 0,
      bmiValue: 0,
      goal: normalizeGoalType(input.goal),
      goalMode: input.goalMode ?? 'standard',
      targetWeightKg: Number.isFinite(Number(input.targetWeightKg))
        ? Number(input.targetWeightKg)
        : weight,
      valid: false,
      blocked: true,
      requiresConfirmation: false,
      confirmationMessage: undefined,
      messages: [INVALID_MEASUREMENTS_MESSAGE],
      errors: [INVALID_MEASUREMENTS_MESSAGE],
      underweightWeightLossBlocked: false,
      overweightWeightGainWarning: false,
    };
  }
  const bmiValue = calculateBmi(weight, height);
  const bmiRoundedValue = Number(bmiValue.toFixed(1));
  const goal = normalizeGoalType(input.goal);
  let goalMode: GoalMode = input.goalMode ?? 'standard';
  const messages: string[] = [];
  let blocked = false;
  let requiresConfirmation = false;
  let confirmationMessage: string | undefined;

  const underweightWeightLossBlocked = bmiRoundedValue <= 18.5 && goal === 'loss';
  if (underweightWeightLossBlocked) {
    blocked = true;
    messages.push(UNDERWEIGHT_WEIGHT_LOSS_MESSAGE);
  }

  const overweightWeightGainWarning = bmiRoundedValue >= 25 && goal === 'gain';
  if (overweightWeightGainWarning) {
    const confirmed = Boolean(input.confirmedOverweightGain ?? input.leanGainConfirmed);
    if (!confirmed) {
      requiresConfirmation = true;
      confirmationMessage = OVERWEIGHT_WEIGHT_GAIN_MESSAGE;
    } else {
      goalMode = bmiRoundedValue >= 30 ? 'recomp' : 'lean_gain';
    }
  }

  let targetWeight = Number(input.targetWeightKg);
  if (!Number.isFinite(targetWeight)) {
    targetWeight = weight;
  }
  if (goal === 'maintain') {
    targetWeight = weight;
  }

  if (goal === 'gain' && !(targetWeight > weight)) {
    blocked = true;
    messages.push(TARGET_WEIGHT_GAIN_MESSAGE);
  }
  if (goal === 'loss' && !(targetWeight < weight)) {
    blocked = true;
    messages.push(TARGET_WEIGHT_LOSS_MESSAGE);
  }

  const valid = !blocked && !requiresConfirmation;
  return {
    bmi: bmiValue,
    bmiValue: bmiRoundedValue,
    goal,
    goalMode,
    targetWeightKg: targetWeight,
    valid,
    blocked,
    requiresConfirmation,
    confirmationMessage,
    messages,
    errors: messages,
    underweightWeightLossBlocked,
    overweightWeightGainWarning,
  };
}

export const validateGoal = validateGoalSafety;
export const validateGoalData = validateGoalSafety;
export const checkGoalSafety = validateGoalSafety;
export const validateGoalAndTarget = validateGoalSafety;
export const validateGoalProfile = validateGoalSafety;
export const validateGoalInputs = validateGoalSafety;
export const validateGoalForm = validateGoalSafety;
export const validateGoalUpdate = validateGoalSafety;
export const checkGoal = validateGoalSafety;
export const isGoalValid = (input: GoalValidationInput) => validateGoalSafety(input).valid;

const goalValidation = {
  normalizeGoalType,
  calculateBmi,
  computeBmi,
  getBmi,
  bmiRounded,
  isUnderweightBmi,
  isOverweightBmi,
  isObeseBmi,
  validateGoalSafety,
  validateGoal,
  validateGoalData,
  checkGoalSafety,
  validateGoalAndTarget,
  validateGoalProfile,
  validateGoalInputs,
  validateGoalForm,
  validateGoalUpdate,
  checkGoal,
  isGoalValid,
  isWeightLossBlocked,
  isOverweightGainWarning,
  targetWeightDirectionValid,
  getGoalModeForOverweightGain,
  getRecommendedGoalMode,
  UNDERWEIGHT_WEIGHT_LOSS_MESSAGE,
  OVERWEIGHT_WEIGHT_GAIN_MESSAGE,
  TARGET_WEIGHT_GAIN_MESSAGE,
  TARGET_WEIGHT_LOSS_MESSAGE,
};

export default goalValidation;

export function isWeightLossBlocked(bmiValue: number, goal: GoalInput | string): boolean {
  return Number(bmiValue.toFixed(1)) <= 18.5 && normalizeGoalType(goal) === 'loss';
}

export function isOverweightGainWarning(bmiValue: number, goal: GoalInput | string): boolean {
  return Number(bmiValue.toFixed(1)) >= 25 && normalizeGoalType(goal) === 'gain';
}

export function targetWeightDirectionValid(
  goal: GoalInput | string,
  currentWeightKg: number,
  targetWeightKg: number,
): boolean {
  const g = normalizeGoalType(goal);
  if (g === 'gain') return targetWeightKg > currentWeightKg;
  if (g === 'loss') return targetWeightKg < currentWeightKg;
  return Math.abs(targetWeightKg - currentWeightKg) <= 1;
}

export function getGoalModeForOverweightGain(bmiValue: number, confirmed: boolean): GoalMode {
  if (!confirmed) return 'standard';
  return Number(bmiValue.toFixed(1)) >= 30 ? 'recomp' : 'lean_gain';
}

export function getRecommendedGoalMode(input: GoalValidationInput): GoalMode {
  return validateGoalSafety({ ...input, confirmedOverweightGain: true }).goalMode;
}
