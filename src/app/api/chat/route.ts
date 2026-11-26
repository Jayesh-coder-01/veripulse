import { NextRequest } from "next/server";
import type { ChatCompletionMessageParam, ChatCompletionTool } from "groq-sdk/resources/chat/completions";
import { createGroqClient, GROQ_MODELS } from "@/lib/groq";
import { searchEvidenceForQueries } from "@/lib/search";
import { truncateText } from "@/lib/security";
import type { AnalysisReport, SourceItem } from "@/types/factcheck";

export const maxDuration = 60;

interface IncomingChatRequest {
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  report?: AnalysisReport | null;
}

const CHAT_TOOLS: ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "search_live_evidence",
      description:
        "Search the live web, Wikipedia, arXiv, and fact-checking databases for current facts, official announcements, or influencer claims.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Concise 3-9 word search query to verify a fact or claim.",
          },
        },
        required: ["query"],
      },
    },
  },
];

function buildSystemPrompt(report?: AnalysisReport | null): string {
  const today = new Date().toISOString().slice(0, 10);
  const base = `You are VeriPulse Assistant, an objective fact-checking and AI-news verification chatbot. Today's date is ${today}.
Rules:
- Be concise, analytical, and cite sources using markdown links [Source Title](https://...) whenever citing retrieved evidence.
- Never fabricate URLs or claim a source says something it did not.
- When the user asks about a new claim, breaking AI news, or something not answered in the current report, call the search_live_evidence tool first.
- Clearly separate factual truth from whether media looks AI-generated.`;

  if (!report) {
    return `${base}\n\nNo scan report is currently loaded. Use search_live_evidence when the user asks to verify any claim, news item, or influencer statement.`;
  }

  const reportSummary = `
ACTIVE FACT-CHECK REPORT:
- Title: ${report.title}
- Author/Channel: ${report.authorOrChannel || "Unknown"}
- URL: ${report.sourceUrl || "N/A"}
- Overall Verdict: ${report.overallVerdict} (${report.overallConfidence}% confidence)
- Executive Summary: ${report.executiveSummary}
- AI/Media Signal: ${report.aiSignals.authenticity} (${report.aiSignals.aiLikelihoodScore}/100) — ${report.aiSignals.indicators.join("; ")}
- Influencer Red Flags: ${report.influencerRedFlags.join("; ") || "None flagged"}
- Claims Checked:
${report.claims
  .map(
    (c) =>
      `  * ${c.claim} -> ${c.verdict} (${c.confidence}%): ${c.explanation} [Sources: ${c.citationIds.join(", ") || "None"}]`
  )
  .join("\n")}
- Retrieved Sources:
${report.sources.map((s) => `  [${s.id}] ${s.title} (${s.url}) — ${s.snippet}`).join("\n")}
- Excerpt: ${truncateText(report.extractedTextPreview, 1500)}`;

  return `${base}\n${reportSummary}`;
}

export async function POST(request: NextRequest) {
  const encoder = new TextEncoder();

  try {
    const groqKeyHeader = request.headers.get("x-groq-api-key");
    const groq = createGroqClient(groqKeyHeader);
    const body = (await request.json()) as IncomingChatRequest;

    const userHistory = (body.messages || [])
      .slice(-12)
      .map((m) => ({ role: m.role, content: m.content }));

    if (userHistory.length === 0) {
      return new Response(JSON.stringify({ error: "No chat messages provided." }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const stream = new ReadableStream({
      async start(controller) {
        const sendEvent = (payload: unknown) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        };

        try {
          const messages: ChatCompletionMessageParam[] = [
            { role: "system", content: buildSystemPrompt(body.report) },
            ...userHistory,
          ];

          let collectedSources: SourceItem[] = [];

          // Step 1: Allow tool call check (non-streaming first turn for clean tool execution)
          const firstPass = await groq.chat.completions.create({
            model: GROQ_MODELS.reasoning,
            temperature: 0.2,
            max_tokens: 1400,
            messages,
            tools: CHAT_TOOLS,
            tool_choice: "auto",
          });

          const firstChoice = firstPass.choices[0]?.message;

          if (firstChoice?.tool_calls && firstChoice.tool_calls.length > 0) {
            messages.push({
              role: "assistant",
              content: firstChoice.content || "",
              tool_calls: firstChoice.tool_calls,
            });

            for (const toolCall of firstChoice.tool_calls) {
              if (toolCall.function.name === "search_live_evidence") {
                let query = "";
                try {
                  const args = JSON.parse(toolCall.function.arguments || "{}") as {
                    query?: string;
                  };
                  query = args.query || "";
                } catch {
                  query = "";
                }

                sendEvent({
                  type: "status",
                  text: `Searching live sources for "${truncateText(query, 60)}"...`,
                });

                const results = query ? await searchEvidenceForQueries([query]) : [];
                collectedSources = [...collectedSources, ...results];

                if (results.length > 0) {
                  sendEvent({ type: "sources", sources: results });
                }

                const toolOutput =
                  results.length > 0
                    ? results
                        .map(
                          (s) =>
                            `[${s.id}] ${s.title}\nURL: ${s.url}\nSnippet: ${s.snippet}`
                        )
                        .join("\n\n")
                    : "No external results found for this query.";

                messages.push({
                  role: "tool",
                  tool_call_id: toolCall.id,
                  content: toolOutput,
                });
              }
            }

            // Step 2: Stream final grounded response after tool results
            sendEvent({ type: "status", text: "" });
            const finalStream = await groq.chat.completions.create({
              model: GROQ_MODELS.reasoning,
              temperature: 0.2,
              max_tokens: 1500,
              messages,
              stream: true,
            });

            for await (const chunk of finalStream) {
              const delta = chunk.choices[0]?.delta?.content;
              if (delta) {
                sendEvent({ type: "delta", text: delta });
              }
            }
          } else {
            // Stream or emit directly if no tool call was needed
            const directText = firstChoice?.content || "";
            if (directText) {
              // Emit in small chunks for smooth typing feel
              const chunkSize = 24;
              for (let i = 0; i < directText.length; i += chunkSize) {
                sendEvent({
                  type: "delta",
                  text: directText.slice(i, i + chunkSize),
                });
              }
            }
          }

          sendEvent({ type: "done", sources: collectedSources });
        } catch (err) {
          const message =
            err instanceof Error ? err.message : "Failed to generate chatbot response.";
          sendEvent({ type: "error", error: message });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid chat request.";
    const status = message.includes("Missing GROQ_API_KEY") ? 401 : 400;
    return new Response(JSON.stringify({ error: message }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }
}
