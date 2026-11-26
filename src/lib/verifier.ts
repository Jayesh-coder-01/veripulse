import { z } from "zod";
import { createGroqClient, GROQ_MODELS, parseLlmJson } from "@/lib/groq";
import { searchEvidenceForQueries } from "@/lib/search";
import { truncateText } from "@/lib/security";
import type {
  AnalysisReport,
  ExtractedContent,
  FactualVerdict,
  MediaAuthenticity,
  SourceItem,
} from "@/types/factcheck";

const ExtractedClaimsSchema = z.object({
  title: z.string().optional(),
  claims: z
    .array(
      z.object({
        claim: z.string(),
        searchQuery: z.string(),
      })
    )
    .min(1)
    .max(5),
  broaderFallbackQuery: z.string().optional(),
});

const VerdictEnum = z.enum([
  "True",
  "Mostly True",
  "Misleading",
  "False",
  "Unverifiable",
]);

const AuthenticityEnum = z.enum([
  "Likely Authentic",
  "AI-Assisted / Edited",
  "Likely AI-Generated",
  "No Provenance Data",
]);

const AdjudicationSchema = z.object({
  overallVerdict: VerdictEnum,
  overallConfidence: z.number().min(0).max(100),
  executiveSummary: z.string(),
  influencerRedFlags: z.array(z.string()).default([]),
  aiSignals: z.object({
    authenticity: AuthenticityEnum,
    aiLikelihoodScore: z.number().min(0).max(100),
    indicators: z.array(z.string()).default([]),
  }),
  claims: z.array(
    z.object({
      claim: z.string(),
      verdict: VerdictEnum,
      confidence: z.number().min(0).max(100),
      explanation: z.string(),
      missingContext: z.string().nullable().optional(),
      citationIds: z.array(z.string()).default([]),
    })
  ),
});

