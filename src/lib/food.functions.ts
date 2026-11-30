import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { FoodAnalysis } from "./food-types";

const nutrient = {
  type: "object",
  additionalProperties: false,
  required: ["name", "amount", "unit", "daily_value_pct"],
  properties: {
    name: { type: "string" },
    amount: { type: "number" },
    unit: { type: "string" },
    daily_value_pct: { type: "number" },
  },
};

const schema = {
  type: "object",
  additionalProperties: false,
  required: [
    "is_food", "name", "description", "confidence", "portion", "items", "health_score",
    "health_summary", "calories", "protein_g", "carbs_g", "fat_g", "fiber_g", "sugar_g",
    "sodium_mg", "saturated_fat_g", "vitamins", "minerals", "tags", "alternatives", "recipes",
  ],
  properties: {
    is_food: { type: "boolean" },
    name: { type: "string" },
    description: { type: "string" },
    confidence: { type: "number" },
    portion: { type: "string" },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "estimated_grams", "calories"],
        properties: { name: { type: "string" }, estimated_grams: { type: "number" }, calories: { type: "number" } },
      },
    },
    health_score: { type: "integer" },
    health_summary: { type: "string" },
    calories: { type: "number" },
    protein_g: { type: "number" },
    carbs_g: { type: "number" },
    fat_g: { type: "number" },
    fiber_g: { type: "number" },
    sugar_g: { type: "number" },
    sodium_mg: { type: "number" },
    saturated_fat_g: { type: "number" },
    vitamins: { type: "array", items: nutrient },
    minerals: { type: "array", items: nutrient },
    tags: { type: "array", items: { type: "string" } },
    alternatives: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "why", "calories"],
        properties: { name: { type: "string" }, why: { type: "string" }, calories: { type: "number" } },
      },
    },
    recipes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "time_minutes", "ingredients", "steps"],
        properties: {
          title: { type: "string" },
          time_minutes: { type: "number" },
          ingredients: { type: "array", items: { type: "string" } },
          steps: { type: "array", items: { type: "string" } },
        },
      },
    },
  },
};

const PROMPT = `You are FoodLens, an expert food-recognition and nutrition model.
Identify the dish and each visible component in the photo, estimate portion sizes in grams, and estimate nutrition for the whole visible serving.
- health_score: 0-100 (100 = very nutritious, balanced, minimally processed).
- confidence: 0-1.
- vitamins: 5-8 most relevant (e.g. Vitamin A, C, D, B12, K, Folate) with amount, unit and % daily value.
- minerals: 5-8 most relevant (Iron, Calcium, Potassium, Magnesium, Zinc, Sodium...).
- tags: short diet tags like "high-protein", "vegetarian", "gluten-free".
- alternatives: 3 healthier swaps with a one-line reason.
- recipes: 2 healthier home recipes inspired by this dish, 5-8 ingredients and 4-6 short steps each.
If the image is not food, set is_food=false, name="Not food", and use zeros/empty arrays.
Keep text concise.`;

export const analyzeFood = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ image: z.string().startsWith("data:image/").max(8_000_000), note: z.string().max(300).optional() }).parse(d),
  )
  .handler(async ({ data }) => {
    const apiKey = process.env['LOVABLE_API_KEY'];
    if (!apiKey) throw new Error("AI is not configured.");

    const res = await fetch("https://ai.gateway.lovable.dev/v1/responses", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "fetch" },
      body: JSON.stringify({
        model: "openai/gpt-6-astra",
        stream: true,
        store: false,
        reasoning: { effort: "low" },
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: PROMPT + (data.note ? `\nUser note: ${data.note}` : "") },
              { type: "input_image", image_url: data.image },
            ],
          },
        ],
        text: { format: { type: "json_schema", name: "food_analysis", strict: true, schema } },
      }),
    });

    if (!res.ok || !res.body) {
      const body = await res.text().catch(() => "");
      let msg = "Analysis failed. Please try again.";
      if (res.status === 429) msg = "Too many requests right now — please wait a moment and try again.";
      else if (res.status === 402) msg = "AI credits have run out for this workspace.";
      else {
        try { msg = JSON.parse(body)?.error?.message ?? JSON.parse(body)?.message ?? msg; } catch { /* ignore */ }
      }
      console.error("AI error", res.status, body.slice(0, 500));
      throw new Error(msg);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    let text = "";
    let refusal = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n\n")) !== -1) {
        const frame = buf.slice(0, idx);
        buf = buf.slice(idx + 2);
        for (const line of frame.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const ev = JSON.parse(payload);
            if (ev.type === "response.output_text.delta") text += ev.delta ?? "";
            else if (ev.type === "response.refusal.delta") refusal += ev.delta ?? "";
            else if (ev.type === "error" || ev.type === "response.failed") {
              throw new Error(ev.error?.message ?? ev.response?.error?.message ?? "Analysis failed.");
            }
          } catch (e) {
            if (e instanceof Error && !(e instanceof SyntaxError)) throw e;
          }
        }
      }
    }
    if (refusal) throw new Error("The AI declined to analyze this image.");
    try {
      return JSON.parse(text) as FoodAnalysis;
    } catch {
      throw new Error("Couldn't read the analysis. Please try again.");
    }
  });
