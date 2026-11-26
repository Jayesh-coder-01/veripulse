export type InputMode = "text" | "url" | "media";

export type FactualVerdict =
  | "True"
  | "Mostly True"
  | "Misleading"
  | "False"
  | "Unverifiable";

export type MediaAuthenticity =
  | "Likely Authentic"
  | "AI-Assisted / Edited"
  | "Likely AI-Generated"
  | "No Provenance Data";

export interface SourceItem {
  id: string;
  title: string;
  url: string;
  snippet: string;
  provider:
    | "duckduckgo"
    | "wikipedia"
    | "arxiv"
    | "google_fact_check"
    | "tavily"
    | "primary_source";
  publishedAt?: string;
}

export interface ClaimVerification {
  id: string;
  claim: string;
  verdict: FactualVerdict;
  confidence: number; // 0 to 100
  explanation: string;
  missingContext?: string;
  citationIds: string[];
}

export interface AiSignalAssessment {
  authenticity: MediaAuthenticity;
  aiLikelihoodScore: number; // 0 to 100 probabilistic indicator
  indicators: string[];
  metadataSummary: string[];
  disclaimer: string;
}

export interface ExtractedContent {
  mode: InputMode;
  title?: string;
  authorOrChannel?: string;
  sourceUrl?: string;
  publishedAt?: string;
  rawText: string;
  mediaMetadata?: string[];
  imageVisualSummary?: string;
}

export interface AnalysisReport {
  id: string;
  createdAt: string;
  inputMode: InputMode;
  inputPreview: string;
  title: string;
  authorOrChannel?: string;
  sourceUrl?: string;
  overallVerdict: FactualVerdict;
  overallConfidence: number;
  executiveSummary: string;
  influencerRedFlags: string[];
  aiSignals: AiSignalAssessment;
  claims: ClaimVerification[];
  sources: SourceItem[];
  extractedTextPreview: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: SourceItem[];
  toolStatus?: string;
  createdAt: string;
}
