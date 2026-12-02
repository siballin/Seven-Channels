// TMDB proxy for Seven Channels (Supabase Edge Function).
// The browser calls  <project>/functions/v1/tmdb?path=movie/496243&append_to_response=credits
// and this function adds the TMDB read token, which lives only in the function's secrets (TMDB_TOKEN).
// Only read-only movie and person endpoints are forwarded, only to the site's own origins.
//
// Deploy:  supabase secrets set TMDB_TOKEN=<your TMDB API Read Access Token>
//          supabase functions deploy tmdb --no-verify-jwt
// Optional: supabase secrets set TMDB_ALLOWED_ORIGINS=https://you.github.io,http://localhost:8765

const ALLOWED_PATHS = [
  /^configuration(\/(countries|languages))?$/,
  /^genre\/(movie|tv)\/list$/,
  /^watch\/providers\/(movie|tv)$/,
  /^search\/(multi|movie|tv|person|collection)$/,
  /^discover\/(movie|tv)$/,
  /^trending\/(movie|tv|person)\/(day|week)$/,
  /^tv\/(popular|top_rated|on_the_air|airing_today)$/,
  /^tv\/\d{1,9}(\/(aggregate_credits|credits|videos|images|similar|recommendations|content_ratings|watch\/providers|external_ids))?$/,
  /^tv\/\d{1,9}\/season\/\d{1,3}$/,
  /^movie\/(popular|top_rated|upcoming|now_playing)$/,
  /^movie\/\d{1,9}(\/(credits|videos|images|similar|recommendations|release_dates|watch\/providers|keywords|external_ids))?$/,
  /^person\/popular$/,
  /^person\/\d{1,9}(\/(movie_credits|tv_credits|combined_credits|images|external_ids))?$/,
  /^collection\/\d{1,9}$/,
  /^find\/tt\d{5,10}$/,
];
const ALLOWED_PARAMS = new Set([
  "append_to_response", "language", "region", "page", "query", "year", "primary_release_year", "include_adult", "include_image_language",
  "sort_by", "with_genres", "without_genres", "primary_release_date.gte", "primary_release_date.lte", "first_air_date.gte", "first_air_date.lte", "first_air_date_year", "release_date.gte", "release_date.lte",
  "with_origin_country", "with_original_language", "with_runtime.gte", "with_runtime.lte", "vote_average.gte", "vote_average.lte",
  "vote_count.gte", "vote_count.lte", "with_cast", "with_crew", "with_people", "with_companies", "with_keywords", "with_watch_providers",
  "watch_region", "with_watch_monetization_types", "with_release_type", "external_source",
]);
const DEFAULT_ORIGINS = ["https://siballin.github.io", "https://raw.githack.com", "http://localhost:8765"];

function cors(origin: string | null) {
  const allowed = (Deno.env.get("TMDB_ALLOWED_ORIGINS") || "").split(",").map((item) => item.trim()).filter(Boolean);
  const origins = allowed.length ? allowed : DEFAULT_ORIGINS;
  const headers: Record<string, string> = { "Vary": "Origin", "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info" };
  if (origin && origins.includes(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return { headers, allowed: Boolean(origin && origins.includes(origin)) };
}

Deno.serve(async (request) => {
  const { headers, allowed } = cors(request.headers.get("origin"));
  if (request.method === "OPTIONS") return new Response(null, { status: allowed ? 204 : 403, headers });
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers });
  if (!allowed) return new Response("Origin not allowed", { status: 403, headers });
  const token = Deno.env.get("TMDB_TOKEN");
  if (!token) return new Response(JSON.stringify({ error: "TMDB_TOKEN isn't set" }), { status: 503, headers: { ...headers, "Content-Type": "application/json" } });
  const url = new URL(request.url);
  const path = (url.searchParams.get("path") || "").replace(/^\/+/, "");
  if (!ALLOWED_PATHS.some((pattern) => pattern.test(path))) return new Response("Path not allowed", { status: 400, headers });
  const upstream = new URL(`https://api.themoviedb.org/3/${path}`);
  for (const [key, value] of url.searchParams) if (key !== "path" && ALLOWED_PARAMS.has(key)) upstream.searchParams.set(key, value.slice(0, 300));
  const response = await fetch(upstream, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } });
  const body = await response.text();
  // Short shared caching: search for 10 minutes, everything else for 6 hours (well within TMDB's 6-month limit).
  const maxAge = path.startsWith("search/") ? 600 : 21600;
  return new Response(body, { status: response.status, headers: { ...headers, "Content-Type": "application/json",
    "Cache-Control": response.ok ? `public, max-age=${maxAge}` : "no-store" } });
});
