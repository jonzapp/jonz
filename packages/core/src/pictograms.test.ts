import { describe, expect, it } from "vitest";

import { EFFORT_EXAMPLES } from "./article-diagrams";
import { SIGN_PICTURES } from "./article-signs";
import { effortPictureMarkup, pictogramSvg, signPictureMarkup, stepPictureMarkup } from "./pictograms";

const count = (markup: string, part: string) => markup.split(part).length - 1;

describe("the road-sign pictures", () => {
  it("draw every article's picture in the page's ink, some with its amber", () => {
    for (const picture of SIGN_PICTURES) {
      const markup = signPictureMarkup(picture);
      expect(markup, picture).toContain("currentColor");
      expect(markup, picture).not.toContain("<svg");
    }
  });

  it("stand as many housemates as asked, one when not", () => {
    const heads = (n?: number) => count(signPictureMarkup("people", n), "<circle");
    expect(heads()).toBe(1);
    expect(heads(3)).toBe(3);
    expect(heads(6)).toBe(6);
  });

  it("have one for each job in How much is a point, and each step picture", () => {
    for (const { picture } of EFFORT_EXAMPLES) expect(effortPictureMarkup(picture)).toContain("currentColor");
    for (const step of ["bin-full", "flag", "clock"] as const) expect(stepPictureMarkup(step).length).toBeGreaterThan(20);
  });
});

describe("pictogramSvg", () => {
  it("makes a whole SVG in real colours, with nothing left for a page to fill in", () => {
    const svg = pictogramSvg(signPictureMarkup("jar"), { ink: "#111111", amber: "#ffaa00" });
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">')).toBe(true);
    expect(svg.endsWith("</svg>")).toBe(true);
    expect(svg).not.toContain("currentColor");
    expect(svg).not.toContain("var(--amber)");
    expect(svg).toContain("#111111");
  });

  it("writes the amber in where a picture has it", () => {
    const amber = SIGN_PICTURES.map((p) => signPictureMarkup(p)).find((m) => m.includes("var(--amber)"));
    expect(amber).toBeDefined();
    expect(pictogramSvg(amber!, { ink: "#000", amber: "#fa0" })).toContain("#fa0");
  });

  it("leaves empty markup as an empty picture", () => {
    expect(pictogramSvg("", { ink: "#000", amber: "#fa0" })).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"></svg>');
  });
});
