import { INSTAGRAM } from "@app/core";

import { postPicture } from "@/lib/instagram/picture";
import { error } from "@/lib/respond";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * GET /api/instagram/[postId]/[picture]: one of an Instagram post's
 * pictures as a JPEG (docs/specs/instagram.md), numbered from 1. Instagram
 * fetches each from here as the post goes out; anyone with the post's id
 * may see them. The post's address names its last change (?v=), so a
 * changed post's pictures have new addresses.
 */
export async function GET(request: Request, { params }: { params: Promise<{ postId: string; picture: string }> }) {
  const { postId, picture } = await params;
  const n = Number(picture);
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuid.test(postId) || !Number.isInteger(n) || n < 1 || n > INSTAGRAM.pictures.most) return error(request, 404, "There's no such picture.");
  try {
    const jpeg = await postPicture(createAdminClient(), { postId, n });
    if (!jpeg) return error(request, 404, "There's no such picture.");
    return new Response(new Uint8Array(jpeg), {
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(jpeg.length), "Cache-Control": "public, max-age=300, s-maxage=3600" },
    });
  } catch (e) {
    console.error("instagram picture", e);
    return error(request, 503, "This picture can't be drawn right now.");
  }
}
