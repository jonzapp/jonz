import { authorizationServer } from "@/lib/mcp/oauth";

/**
 * How an MCP client signs in for /mcp (RFC 8414): Supabase's sign-in and
 * token endpoints, with registration at api.jonz.app/oauth/register, so
 * Supabase's own open registration can stay off.
 */
export const dynamic = "force-dynamic";

export function GET() {
  const supabase = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  return Response.json(authorizationServer(process.env.API_ORIGIN ?? "https://api.jonz.app", supabase), {
    headers: { "access-control-allow-origin": "*", "cache-control": "public, max-age=3600" },
  });
}
