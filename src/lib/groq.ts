import Groq from "groq-sdk";

export const GROQ_MODELS = {
  reasoning: "openai/gpt-oss-120b",
  fallbackReasoning: "qwen/qwen3.8-27b",
  fast: "openai/gpt-oss-20b",
  visionCandidates: [
    "meta-llama/llama-4-scout-17b-16e-instruct",
    "meta-llama/llama-4-maverick-17b-128e-instruct",
    "llama-3.2-90b-vision-preview",
    "llama-3.2-11b-vision-preview",
  ],
} as const;

export function resolveGroqApiKey(headerKey?: string | null): string {
  const key = (headerKey?.trim() || process.env.GROQ_API_KEY?.trim() || "");
  if (!key) {
    throw new Error(
      "Missing GROQ_API_KEY. Add GROQ_API_KEY to your environment variables (or enter your free Groq API key in Settings)."
    );
  }
  return key;
}

export function createGroqClient(headerKey?: string | null): Groq {
  const apiKey = resolveGroqApiKey(headerKey);
  return new Groq({ apiKey });
}

/**
 * Safely parses JSON returned by an LLM, stripping markdown fences if present.
 */
export function parseLlmJson<T>(raw: string): T {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;

  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  const jsonSlice =
    firstBrace !== -1 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;

  return JSON.parse(jsonSlice) as T;
}
