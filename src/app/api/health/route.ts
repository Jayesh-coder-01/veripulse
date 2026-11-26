import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    ok: true,
    providers: {
      groqServerKey: Boolean(process.env.GROQ_API_KEY?.trim()),
      tavily: Boolean(process.env.TAVILY_API_KEY?.trim()),
      googleFactCheck: Boolean(process.env.GOOGLE_FACT_CHECK_API_KEY?.trim()),
      freeBuiltIns: ["DuckDuckGo Web Search", "Wikipedia API", "arXiv API", "EXIF/Metadata Scanner"],
    },
  });
}
