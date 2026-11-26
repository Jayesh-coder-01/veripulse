import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  extractFromArticleUrl,
  extractFromMediaFile,
} from "@/lib/extractors";
import { truncateText } from "@/lib/security";
import { runVerificationPipeline } from "@/lib/verifier";
import type { ExtractedContent } from "@/types/factcheck";

export const maxDuration = 60;

const JsonBodySchema = z.object({
  mode: z.enum(["text", "url"]),
  input: z.string().min(3, "Please enter a claim or article URL."),
});

export async function POST(request: NextRequest) {
  try {
    const groqKeyHeader = request.headers.get("x-groq-api-key");
    const contentType = request.headers.get("content-type") || "";
    let extracted: ExtractedContent;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json(
          { error: "Please attach an image screenshot." },
          { status: 400 }
        );
      }
      if (file.size > 4.2 * 1024 * 1024) {
        return NextResponse.json(
          {
            error:
              "Image exceeds 4.2 MB (Vercel free-tier upload limit). Compress the image and try again.",
          },
          { status: 413 }
        );
      }
      extracted = await extractFromMediaFile(file, groqKeyHeader);
    } else {
      const json = await request.json();
      const parsed = JsonBodySchema.safeParse(json);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message || "Invalid request payload." },
          { status: 400 }
        );
      }

      const { mode, input } = parsed.data;
      if (mode === "text") {
        extracted = {
          mode: "text",
          title: truncateText(input, 90),
          rawText: truncateText(input, 10000),
        };
      } else {
        extracted = await extractFromArticleUrl(input);
      }
    }

    const report = await runVerificationPipeline(extracted, groqKeyHeader);
    return NextResponse.json({ report });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "An unexpected error occurred during verification.";
    const status = message.includes("Missing GROQ_API_KEY") ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
