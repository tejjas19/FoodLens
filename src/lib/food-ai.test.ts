
import { describe, expect, it, vi } from "vitest";
import { analyzeWithGrok, parseAnalysis, parseDataUrl } from "./food-ai";

const image = "data:image/jpeg;base64,AAAA";

const reply = (obj: unknown, init?: ResponseInit) =>
  new Response(JSON.stringify(obj), init);

const grokReply = (text: string) => ({
  output_text: text,
});

describe("parseDataUrl", () => {
  it("splits mime type and payload", () => {
    expect(parseDataUrl(image)).toEqual({
      mimeType: "image/jpeg",
      data: "AAAA",
    });
  });

  it("rejects non-base64 input", () => {
    expect(() => parseDataUrl("data:image/png,abc")).toThrow(
      /Unsupported image/
    );
  });
});

describe("parseAnalysis", () => {
  it("accepts JSON and fills missing fields with safe defaults", () => {
    const out = parseAnalysis(
      '{"name":"Apple","calories":"95","health_score":142.4,"confidence":3}'
    );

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

describe("analyzeWithGrok", () => {
  it("sends the image to Grok with the API key authorization header", async () => {
    const fetchImpl = vi.fn(async () =>
      reply(
        grokReply(
          '{"name":"Salad","is_food":true,"calories":120}'
        )
      )
    );

    const out = await analyzeWithGrok({
      image,
      note: "no dressing",
      apiKey: "test-key",
      model: "grok-4.7",
      fetchImpl,
    });

    expect(out.name).toBe("Salad");
    expect(out.calories).toBe(120);

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit
    ];

    expect(url).toBe("https://api.x.ai/v1/responses");

    expect(
      (init.headers as Record<string, string>)["Authorization"]
    ).toBe("Bearer test-key");

    const body = JSON.parse(init.body as string);

    expect(body.model).toBe("grok-4.7");

    expect(body.input[0].content[0]).toEqual({
      type: "input_image",
      image_url: "data:image/jpeg;base64,AAAA",
      detail: "high",
    });

    expect(body.input[0].content[1].text).toContain("no dressing");
  });

  it("maps API rate limit errors to a friendly message", async () => {
    const fetchImpl = vi.fn(async () =>
      reply(
        { error: { message: "quota" } },
        { status: 429 }
      )
    );

    await expect(
      analyzeWithGrok({
        image,
        apiKey: "test-key",
        fetchImpl,
      })
    ).rejects.toThrow(/rate limit/i);
  });

  it("handles invalid API keys", async () => {
    const fetchImpl = vi.fn(async () =>
      reply(
        { error: { message: "Invalid API key" } },
        { status: 401 }
      )
    );

    await expect(
      analyzeWithGrok({
        image,
        apiKey: "wrong-key",
        fetchImpl,
      })
    ).rejects.toThrow(/API key is invalid/i);
  });

  it("handles unavailable models", async () => {
    const fetchImpl = vi.fn(async () =>
      reply(
        { error: { message: "Model not found" } },
        { status: 404 }
      )
    );

    await expect(
      analyzeWithGrok({
        image,
        apiKey: "test-key",
        model: "wrong-model",
        fetchImpl,
      })
    ).rejects.toThrow(/model was not found/i);
  });
});
