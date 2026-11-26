"use client";

import {
  Bot,
  ExternalLink,
  Loader2,
  MessageSquare,
  Send,
  Trash2,
} from "lucide-react";
import {
  forwardRef,
  Fragment,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { AnalysisReport, ChatMessage, SourceItem } from "@/types/factcheck";

export interface ChatbotHandle {
  ask: (prompt: string) => void;
}

/**
 * Renders plain text with safe clickable markdown links [Label](https://...) and **bold** spans.
 */
function FormattedAssistantText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-sm leading-relaxed">
      {lines.map((line, lineIdx) => {
        if (!line.trim()) return <div key={lineIdx} className="h-1" />;

        // Tokenize markdown links [text](url) and **bold**
        const tokenRegex = /(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*)/g;
        const parts = line.split(tokenRegex);

        return (
          <p key={lineIdx}>
            {parts.map((part, idx) => {
              const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
              if (linkMatch) {
                return (
                  <a
                    key={idx}
                    href={linkMatch[2]}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium text-blue-700 underline decoration-blue-300 underline-offset-2 hover:text-blue-900"
                  >
                    {linkMatch[1]}
                    <ExternalLink className="inline h-3 w-3" />
                  </a>
                );
              }
              const boldMatch = part.match(/^\*\*([^*]+)\*\*$/);
              if (boldMatch) {
                return (
                  <strong key={idx} className="font-semibold text-slate-900">
                    {boldMatch[1]}
                  </strong>
                );
              }
              return <Fragment key={idx}>{part}</Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
}

export const ChatbotPanel = forwardRef<
  ChatbotHandle,
  {
    report: AnalysisReport | null;
    groqApiKey: string;
  }
>(function ChatbotPanel({ report, groqApiKey }, ref) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [liveStatus, setLiveStatus] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, liveStatus]);

  async function sendMessage(textToSend: string) {
    const trimmed = textToSend.trim();
    if (!trimmed || isStreaming) return;

    setErrorMsg("");
    setLiveStatus("");
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: trimmed,
      createdAt: new Date().toISOString(),
    };

    const assistantId = crypto.randomUUID();
    const placeholderAssistant: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      sources: [],
      createdAt: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, placeholderAssistant]);
    setInput("");
    setIsStreaming(true);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (groqApiKey.trim()) {
        headers["x-groq-api-key"] = groqApiKey.trim();
      }

      const res = await fetch("/api/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          report,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `Chat failed (HTTP ${res.status}).`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const eventChunk of events) {
          const dataLine = eventChunk
            .split("\n")
            .find((line) => line.startsWith("data: "));
          if (!dataLine) continue;

          const payload = JSON.parse(dataLine.slice(6)) as {
            type: "status" | "delta" | "sources" | "done" | "error";
            text?: string;
            sources?: SourceItem[];
            error?: string;
          };

          if (payload.type === "status") {
            setLiveStatus(payload.text || "");
          } else if (payload.type === "delta" && payload.text) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, content: m.content + payload.text }
                  : m
              )
            );
          } else if (payload.type === "sources" && payload.sources) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, sources: [...(m.sources || []), ...payload.sources!] }
                  : m
              )
            );
          } else if (payload.type === "error") {
            throw new Error(payload.error || "Chatbot stream error.");
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to reach chatbot.";
      setErrorMsg(msg);
      setMessages((prev) => prev.filter((m) => m.id !== assistantId || m.content));
    } finally {
      setLiveStatus("");
      setIsStreaming(false);
    }
  }

  useImperativeHandle(ref, () => ({
    ask: (prompt: string) => {
      void sendMessage(prompt);
    },
  }));

  const suggestedPrompts = report
    ? [
        "Summarize the verdict in 3 bullet points",
        "Which primary sources support or refute this?",
        "Is this influencer exaggerating or omitting context?",
      ]
    : [
        "Did OpenAI or Anthropic release a new model this week?",
        "How can I tell if an AI benchmark post is cherry-picked?",
        "Verify a viral quote: 'AI will replace all coders by 2025'",
      ];

  return (
    <aside className="flex h-[680px] flex-col rounded-xl border border-slate-200 bg-white shadow-xs lg:sticky lg:top-6">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
            <Bot className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Fact-Check Assistant
            </div>
            <div className="max-w-[230px] truncate text-[11px] text-slate-500">
              {report
                ? `Grounded in: ${report.title}`
                : "Live web + arXiv + Wikipedia lookup"}
            </div>
          </div>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setMessages([])}
            title="Clear chat"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="flex h-full flex-col justify-center space-y-4 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-600">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div className="space-y-1 px-3">
              <p className="text-sm font-medium text-slate-900">
                Ask follow-up questions or test any claim
              </p>
              <p className="text-xs text-slate-500">
                Powered by Groq with live search across web, Wikipedia, and arXiv.
              </p>
            </div>
            <div className="space-y-2 px-2 text-left">
              {suggestedPrompts.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => void sendMessage(p)}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs text-slate-700 transition hover:border-slate-300 hover:bg-slate-100"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${
                m.role === "user" ? "items-end" : "items-start"
              }`}
            >
              <div
                className={`max-w-[92%] rounded-xl px-3.5 py-2.5 ${
                  m.role === "user"
                    ? "bg-slate-900 text-sm text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-800"
                }`}
              >
                {m.role === "user" ? (
                  <p className="text-sm whitespace-pre-wrap">{m.content}</p>
                ) : m.content ? (
                  <FormattedAssistantText text={m.content} />
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Thinking...
                  </span>
                )}

                {m.sources && m.sources.length > 0 && (
                  <div className="mt-2.5 border-t border-slate-200 pt-2">
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Live Sources Checked
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {m.sources.slice(0, 4).map((src, idx) => (
                        <a
                          key={`${src.id}-${idx}`}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-blue-700 hover:bg-blue-50"
                        >
                          <span className="max-w-[160px] truncate">{src.title}</span>
                          <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {liveStatus && (
          <div className="flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-xs text-blue-800">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{liveStatus}</span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="border-t border-slate-200 p-3"
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={2}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            placeholder="Ask a follow-up or paste a claim to check..."
            className="flex-1 resize-none rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={isStreaming || !input.trim()}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
            title="Send message"
          >
            {isStreaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </form>
    </aside>
  );
});
