import { z } from "zod";
import type { FoodAnalysis } from "./food-types";

export const DEFAULT_GROK_MODEL = "grok-4.7";

const OUTPUT_SHAPE = `{
  "is_food": boolean,
  "name": string,
  "description": string,
  "confidence": number (0-1),
  "portion": string,
  "items": [{ "name": string, "estimated_grams": number, "calories": number }],
  "health_score": integer (0-100),
  "health_summary": string,
  "calories": number,
  "protein_g": number,
  "carbs_g": number,
  "fat_g": number,
  "fiber_g": number,
  "sugar_g": number,
  "sodium_mg": number,
  "saturated_fat_g": number,
  "vitamins": [{ "name": string, "amount": number, "unit": string, "daily_value_pct": number }],
  "minerals": [{ "name": string, "amount": number, "unit": string, "daily_value_pct": number }],
  "tags": [string],
  "alternatives": [{ "name": string, "why": string, "calories": number }],
  "recipes": [{ "title": string, "time_minutes": number, "ingredients": [string], "steps": [string] }]
}`;

export const FOOD_PROMPT = `You are FoodLens, an expert food-recognition and nutrition model.
Identify the dish and each visible component in the photo, estimate portion sizes in grams, and estimate nutrition for the whole visible serving.
- health_score: 0-100 (100 = very nutritious, balanced, minimally processed).
- confidence: 0-1.
- vitamins: 5-8 most relevant (e.g. Vitamin A, C, D, B12, K, Folate) with amount, unit and % daily value.
- minerals: 5-8 most relevant (Iron, Calcium, Potassium, Magnesium, Zinc, Sodium...).
- tags: short diet tags like "high-protein", "vegetarian", "gluten-free".
- alternatives: 3 healthier swaps with a one-line reason.
- recipes: 2 healthier home recipes inspired by this dish, 5-8 ingredients and 4-6 short steps each.
If the image is not food, set is_food=false, name="Not food", and use zeros/empty arrays.
Keep text concise.

Respond with a single JSON object only, exactly in this shape:
${OUTPUT_SHAPE}`;

const num = z.coerce.number().catch(0);
const str = z.string().catch("");
const nutrient = z.object({ name: str, amount: num, unit: str, daily_value_pct: num });

const analysisSchema = z.object({
  is_food: z.boolean().catch(true),
  name: str,
  description: str,
  confidence: num.transform((n) => Math.min(1, Math.max(0, n))),
  portion: str,
  items: z.array(z.object({ name: str, estimated_grams: num, calories: num })).catch([]),
  health_score: num.transform((n) => Math.min(100, Math.max(0, Math.round(n)))),
  health_summary: str,
  calories: num,
  protein_g: num,
  carbs_g: num,
  fat_g: num,
  fiber_g: num,
  sugar_g: num,
  sodium_mg: num,
  saturated_fat_g: num,
  vitamins: z.array(nutrient).catch([]),
  minerals: z.array(nutrient).catch([]),
  tags: z.array(z.string()).catch([]),
  alternatives: z.array(z.object({ name: str, why: str, calories: num })).catch([]),
  recipes: z.array(z.object({
    title: str,
    time_minutes: num,
    ingredients: z.array(z.string()).catch([]),
    steps: z.array(z.string()).catch([]),
  })).catch([]),
});

export function parseDataUrl(dataUrl: string): { mimeType: string; data: string } {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i.exec(dataUrl);
  if (!match) throw new Error("Unsupported image. Please upload a JPG or PNG photo.");
  return { mimeType: match[1]!, data: match[2]! };
}

export function parseAnalysis(text: string): FoodAnalysis {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("Couldn't read the analysis. Please try again.");
  let raw: unknown;
  try {
    raw = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error("Couldn't read the analysis. Please try again.");
  }
  const parsed = analysisSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Couldn't read the analysis. Please try again.");
  return parsed.data;
}

function friendlyError(status: number, body: string): string {
  try {
    const message = JSON.parse(body)?.error?.message;
    if (typeof message === "string" && message.trim()) return message;
  } catch {
    // Use status-specific fallback below.
  }
  if (status === 401 || status === 403) return "Grok API key rejected. Check GROK_API_KEY.";
  if (status === 404) return "Grok model or API endpoint not found. Check GROK_MODEL.";
  if (status === 429) return "Grok API rate limit or credits limit reached.";
  if (status >= 500) return "Grok service is temporarily unavailable. Please try again.";
  return `Grok API request failed (HTTP ${status}).`;
}

type AnalyzeOptions = {
  image: string;
  note?: string;
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
};

type GrokResponse = {
  output_text?: string;
  output?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
};

export async function analyzeWithGrok({
  image,
  note,
  apiKey,
  model = DEFAULT_GROK_MODEL,
  fetchImpl = fetch,
}: AnalyzeOptions): Promise<FoodAnalysis> {
  if (!apiKey.trim()) throw new Error("GROK_API_KEY is empty.");
  const { mimeType, data } = parseDataUrl(image);
  const prompt = FOOD_PROMPT + (note ? `\nUser note: ${note}` : "");

  const response = await fetchImpl("https://api.x.ai/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      input: [{
        role: "user",
        content: [
          {
            type: "input_image",
            image_url: `data:${mimeType};base64,${data}`,
            detail: "high",
          },
          { type: "input_text", text: prompt },
        ],
      }],
      text: { format: { type: "json_object" } },
      store: false,
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => "");
    console.error("Grok API error", response.status, body.slice(0, 1000));
    throw new Error(friendlyError(response.status, body));
  }

  const json = await response.json() as GrokResponse;
  const text = json.output_text ??
    json.output
      ?.filter((item) => item.type === "message")
      .flatMap((item) => item.content ?? [])
      .filter((item) => item.type === "output_text")
      .map((item) => item.text ?? "")
      .join("") ??
    "";

  if (!text.trim()) throw new Error("Grok returned an empty analysis.");
  return parseAnalysis(text);
}
