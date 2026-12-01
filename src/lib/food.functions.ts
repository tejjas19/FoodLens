import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { analyzeWithGrok } from "./food-ai";

export const analyzeFood = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({
      image: z.string().startsWith("data:image/").max(8_000_000),
      note: z.string().max(300).optional(),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const apiKey = process.env["GROK_API_KEY"];
    if (!apiKey) throw new Error("GROK_API_KEY is not configured.");

    return analyzeWithGrok({
      image: data.image,
      note: data.note,
      apiKey,
      model: process.env["GROK_MODEL"] || "grok-4.7",
    });
  });
