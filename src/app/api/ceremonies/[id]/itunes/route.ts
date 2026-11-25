import { ok, fromError } from "@/lib/api-response";
import { searchItunesWithPreview, itunesCountry } from "@/lib/anisong/itunes/api";
import { textInput } from "@/lib/anisong/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const query = textInput(url.searchParams.get("q"), "搜索关键词", 100, true);
    const country = itunesCountry(url.searchParams.get("country") || "JP");
    const songs = await searchItunesWithPreview(query, country);
    return ok({ songs }, { headers: { "Cache-Control": "public, max-age=300" } });
  } catch (error) {
    return fromError(error);
  }
}
