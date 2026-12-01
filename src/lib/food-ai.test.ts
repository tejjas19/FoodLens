import { describe, expect, it, vi } from "vitest";
import { analyzeWithGroq, parseAnalysis, parseDataUrl } from "./food-ai";

const image = "data:image/jpeg;base64,AAAA";
const reply = (obj: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(obj), init);

describe("parseDataUrl", () => {
  it("splits mime type and payload", () => {
    expect(parseDataUrl(image)).toEqual({ mimeType: "image/jpeg", data: "AAAA" });
  });

  it("rejects non-base64 input", () => {
    expect(() => parseDataUrl("data:image/png,abc")).toThrow(/Unsupported image/);
  });
});

describe("parseAnalysis", () => {
  it("accepts fenced JSON and fills missing fields with safe defaults", () => {
    const fencedJson = ["```json", '{"name":"Apple","calories":"95","health_score":142.4,"confidence":3}', "```"].join("\n");
    const out = parseAnalysis(fencedJson);
    expect(out.name).toBe("Apple");
    expect(out.calories).toBe(95);
    expect(out.health_score).toBe(100);
    expect(out.confidence).toBe(1);
    expect(out.vitamins).toEqual([]);
    expect(out.recipes).toEqual([]);
  });

  it("throws on non-JSON", () => {
    expect(() => parseAnalysis("sorry")).toThrow(/Couldn't read/);
  });
});

describe("analyzeWithGroq", () => {
  it("sends the image to Groq with bearer authorization", async () => {
    const fetchImpl = vi.fn(async () => reply({
      choices: [{ message: { content: '{"name":"Salad","is_food":true,"calories":120}' } }],
    }));

    const out = await analyzeWithGroq({
      image, note: "no dressing", apiKey: "test-key", model: "qwen/qwen3.8-27b", fetchImpl,
    });
    expect(out.name).toBe("Salad");
    expect(out.calories).toBe(120);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.groq.com/openai/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer test-key");
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe("qwen/qwen3.8-27b");
    expect(body.messages[0].content[0].text).toContain("no dressing");
    expect(body.messages[0].content[1]).toEqual({
      type: "image_url",
      image_url: { url: "data:image/jpeg;base64,AAAA" },
    });
    expect(body.response_format).toEqual({ type: "json_object" });
  });

  it("maps quota errors to a clear message", async () => {
    const fetchImpl = vi.fn(async () =>
      reply({ error: { message: "quota exceeded" } }, { status: 429 }),
    );
    await expect(analyzeWithGroq({ image, apiKey: "test-key", fetchImpl }))
      .rejects.toThrow(/quota/i);
  });

  it("reports invalid API keys", async () => {
    const fetchImpl = vi.fn(async () =>
      reply({ error: { message: "invalid key" } }, { status: 401 }),
    );
    await expect(analyzeWithGroq({ image, apiKey: "bad-key", fetchImpl }))
      .rejects.toThrow(/invalid key/i);
  });

  it("reports unavailable models", async () => {
    const fetchImpl = vi.fn(async () =>
      reply({ error: { message: "model not found" } }, { status: 404 }),
    );
    await expect(analyzeWithGroq({
      image, apiKey: "test-key", model: "wrong-model", fetchImpl,
    })).rejects.toThrow(/model not found/i);
  });
});
