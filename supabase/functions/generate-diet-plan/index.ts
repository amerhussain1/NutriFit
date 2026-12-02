import { errorResponse, handleOptions, jsonResponse, readJson } from '../_shared/http.ts';
import { createUserClient, requireUser } from '../_shared/supabase.ts';
import { loadUserContext } from '../_shared/context.ts';
import { fetchFoods } from '../_shared/foods.ts';
import { dailyBudgetAmount, bmi, isUnderweightBmi } from '../_shared/nutrition.ts';
import { HttpError } from '../_shared/http.ts';
import { generatePlanDraft } from '../_shared/planner.ts';
import { isGeminiConfigured, requestAiSelections } from '../_shared/gemini.ts';
import { savePlanDraft } from '../_shared/persist.ts';
import type { AiSelection } from '../_shared/types.ts';

interface Body {
  start_date?: string;
}

Deno.serve(async req => {
  const preflight = handleOptions(req);
  if (preflight) {
    return preflight;
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Use POST.' }, 405);
  }

  try {
    console.log('generate-diet-plan request');
    const client = createUserClient(req);
    const user = await requireUser(client);
    const body = await readJson<Body>(req);

    const context = await loadUserContext(client, user.id);
    if (context.goal.goalType === 'loss') {
      if (isUnderweightBmi(bmi(context.profile.weightKg, context.profile.heightCm))) {
        throw new HttpError(400, 'Weight loss is not recommended for a BMI at or below 18.5.', 'unsafe_weight_loss');
      }
      if (!(context.goal.targetWeightKg < context.profile.weightKg)) {
        throw new HttpError(400, 'Target weight must be below current weight for weight loss.', 'unsafe_target_weight');
      }
      if (isUnderweightBmi(bmi(context.goal.targetWeightKg, context.profile.heightCm))) {
        throw new HttpError(400, 'Target weight would result in an unsafe BMI.', 'unsafe_target_weight');
      }
    }
    if (context.goal.goalType === 'gain' && !(context.goal.targetWeightKg > context.profile.weightKg)) {
      throw new HttpError(400, 'Target weight must be above current weight for weight gain.', 'unsafe_target_weight');
    }
    const foods = await fetchFoods(
      client,
      context.profile.countryCode,
      context.profile.city,
    );
    const dailyBudget = dailyBudgetAmount(context.budget);
    const startDate = body.start_date ?? new Date().toISOString().slice(0, 10);

    let selections: AiSelection[] = [];
    let aiError: string | null = isGeminiConfigured()
      ? 'Gemini was not attempted'
      : 'GEMINI_API_KEY is not configured; a deterministic database-backed plan was generated';

    if (isGeminiConfigured()) {
      const result = await requestAiSelections({
        foods,
        preferences: context.preferences,
        budget: context.budget,
        targets: context.targets,
        dailyBudget,
        startDate,
        language: context.profile.language,
      });
      selections = result.selections;
      aiError = result.error;
    }

    const source = selections.length > 0 ? 'gemini' : 'deterministic_fallback';
    const { draft, warnings } = generatePlanDraft({
      profileName: context.profile.fullName,
      goal: context.goal,
      budget: context.budget,
      targets: context.targets,
      preferences: context.preferences,
      foods,
      startDate,
      aiSelections: selections,
      source,
      sourceDetail: source === 'gemini' ? 'Selection validated against the database' : aiError ?? undefined,
    });

    draft.generationMetadata = {
      ...draft.generationMetadata,
      aiError: source === 'gemini' ? null : aiError,
      calorieNotes: context.calorieNotes,
    };

    const plan = await savePlanDraft(client, user.id, draft);
    return jsonResponse({ plan, warnings });
  } catch (error) {
    return errorResponse(error);
  }
});