export async function runVerificationPipeline(
  extracted: ExtractedContent,
  groqApiKeyHeader?: string | null
): Promise<AnalysisReport> {
  const groq = createGroqClient(groqApiKeyHeader);
  const currentDate = new Date().toISOString().slice(0, 10);

  // Step 1: Extract atomic verifiable claims + targeted web search queries
  const extractPrompt = `Today's date is ${currentDate}.
You are an investigative fact-checker specializing in AI news, viral tech claims, and social media influencer statements.
Analyze the content below and extract 1 to 5 specific, atomic, verifiable factual claims (skip pure opinions unless they imply a factual premise).
For each claim, write a crisp web search query (4-9 words) to verify it against primary sources, news, or arXiv papers.

Return ONLY valid JSON matching:
{
  "title": "Short descriptive title for this claim/post",
  "claims": [
    { "claim": "...", "searchQuery": "..." }
  ],
  "broaderFallbackQuery": "3-6 word fallback search query"
}

CONTENT METADATA:
Mode: ${extracted.mode}
Title: ${extracted.title || "Untitled"}
Author/Channel: ${extracted.authorOrChannel || "Unknown"}
Published: ${extracted.publishedAt || "Unknown"}
Media Metadata: ${(extracted.mediaMetadata || []).join(" | ") || "None"}

CONTENT:
${truncateText(extracted.rawText, 9000)}`;

  const extractionCompletion = await groq.chat.completions.create({
    model: GROQ_MODELS.reasoning,
    temperature: 0.1,
    max_tokens: 1200,
    response_format: { type: "json_object" },
    messages: [{ role: "user", content: extractPrompt }],
  });

  const extractionRaw = extractionCompletion.choices[0]?.message?.content || "{}";
  const parsedExtraction = ExtractedClaimsSchema.parse(parseLlmJson(extractionRaw));

  // Step 2: Parallel free evidence retrieval
  const queries = parsedExtraction.claims.map((c) => c.searchQuery);
  let sources: SourceItem[] = await searchEvidenceForQueries(queries);

  if (sources.length === 0 && parsedExtraction.broaderFallbackQuery) {
    sources = await searchEvidenceForQueries([parsedExtraction.broaderFallbackQuery]);
  }

  const validSourceIds = new Set(sources.map((s) => s.id));

  const evidenceBlock =
    sources.length > 0
      ? sources
          .map(
            (s) =>
              `[${s.id}] (${s.provider}) ${s.title}\nURL: ${s.url}\nSnippet: ${s.snippet}`
          )
          .join("\n\n")
      : "NO EXTERNAL SOURCES RETRIEVED. If you cannot verify a claim from retrieved evidence, mark it as Unverifiable and explain that no corroborating source was found.";

  // Step 3: Evidence Adjudication & AI/Influencer Red-Flag Assessment
  const adjudicatePrompt = `Today's date is ${currentDate}.
You are a rigorous, non-partisan fact-checker and media forensics analyst.
Cross-examine each extracted claim against the RETRIEVED EVIDENCE below.

STRICT RULES:
1. Only cite source IDs that actually appear in RETRIEVED EVIDENCE (e.g. ["S1", "S3"]). Never invent URLs or cite missing IDs.
2. Distinguish clearly between:
   - Factual Accuracy ("True", "Mostly True", "Misleading", "False", "Unverifiable")
   - Media/AI Authenticity ("Likely Authentic", "AI-Assisted / Edited", "Likely AI-Generated", "No Provenance Data") based ONLY on observed metadata/text/visual clues. Never claim 100% certainty of AI generation unless explicit AI software/C2PA provenance tags were detected.
3. Highlight common influencer/AI-news manipulation tactics in "influencerRedFlags" (e.g. cherry-picked benchmarks, sensationalized "AGI achieved" framing, missing release date/old clip recycled as new, no primary source linked, affiliate/hype motivation).
4. If RETRIEVED EVIDENCE is empty or inconclusive for a claim, set verdict to "Unverifiable" rather than guessing.

Return ONLY valid JSON matching:
{
  "overallVerdict": "True | Mostly True | Misleading | False | Unverifiable",
  "overallConfidence": 0-100,
  "executiveSummary": "2-4 sentence clear, neutral summary of what is true, false, or misleading.",
  "influencerRedFlags": ["..."],
  "aiSignals": {
    "authenticity": "Likely Authentic | AI-Assisted / Edited | Likely AI-Generated | No Provenance Data",
    "aiLikelihoodScore": 0-100,
    "indicators": ["Observed clues from metadata, writing style, or visual inspection"]
  },
  "claims": [
    {
      "claim": "...",
      "verdict": "True | Mostly True | Misleading | False | Unverifiable",
      "confidence": 0-100,
      "explanation": "Concise reasoning referencing [S1] etc.",
      "missingContext": "Optional nuance or null",
      "citationIds": ["S1"]
    }
  ]
}

SOURCE CONTENT METADATA:
Title: ${extracted.title || parsedExtraction.title || "Submitted Claim"}
Author/Channel: ${extracted.authorOrChannel || "Unknown"}
Published: ${extracted.publishedAt || "Unknown"}
Technical Media Metadata: ${(extracted.mediaMetadata || []).join(" | ") || "None (text/URL input)"}

EXTRACTED CLAIMS TO VERIFY:
${parsedExtraction.claims.map((c, idx) => `${idx + 1}. ${c.claim}`).join("\n")}

ORIGINAL CONTENT EXCERPT:
${truncateText(extracted.rawText, 4000)}

RETRIEVED EVIDENCE:
${evidenceBlock}`;

  const adjudicateCompletion = await groq.chat.completions.create({
    model: GROQ_MODELS.reasoning,
    temperature: 0.1,
    max_tokens: 2200,
    response_format: { type: "json_object" },
    messages: [{ role: "user", content: adjudicatePrompt }],
  });

  const adjRaw = adjudicateCompletion.choices[0]?.message?.content || "{}";
  const parsedAdj = AdjudicationSchema.parse(parseLlmJson(adjRaw));

  const claims = parsedAdj.claims.map((c, index) => ({
    id: `C${index + 1}`,
    claim: c.claim,
    verdict: c.verdict as FactualVerdict,
    confidence: Math.round(c.confidence),
    explanation: c.explanation,
    missingContext: c.missingContext || undefined,
    citationIds: c.citationIds.filter((id) => validSourceIds.has(id)),
  }));

  return {
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    inputMode: extracted.mode,
    inputPreview: truncateText(extracted.rawText, 240),
    title: extracted.title || parsedExtraction.title || "Fact-Check Report",
    authorOrChannel: extracted.authorOrChannel,
    sourceUrl: extracted.sourceUrl,
    overallVerdict: parsedAdj.overallVerdict as FactualVerdict,
    overallConfidence: Math.round(parsedAdj.overallConfidence),
    executiveSummary: parsedAdj.executiveSummary,
    influencerRedFlags: parsedAdj.influencerRedFlags,
    aiSignals: {
      authenticity: parsedAdj.aiSignals.authenticity as MediaAuthenticity,
      aiLikelihoodScore: Math.round(parsedAdj.aiSignals.aiLikelihoodScore),
      indicators: parsedAdj.aiSignals.indicators,
      metadataSummary: extracted.mediaMetadata || [],
      disclaimer:
        "AI/synthetic signals are probabilistic indicators based on metadata and observable patterns—not definitive proof on their own.",
    },
    claims,
    sources,
    extractedTextPreview: truncateText(extracted.rawText, 1600),
  };
}
