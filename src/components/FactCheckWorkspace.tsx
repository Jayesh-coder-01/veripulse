"use client";

import {
  Globe,
  History,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  MessageSquare,
  SearchCheck,
  Shield,
  Type,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { ChatbotPanel, type ChatbotHandle } from "@/components/ChatbotPanel";
import { ReportPanel } from "@/components/ReportPanel";
import { VerdictBadge } from "@/components/VerdictBadge";
import type { AnalysisReport, InputMode } from "@/types/factcheck";

const HISTORY_STORAGE_KEY = "veripulse_report_history_v1";
const GROQ_KEY_STORAGE_KEY = "veripulse_groq_api_key_v1";
const LOCAL_STORAGE_EVENT = "veripulse_storage_update";

function subscribeToLocalStorage(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(LOCAL_STORAGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(LOCAL_STORAGE_EVENT, callback);
  };
}

function useLocalStorageString(key: string): string {
  return useSyncExternalStore(
    subscribeToLocalStorage,
    () => {
      try {
        return localStorage.getItem(key) || "";
      } catch {
        return "";
      }
    },
    () => ""
  );
}

const SAMPLE_CLAIMS: Array<{ label: string; mode: InputMode; value: string }> = [
  {
    label: "Viral AI Claim",
    mode: "text",
    value:
      "An influencer on X claimed that OpenAI secretly trained GPT-5 exclusively on synthetic data and shut down all human evaluations in 2024.",
  },
  {
    label: "Tech Hype Check",
    mode: "text",
    value:
      "A popular tech influencer says Meta's Llama 3.3 70B model runs locally on any smartphone with 4GB RAM at 100 tokens per second.",
  },
];

interface HealthInfo {
  providers: {
    groqServerKey: boolean;
    tavily: boolean;
    googleFactCheck: boolean;
  };
}

export function FactCheckWorkspace() {
  const [mode, setMode] = useState<InputMode>("text");
  const [textInput, setTextInput] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [loadingStage, setLoadingStage] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const [report, setReport] = useState<AnalysisReport | null>(null);
  const chatbotRef = useRef<ChatbotHandle>(null);

  const [showSettings, setShowSettings] = useState(false);
  const groqApiKey = useLocalStorageString(GROQ_KEY_STORAGE_KEY);
  const historyRaw = useLocalStorageString(HISTORY_STORAGE_KEY);
  const history = useMemo<AnalysisReport[]>(() => {
    if (!historyRaw) return [];
    try {
      return JSON.parse(historyRaw) as AnalysisReport[];
    } catch {
      return [];
    }
  }, [historyRaw]);

  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [mobileTab, setMobileTab] = useState<"verify" | "chat">("verify");

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: HealthInfo) => setHealth(d))
      .catch(() => null);
  }, []);

  function saveGroqKey(nextKey: string) {
    try {
      if (nextKey.trim()) {
        localStorage.setItem(GROQ_KEY_STORAGE_KEY, nextKey.trim());
      } else {
        localStorage.removeItem(GROQ_KEY_STORAGE_KEY);
      }
      window.dispatchEvent(new Event(LOCAL_STORAGE_EVENT));
    } catch {
      // Ignore
    }
  }

  function pushToHistory(newReport: AnalysisReport) {
    const updated = [newReport, ...history.filter((r) => r.id !== newReport.id)].slice(
      0,
      8
    );
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
      window.dispatchEvent(new Event(LOCAL_STORAGE_EVENT));
    } catch {
      // Ignore quota errors
    }
  }

  async function handleAnalyze(overrideMode?: InputMode, overrideValue?: string) {
    const activeMode = overrideMode ?? mode;
    const activeValue = overrideValue ?? textInput;

    if (activeMode === "media" && !selectedFile) {
      setErrorMsg("Please select an image screenshot (PNG, JPG, WebP, or GIF).");
      return;
    }
    if (activeMode !== "media" && !activeValue.trim()) {
      setErrorMsg("Please enter a claim or article URL to verify.");
      return;
    }

    setErrorMsg("");
    setIsAnalyzing(true);
    setLoadingStage(
      activeMode === "url"
        ? "Reading article content & extracting claims..."
        : activeMode === "media"
        ? "Inspecting image metadata & running provenance checks..."
        : "Extracting atomic claims & querying free evidence sources..."
    );

    const stageTimer = setTimeout(() => {
      setLoadingStage("Cross-examining claims against Wikipedia, arXiv, and live web sources...");
    }, 3200);

    try {
      const headers: Record<string, string> = {};
      if (groqApiKey.trim()) {
        headers["x-groq-api-key"] = groqApiKey.trim();
      }

      let res: Response;
      if (activeMode === "media" && selectedFile) {
        const formData = new FormData();
        formData.append("file", selectedFile);
        res = await fetch("/api/analyze", {
          method: "POST",
          headers,
          body: formData,
        });
      } else {
        headers["Content-Type"] = "application/json";
        res = await fetch("/api/analyze", {
          method: "POST",
          headers,
          body: JSON.stringify({
            mode: activeMode,
            input: activeValue.trim(),
          }),
        });
      }

      const data = (await res.json()) as { report?: AnalysisReport; error?: string };
      if (!res.ok || !data.report) {
        throw new Error(data.error || `Verification failed (HTTP ${res.status}).`);
      }

      setReport(data.report);
      pushToHistory(data.report);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Verification failed.";
      setErrorMsg(msg);
      if (msg.includes("GROQ_API_KEY")) {
        setShowSettings(true);
      }
    } finally {
      clearTimeout(stageTimer);
      setIsAnalyzing(false);
      setLoadingStage("");
    }
  }

  const groqReady = Boolean(health?.providers.groqServerKey || groqApiKey.trim());

  return (
    <div className="min-h-screen">
      {/* Top Bar */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900">
                VeriPulse AI
              </h1>
              <p className="text-xs text-slate-500">
                AI News, Influencer Fact-Checker & Integrated Chatbot
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                groqReady
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  groqReady ? "bg-emerald-500" : "bg-amber-500"
                }`}
              />
              {groqReady ? "Groq Ready" : "Groq Key Needed"}
            </span>

            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
            >
              <KeyRound className="h-3.5 w-3.5" />
              API Key Settings
            </button>
          </div>
        </div>

        {/* Optional Groq Key Drawer */}
        {showSettings && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-3 sm:px-6">
            <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-slate-600">
                <span className="font-semibold text-slate-900">
                  Free Groq API Key:
                </span>{" "}
                Set <code className="rounded bg-slate-200 px-1">GROQ_API_KEY</code> in
                Vercel / <code className="rounded bg-slate-200 px-1">.env.local</code>,
                or paste your free key from{" "}
                <a
                  href="https://console.groq.com/keys"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-blue-700 underline"
                >
                  console.groq.com
                </a>{" "}
                here for browser-only testing.
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="password"
                  value={groqApiKey}
                  onChange={(e) => saveGroqKey(e.target.value)}
                  placeholder="gsk_..."
                  className="w-64 rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Mobile Tab Switcher */}
      <div className="border-b border-slate-200 bg-white px-4 py-2 lg:hidden">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setMobileTab("verify")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold ${
              mobileTab === "verify"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            <SearchCheck className="h-3.5 w-3.5" />
            Fact-Checker
          </button>
          <button
            type="button"
            onClick={() => setMobileTab("chat")}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold ${
              mobileTab === "chat"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-700"
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            Chatbot
          </button>
        </div>
      </div>

      {/* Main Split Grid */}
      <main className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-12">
        {/* Left Column: Input + Report */}
        <div
          className={`space-y-5 lg:col-span-7 ${
            mobileTab === "chat" ? "hidden lg:block" : "block"
          }`}
        >
          {/* Input Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap gap-1.5 border-b border-slate-100 pb-3">
              {(
                [
                  { id: "text", label: "Claim / Text", icon: Type },
                  { id: "url", label: "News / Blog URL", icon: Globe },
                  { id: "media", label: "Screenshot / Image", icon: ImageIcon },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = mode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setMode(tab.id);
                      setErrorMsg("");
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleAnalyze();
              }}
              className="mt-4 space-y-3"
            >
              {mode === "text" && (
                <textarea
                  rows={4}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="Paste an AI news headline, viral tweet, or influencer statement to verify..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                />
              )}

              {mode === "url" && (
                <input
                  type="url"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="https://example.com/ai-news-article..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
                />
              )}

              {mode === "media" && (
                <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center transition hover:border-slate-400 hover:bg-slate-100">
                  <Upload className="h-6 w-6 text-slate-500" />
                  <span className="mt-2 text-xs font-semibold text-slate-800">
                    {selectedFile
                      ? `${selectedFile.name} (${(selectedFile.size / 1024).toFixed(0)} KB)`
                      : "Upload screenshot or image (PNG/JPG/WebP/GIF, max 4.2 MB)"}
                  </span>
                  <span className="mt-1 text-[11px] text-slate-500">
                    Scans EXIF/XMP/C2PA AI tags and extracts visible text when vision is enabled.
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  />
                </label>
              )}

              {errorMsg && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {errorMsg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500">Try sample:</span>
                  {SAMPLE_CLAIMS.map((sample, i) => (
                    <button
                      key={i}
                      type="button"
                      disabled={isAnalyzing}
                      onClick={() => {
                        setMode(sample.mode);
                        setTextInput(sample.value);
                        void handleAnalyze(sample.mode, sample.value);
                      }}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>

                <button
                  type="submit"
                  disabled={isAnalyzing}
                  className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isAnalyzing ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Verifying...
                    </>
                  ) : (
                    <>
                      <SearchCheck className="h-4 w-4" />
                      Verify Truth & AI Signals
                    </>
                  )}
                </button>
              </div>
            </form>

            {isAnalyzing && loadingStage && (
              <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-slate-900" />
                <span>{loadingStage}</span>
              </div>
            )}
          </section>

          {/* Active Report */}
          {report ? (
            <ReportPanel
              report={report}
              onAskChatbot={(prompt) => {
                setMobileTab("chat");
                chatbotRef.current?.ask(prompt);
              }}
            />
          ) : (
            <section className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-xs">
              <h2 className="text-sm font-semibold text-slate-900">
                Ready to fact-check AI news or influencer statements
              </h2>
              <p className="mx-auto mt-1.5 max-w-lg text-xs leading-relaxed text-slate-500">
                Submit a claim, article link, or screenshot above. VeriPulse separates
                factual accuracy from AI-generated media signals and backs every verdict
                with clickable primary sources.
              </p>
            </section>
          )}

          {/* Local History */}
          {history.length > 0 && (
            <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <History className="h-3.5 w-3.5" />
                Recent Checks (Saved Locally)
              </div>
              <div className="mt-2.5 space-y-2">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setReport(item)}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition ${
                      report?.id === item.id
                        ? "border-slate-400 bg-slate-50"
                        : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-slate-900">
                        {item.title}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {item.inputMode.toUpperCase()} ·{" "}
                        {new Date(item.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <VerdictBadge verdict={item.overallVerdict} size="sm" />
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Right Column: Integrated Streaming Chatbot */}
        <div
          className={`lg:col-span-5 ${
            mobileTab === "verify" ? "hidden lg:block" : "block"
          }`}
        >
          <ChatbotPanel
            ref={chatbotRef}
            report={report}
            groqApiKey={groqApiKey}
          />
        </div>
      </main>
    </div>
  );
}
