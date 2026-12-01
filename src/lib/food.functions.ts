
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { analyzeWithGroq } from "./food-ai";

export const analyzeFood = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      image: z.string().startsWith("data:image/").max(8_000_000),
      note: z.string().max(300).optional(),
    }).parse(d)
  )
  .handler(async ({ data }) => {
    const apiKey = process.env["GROQ_API_KEY"];

    if (!apiKey) {
      throw new Error("GROQ_API_KEY is not configured.");
    }

    const result = await analyzeWithGroq({
      image: data.image,
      note: data.note ?? "",
      apiKey,
      model: process.env["GROQ_MODEL"] || "qwen/qwen3.8-27b",
    });

    return result;
  });
