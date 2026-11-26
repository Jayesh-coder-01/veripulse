import { parseHTML } from "linkedom";
import { truncateText } from "@/lib/security";
import type { SourceItem } from "@/types/factcheck";

type RawSource = Omit<SourceItem, "id">;

function decodeDuckDuckGoHref(href: string): string {
  try {
    if (href.startsWith("//")) {
      const parsed = new URL(`https:${href}`);
      const uddg = parsed.searchParams.get("uddg");
      if (uddg) return uddg;
    }
    if (href.startsWith("/l/?")) {
      const parsed = new URL(`https://duckduckgo.com${href}`);
      const uddg = parsed.searchParams.get("uddg");
      if (uddg) return uddg;
    }
    if (href.startsWith("http://") || href.startsWith("https://")) {
      return href;
    }
  } catch {
    // Fallback below
  }
  return "";
}

async function searchDuckDuckGo(query: string, limit = 4): Promise<RawSource[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html",
      },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];

    const html = await res.text();
    const { document } = parseHTML(html);
    const results: RawSource[] = [];

    const blocks = document.querySelectorAll(".result");
    for (const block of blocks) {
      if (results.length >= limit) break;
      const anchor = block.querySelector(".result__a");
      const snippetEl = block.querySelector(".result__snippet");
      const rawHref = anchor?.getAttribute("href") || "";
      const targetUrl = decodeDuckDuckGoHref(rawHref);
      const title = anchor?.textContent?.trim() || "";
      const snippet = snippetEl?.textContent?.trim() || "";

      if (targetUrl && title) {
        results.push({
          title: truncateText(title, 140),
          url: targetUrl,
          snippet: truncateText(snippet || title, 320),
          provider: "duckduckgo",
        });
      }
    }

    return results;
  } catch {
    return [];
  }
}

async function searchWikipedia(query: string, limit = 2): Promise<RawSource[]> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
      query
    )}&srlimit=${limit}&format=json&origin=*`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      query?: {
        search?: Array<{ title: string; snippet: string; timestamp?: string }>;
      };
    };

    return (data.query?.search || []).map((item) => ({
      title: `${item.title} — Wikipedia`,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(item.title.replace(/ /g, "_"))}`,
      snippet: truncateText(item.snippet.replace(/<[^>]+>/g, ""), 300),
      provider: "wikipedia" as const,
      publishedAt: item.timestamp,
    }));
  } catch {
    return [];
  }
}

async function searchArxiv(query: string, limit = 2): Promise<RawSource[]> {
  try {
    const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(
      query
    )}&start=0&max_results=${limit}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(5500) });
    if (!res.ok) return [];

    const xml = await res.text();
    const entries = [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];
    const results: RawSource[] = [];

    for (const entryMatch of entries) {
      const entry = entryMatch[1];
      const title = entry.match(/<title>([\s\S]*?)<\/title>/)?.[1]?.replace(/\s+/g, " ").trim();
      const idUrl = entry.match(/<id>([\s\S]*?)<\/id>/)?.[1]?.trim();
      const summary = entry
        .match(/<summary>([\s\S]*?)<\/summary>/)?.[1]
        ?.replace(/\s+/g, " ")
        .trim();
      const published = entry.match(/<published>([\s\S]*?)<\/published>/)?.[1]?.trim();

      if (title && idUrl) {
        results.push({
          title: truncateText(`[arXiv] ${title}`, 150),
          url: idUrl,
          snippet: truncateText(summary || title, 320),
          provider: "arxiv",
          publishedAt: published,
        });
      }
    }

    return results;
  } catch {
    return [];
  }
}

async function searchTavilyOptional(query: string, limit = 4): Promise<RawSource[]> {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  if (!apiKey) return [];

  try {
    const res = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        api_key: apiKey,
        query,
        search_depth: "basic",
        max_results: limit,
      }),
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      results?: Array<{ title: string; url: string; content: string }>;
    };

    return (data.results || []).map((r) => ({
      title: truncateText(r.title, 150),
      url: r.url,
      snippet: truncateText(r.content, 350),
      provider: "tavily" as const,
    }));
  } catch {
    return [];
  }
}

async function searchGoogleFactCheckOptional(query: string, limit = 3): Promise<RawSource[]> {
  const apiKey = process.env.GOOGLE_FACT_CHECK_API_KEY?.trim();
  if (!apiKey) return [];

  try {
    const url = `https://factchecktools.googleapis.com/v1alpha1/claims:search?query=${encodeURIComponent(
      query
    )}&pageSize=${limit}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      claims?: Array<{
        text?: string;
        claimant?: string;
        claimReview?: Array<{
          publisher?: { name?: string };
          url?: string;
          title?: string;
          textualRating?: string;
          reviewDate?: string;
        }>;
      }>;
    };

    const results: RawSource[] = [];
    for (const c of data.claims || []) {
      const review = c.claimReview?.[0];
      if (!review?.url) continue;
      results.push({
        title: truncateText(
          `[Fact Check: ${review.textualRating || "Reviewed"}] ${review.title || c.text || "Claim Review"}`,
          160
        ),
        url: review.url,
        snippet: truncateText(
          `Claim: "${c.text || ""}" — Rated "${review.textualRating || "Unknown"}" by ${
            review.publisher?.name || "Fact Checker"
          }.`,
          340
        ),
        provider: "google_fact_check",
        publishedAt: review.reviewDate,
      });
    }
    return results;
  } catch {
    return [];
  }
}

function shouldQueryArxiv(query: string): boolean {
  return /\b(ai|llm|gpt|claude|gemini|llama|model|benchmark|paper|research|neural|study|arxiv|deepfake|agi|transformer|openai|anthropic|deepmind|meta)\b/i.test(
    query
  );
}

/**
 * Runs free multi-source search across web, fact-check databases, Wikipedia, and arXiv.
 */
export async function searchEvidenceForQueries(queries: string[]): Promise<SourceItem[]> {
  const uniqueQueries = [...new Set(queries.map((q) => q.trim()).filter(Boolean))].slice(0, 4);
  if (uniqueQueries.length === 0) return [];

  const batchPromises = uniqueQueries.map(async (q) => {
    const tasks: Array<Promise<RawSource[]>> = [
      searchTavilyOptional(q, 4),
      searchGoogleFactCheckOptional(q, 3),
      searchDuckDuckGo(q, 4),
      searchWikipedia(q, 2),
    ];
    if (shouldQueryArxiv(q)) {
      tasks.push(searchArxiv(q, 2));
    }
    const groups = await Promise.all(tasks);
    return groups.flat();
  });

  const allRaw = (await Promise.all(batchPromises)).flat();

  // Deduplicate by normalized URL
  const seenUrls = new Set<string>();
  const deduped: SourceItem[] = [];

  for (const item of allRaw) {
    const normalized = item.url.replace(/#.*$/, "").replace(/\/$/, "").toLowerCase();
    if (!normalized || seenUrls.has(normalized)) continue;
    seenUrls.add(normalized);
    deduped.push({
      id: `S${deduped.length + 1}`,
      ...item,
    });
    if (deduped.length >= 18) break;
  }

  return deduped;
}
