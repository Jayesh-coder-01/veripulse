import { Readability } from "@mozilla/readability";
import exifr from "exifr";
import { parseHTML } from "linkedom";
import { createGroqClient, GROQ_MODELS } from "@/lib/groq";
import { truncateText, validatePublicHttpUrl } from "@/lib/security";
import type { ExtractedContent } from "@/types/factcheck";

const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

const AI_SOFTWARE_KEYWORDS = [
  "midjourney",
  "dall-e",
  "dalle",
  "stable diffusion",
  "automatic1111",
  "comfyui",
  "firefly",
  "ideogram",
  "flux",
  "leonardo",
  "runway",
  "sora",
  "kling",
  "c2pa",
  "generative",
  "ai generated",
];

export async function extractFromArticleUrl(rawUrl: string): Promise<ExtractedContent> {
  const safeUrl = validatePublicHttpUrl(rawUrl);

  const response = await fetch(safeUrl.toString(), {
    headers: FETCH_HEADERS,
    redirect: "follow",
    signal: AbortSignal.timeout(12000),
  });

  if (!response.ok) {
    throw new Error(
      `Could not fetch URL (HTTP ${response.status}). Try pasting the article text directly.`
    );
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
    const plainText = await response.text();
    if (!plainText.trim()) {
      throw new Error("The URL did not return readable HTML or text content.");
    }
    return {
      mode: "url",
      title: safeUrl.hostname,
      sourceUrl: safeUrl.toString(),
      rawText: truncateText(plainText, 12000),
    };
  }

  const html = await response.text();
  const { document } = parseHTML(html);

  const metaTitle =
    document.querySelector('meta[property="og:title"]')?.getAttribute("content") ||
    document.querySelector("title")?.textContent ||
    safeUrl.hostname;
  const metaAuthor =
    document.querySelector('meta[name="author"]')?.getAttribute("content") ||
    document.querySelector('meta[property="og:site_name"]')?.getAttribute("content") ||
    safeUrl.hostname;
  const publishedAt =
    document
      .querySelector('meta[property="article:published_time"]')
      ?.getAttribute("content") ||
    document.querySelector("time")?.getAttribute("datetime") ||
    undefined;

  const reader = new Readability(document as unknown as Document);
  const parsed = reader.parse();

  const textBody = parsed?.textContent?.trim() || document.body?.textContent?.trim() || "";
  if (textBody.length < 40) {
    throw new Error(
      "Could not extract enough readable text from this URL (it may block scrapers or require login). Try pasting the post/article text directly."
    );
  }

  return {
    mode: "url",
    title: truncateText(parsed?.title || metaTitle || safeUrl.hostname, 200),
    authorOrChannel: truncateText(parsed?.byline || parsed?.siteName || metaAuthor, 120),
    sourceUrl: safeUrl.toString(),
    publishedAt,
    rawText: truncateText(textBody, 12000),
  };
}

export async function extractFromMediaFile(
  file: File,
  groqApiKeyHeader?: string | null
): Promise<ExtractedContent> {
  const groq = createGroqClient(groqApiKeyHeader);
  const mime = file.type.toLowerCase();
  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (!mime.startsWith("image/") && !/\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
    throw new Error("Unsupported file type. Upload an image screenshot (PNG, JPG, WebP, or GIF).");
  }

  const metadataSummary: string[] = [
    `File: ${file.name} (${(file.size / 1024).toFixed(1)} KB, ${file.type || "image"})`,
  ];

  try {
    const exifData = (await exifr.parse(buffer, {
      xmp: true,
      iptc: true,
      exif: true,
    })) as Record<string, unknown> | undefined;

    if (exifData && Object.keys(exifData).length > 0) {
      const make = exifData.Make ? String(exifData.Make) : "";
      const model = exifData.Model ? String(exifData.Model) : "";
      const software = exifData.Software ? String(exifData.Software) : "";
      const creatorTool = exifData.CreatorTool ? String(exifData.CreatorTool) : "";
      const description = exifData.ImageDescription
        ? String(exifData.ImageDescription)
        : "";

      if (make || model) {
        metadataSummary.push(`Camera Metadata: ${[make, model].filter(Boolean).join(" ")}`);
      }
      if (software || creatorTool) {
        metadataSummary.push(
          `Software Tag: ${[software, creatorTool].filter(Boolean).join(" / ")}`
        );
      }
      if (description) {
        metadataSummary.push(`Embedded Description: ${truncateText(description, 160)}`);
      }

      const serialized = JSON.stringify(exifData).toLowerCase();
      const aiHits = AI_SOFTWARE_KEYWORDS.filter((kw) => serialized.includes(kw));
      if (aiHits.length > 0) {
        metadataSummary.push(`AI/Provenance Metadata Keywords Found: ${aiHits.join(", ")}`);
      }
    } else {
      metadataSummary.push(
        "No EXIF/XMP camera metadata present (common on social media screenshots and AI exports)."
      );
    }
  } catch {
    metadataSummary.push("Unable to parse EXIF metadata from this image format.");
  }

  // Check raw file header bytes for C2PA / JUMBF / Midjourney PNG text chunks
  const headerSample = buffer
    .subarray(0, Math.min(buffer.length, 65536))
    .toString("latin1")
    .toLowerCase();
  const rawHits = AI_SOFTWARE_KEYWORDS.filter((kw) => headerSample.includes(kw));
  if (rawHits.length > 0) {
    metadataSummary.push(`Binary Chunk Indicators: ${rawHits.join(", ")}`);
  }

  const base64Url = `data:${file.type || "image/png"};base64,${buffer.toString("base64")}`;

  let visionText = "";
  try {
    const modelList = await groq.models.list();
    const availableIds = new Set((modelList.data || []).map((m) => m.id));
    const visionModel = GROQ_MODELS.visionCandidates.find((id) =>
      availableIds.has(id)
    );

    if (visionModel) {
      const visionRes = await groq.chat.completions.create({
        model: visionModel,
        temperature: 0.1,
        max_tokens: 1200,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Inspect this screenshot or image carefully. 1) Transcribe ALL visible text, headlines, captions, influencer usernames, and statistics verbatim. 2) Describe what the image shows and note any visual signs of AI generation, edited UI, or out-of-context framing. Be concise and factual.",
              },
              {
                type: "image_url",
                image_url: { url: base64Url },
              },
            ],
          },
        ],
      });
      visionText = visionRes.choices[0]?.message?.content?.trim() || "";
    } else {
      metadataSummary.push(
        "Groq vision model is not enabled on this API key; ran local EXIF/XMP/C2PA metadata inspection only."
      );
    }
  } catch {
    metadataSummary.push(
      "Vision OCR unavailable for this image; ran local EXIF/XMP/C2PA metadata inspection."
    );
  }

  const rawText =
    visionText ||
    `Image file "${file.name}" metadata inspection:\n${metadataSummary.join("\n")}`;

  return {
    mode: "media",
    title: `Uploaded Image: ${file.name}`,
    rawText: truncateText(rawText, 12000),
    mediaMetadata: metadataSummary,
    imageVisualSummary: visionText || undefined,
  };
}
