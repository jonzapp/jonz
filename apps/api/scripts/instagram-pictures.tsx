// Draws an Instagram post's pictures without the database or the network,
// with the same code as GET /api/instagram (lib/instagram/draw.tsx), so a
// draft can be looked at before it's saved or sent (docs/specs/instagram.md).
//
//   npm run instagram:pictures -w apps/api -- post.json out/
//
// post.json: { "article": { "slug": "...", "title": "..." }, "slides": [...] }
// as core's InstagramSlide has them. Writes out/1.jpg, out/2.jpg and so on.
// The phone pictures come from the site's own folder.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { InstagramSlide, instagramProblems } from "@app/core";
import * as React from "react";
import { z } from "zod";

import { drawInstagramPicture, phoneOf, phonePng } from "../lib/instagram/draw";

// Satori reads React from the global scope when it's run outside Next.
(globalThis as unknown as { React: typeof React }).React = React;

const Post = z.object({ article: z.object({ slug: z.string(), title: z.string() }), slides: z.array(InstagramSlide).min(2).max(10), caption: z.string().optional() });

async function main(file: string, out: string) {
  const post = Post.parse(JSON.parse(readFileSync(file, "utf8")));
  const problems = instagramProblems({ slides: post.slides, caption: post.caption ?? "" });
  if (problems.length) console.warn(`Not ready to save: ${problems.join(" ")}`);
  mkdirSync(out, { recursive: true });
  for (const [i, slide] of post.slides.entries()) {
    const named = phoneOf(slide);
    const phone = named ? await phonePng(readFileSync(join("..", "site", "public", "site-assets", "phones", `${named}.webp`))) : null;
    writeFileSync(join(out, `${i + 1}.jpg`), await drawInstagramPicture({ slides: post.slides, n: i + 1, article: post.article, phone }));
  }
  console.log(`Drew ${post.slides.length} pictures into ${out}.`);
}

const [file, out] = process.argv.slice(2);
if (!file || !out) {
  console.error("Usage: npm run instagram:pictures -w apps/api -- post.json out/");
  process.exit(1);
}
main(file, out);
