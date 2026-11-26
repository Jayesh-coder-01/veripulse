# VeriPulse AI — Free AI News & Influencer Fact-Checker

A 100% free, single-repo Next.js web application deployable directly on **Vercel (Hobby Free Tier)** and powered by **Groq API** (`openai/gpt-oss-120b` and vision models when enabled).

## Features
- **Claim / News URL Fact-Checking**: Scrapes articles cleanly (`@mozilla/readability`), extracts atomic claims, and cross-checks them against free web search (DuckDuckGo), Wikipedia, and arXiv (plus optional free Tavily & Google Fact Check APIs).
- **Screenshot / Image Analysis**: Inspects EXIF/XMP/AI-software tags (`exifr`) and Groq Vision OCR (when a vision model is enabled on your key) for social media screenshots.
- **Dual-Axis Reporting**: Separates **Factual Verdict** (`True`, `Mostly True`, `Misleading`, `False`, `Unverifiable`) from **AI / Media Provenance Signals** (`Likely Authentic`, `AI-Assisted / Edited`, `Likely AI-Generated`, `No Provenance Data`).
- **Integrated Streaming Chatbot**: Grounded in the active report with live `search_live_evidence` tool-calling and clickable citations.

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and add your free Groq API key from [console.groq.com](https://console.groq.com/keys):
   ```bash
   cp .env.example .env.local
   ```
   *(Or enter your Groq API key directly in the in-app **API Key Settings** bar.)*
3. Start the development server:
   ```bash
   npm run dev
   ```

## Deploy to Vercel (Free Tier)

1. Push this repository to GitHub (or run `npx vercel` from this folder).
2. In your Vercel Project Settings → **Environment Variables**, add:
   - `GROQ_API_KEY` (Required, free at console.groq.com)
   - `TAVILY_API_KEY` (Optional, free 1,000 searches/month at tavily.com)
   - `GOOGLE_FACT_CHECK_API_KEY` (Optional, free Google Fact Check Tools API)
3. Deploy — Vercel automatically builds and hosts both the frontend and all `/api/*` serverless routes.
