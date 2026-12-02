import { errorResponse, handleOptions, HttpError, jsonResponse, readJson } from '../_shared/http.ts';
import { createUserClient, requireUser } from '../_shared/supabase.ts';
import { loadUserContext } from '../_shared/context.ts';

interface Body {
  meal_name?: string;
  meal_type?: string;
  language?: string;
}

interface Estimate {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  servingGrams: number;
}

function fallbackEstimate(name: string): Estimate {
  return { calories: 300, protein: 12, carbs: 35, fat: 12, servingGrams: 250 };
}

async function estimateWithGemini(name: string, language: string): Promise<Estimate> {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) {
    throw new HttpError(503, 'Gemini is not configured on the server.', 'gemini_not_configured');
  }
   const model = Deno.env.get('GEMINI_MODEL') ?? 'gemini-3.5-flash-lite';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model,
      )}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Estimate nutrition for a typical serving of this meal: "${name}". The user may write in English, Urdu or Roman Urdu. Return JSON only with calories (kcal), protein (g), carbs (g), fat (g), servingGrams (g) for one realistic portion. Be conservative and realistic for South Asian food.`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 256,
            responseMimeType: 'application/json',
            responseSchema: {
              type: 'OBJECT',
              properties: {
                calories: { type: 'NUMBER' },
                protein: { type: 'NUMBER' },
                carbs: { type: 'NUMBER' },
                fat: { type: 'NUMBER' },
                servingGrams: { type: 'NUMBER' },
              },
              required: ['calories', 'protein', 'carbs', 'fat', 'servingGrams'],
            },
          },
        }),
      },
    );
    if (!response.ok) {
      throw new HttpError(502, `Gemini request failed (${response.status}).`, 'gemini_error');
    }
    const payload = await response.json();
    const text = payload?.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text ?? '')
      .join('');
    if (!text) {
      throw new HttpError(502, 'Gemini returned no content.', 'gemini_empty');
    }
    const parsed = JSON.parse(text.trim()) as Partial<Estimate>;
    return {
      calories: Number(parsed.calories ?? 0),
      protein: Number(parsed.protein ?? 0),
      carbs: Number(parsed.carbs ?? 0),
      fat: Number(parsed.fat ?? 0),
      servingGrams: Number(parsed.servingGrams ?? 250),
    };
  } finally {
    clearTimeout(timeout);
  }
}

Deno.serve(async req => {
  const preflight = handleOptions(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Use POST.' }, 405);
  }
  try {
    console.log('estimate-meal request');
    const client = createUserClient(req);
    await requireUser(client);
    const body = await readJson<Body>(req);
    const name = String(body.meal_name ?? '').trim();
    if (!name) {
      throw new HttpError(400, 'meal_name is required.', 'missing_meal_name');
    }
    const language = String(body.language ?? 'en');
    let estimate: Estimate;
    let source = 'gemini';
    try {
      estimate = await estimateWithGemini(name, language);
    } catch (error) {
      if (error instanceof HttpError && error.code === 'gemini_not_configured') {
        estimate = fallbackEstimate(name);
        source = 'fallback';
      } else {
        throw error;
      }
    }
    return jsonResponse({ ...estimate, source });
  } catch (error) {
    return errorResponse(error);
  }
});