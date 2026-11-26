"use client";

import {
  AlertOctagon,
  Cpu,
  ExternalLink,
  FileText,
  Link2,
  ShieldCheck,
  User,
} from "lucide-react";
import { useState } from "react";
import { AuthenticityBadge, VerdictBadge } from "@/components/VerdictBadge";
import type { AnalysisReport, SourceItem } from "@/types/factcheck";

const PROVIDER_LABELS: Record<SourceItem["provider"], string> = {
  duckduckgo: "Web",
  wikipedia: "Wikipedia",
  arxiv: "arXiv",
  google_fact_check: "Fact Check",
  tavily: "Tavily",
  primary_source: "Primary",
};

export function ReportPanel({
  report,
  onAskChatbot,
}: {
  report: AnalysisReport;
  onAskChatbot: (prompt: string) => void;
}) {
  const [showTranscript, setShowTranscript] = useState(false);
  const sourceMap = new Map(report.sources.map((s) => [s.id, s]));

  return (
    <div className="space-y-4">
      {/* Main Verdict Summary Card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="rounded bg-slate-100 px-2 py-0.5 font-mono uppercase text-slate-700">
                {report.inputMode}
              </span>
              {report.authorOrChannel && (
                <span className="inline-flex items-center gap-1">
                  <User className="h-3.5 w-3.5" />
                  {report.authorOrChannel}
                </span>
              )}
              {report.sourceUrl && (
                <a
                  href={report.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                >
                  <Link2 className="h-3.5 w-3.5" />
                  Original link
                </a>
              )}
            </div>
            <h2 className="text-lg font-semibold leading-snug text-slate-900">
              {report.title}
            </h2>
          </div>

          <div className="flex flex-col items-end gap-1.5">
            <VerdictBadge verdict={report.overallVerdict} size="lg" />
            <span className="font-mono text-xs text-slate-500">
              Confidence: {report.overallConfidence}%
            </span>
          </div>
        </div>

        <p className="mt-4 text-sm leading-relaxed text-slate-700">
          {report.executiveSummary}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              onAskChatbot(
                "Explain why this got this verdict and highlight the strongest primary sources."
              )
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
          >
            Ask chatbot to explain verdict
          </button>
          <button
            type="button"
            onClick={() =>
              onAskChatbot("What important context or nuance did the author leave out?")
            }
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100"
          >
            Check missing context
          </button>
        </div>
      </section>

      {/* Dual-Axis AI / Media Authenticity + Influencer Red Flags */}
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Cpu className="h-4 w-4 text-slate-600" />
              AI & Media Provenance Signal
            </div>
            <AuthenticityBadge authenticity={report.aiSignals.authenticity} />
          </div>

          <div className="mt-3">
            <div className="flex items-center justify-between text-xs text-slate-600">
              <span>Synthetic Signal Indicator</span>
              <span className="font-mono font-medium">
                {report.aiSignals.aiLikelihoodScore}/100
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-slate-700 transition-all"
                style={{ width: `${Math.min(100, Math.max(4, report.aiSignals.aiLikelihoodScore))}%` }}
              />
            </div>
          </div>

          {report.aiSignals.indicators.length > 0 && (
            <ul className="mt-3 space-y-1.5 text-xs text-slate-600">
              {report.aiSignals.indicators.map((ind, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                  <span>{ind}</span>
                </li>
              ))}
            </ul>
          )}

          {report.aiSignals.metadataSummary.length > 0 && (
            <div className="mt-3 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">
              <div className="font-medium text-slate-700">Technical Metadata</div>
              {report.aiSignals.metadataSummary.map((line, i) => (
                <div key={i} className="mt-0.5 truncate" title={line}>
                  {line}
                </div>
              ))}
            </div>
          )}

          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            {report.aiSignals.disclaimer}
          </p>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <AlertOctagon className="h-4 w-4 text-slate-600" />
            Influencer & Framing Signals
          </div>

          {report.influencerRedFlags.length > 0 ? (
            <ul className="mt-3 space-y-2 text-xs text-slate-700">
              {report.influencerRedFlags.map((flag, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 rounded-lg border border-amber-100 bg-amber-50/60 p-2.5"
                >
                  <span className="mt-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  <span>{flag}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-emerald-100 bg-emerald-50/60 p-3 text-xs text-emerald-800">
              <ShieldCheck className="h-4 w-4 shrink-0" />
              <span>
                No obvious sensationalist or clickbait framing tactics flagged in the analyzed excerpt.
              </span>
            </div>
          )}
        </section>
      </div>

      {/* Claim-by-Claim Breakdown */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Claim-by-Claim Verification ({report.claims.length})
        </h3>
        <div className="mt-3 space-y-3">
          {report.claims.map((item) => (
            <div
              key={item.id}
              className="rounded-lg border border-slate-200 bg-slate-50/50 p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex-1 text-sm font-medium text-slate-900">
                  {item.claim}
                </div>
                <div className="flex items-center gap-2">
                  <VerdictBadge verdict={item.verdict} size="sm" />
                  <span className="font-mono text-xs text-slate-500">
                    {item.confidence}%
                  </span>
                </div>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-700">
                {item.explanation}
              </p>

              {item.missingContext && (
                <p className="mt-2 rounded border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-xs text-amber-900">
                  <span className="font-semibold">Missing context: </span>
                  {item.missingContext}
                </p>
              )}

              {item.citationIds.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {item.citationIds.map((cid) => {
                    const src = sourceMap.get(cid);
                    if (!src) return null;
                    return (
                      <a
                        key={cid}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-0.5 text-[11px] font-medium text-blue-700 hover:border-blue-300 hover:bg-blue-50"
                      >
                        <span className="font-mono text-slate-500">[{cid}]</span>
                        <span className="max-w-[200px] truncate">{src.title}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" />
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Retrieved Sources */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Retrieved Evidence Sources ({report.sources.length})
          </h3>
          {report.extractedTextPreview && (
            <button
              type="button"
              onClick={() => setShowTranscript((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              <FileText className="h-3.5 w-3.5" />
              {showTranscript ? "Hide extracted text" : "View extracted text"}
            </button>
          )}
        </div>

        {showTranscript && (
          <div className="mt-3 max-h-60 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-700">
            {report.extractedTextPreview}
          </div>
        )}

        {report.sources.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            No external sources were retrieved for this query. Try asking the chatbot to search with alternate keywords.
          </p>
        ) : (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {report.sources.map((src) => (
              <a
                key={src.id}
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex flex-col justify-between rounded-lg border border-slate-200 p-3 transition hover:border-slate-300 hover:bg-slate-50"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-slate-500">
                      {src.id} · {PROVIDER_LABELS[src.provider]}
                    </span>
                    <ExternalLink className="h-3 w-3 text-slate-400 group-hover:text-slate-700" />
                  </div>
                  <div className="mt-1 line-clamp-2 text-xs font-medium text-slate-900 group-hover:text-blue-700">
                    {src.title}
                  </div>
                </div>
                <p className="mt-1.5 line-clamp-2 text-[11px] text-slate-600">
                  {src.snippet}
                </p>
              </a>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
