import { answerRegistration } from "@/lib/mcp/register";

/**
 * POST /oauth/register: an MCP client registers itself (RFC 7591), checked
 * here and made with the service role (lib/mcp/oauth.ts), in place of
 * Supabase's open registration.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function POST(request: Request) {
  return answerRegistration(request);
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: REGISTER_CORS });
}

const REGISTER_CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "Content-Type",
};
