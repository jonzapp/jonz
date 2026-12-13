import { PICTURE_MOST } from "@app/core";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { fetchPicture, fitPicture, linkToFetch, onTheInternet } from "@/lib/picture-link";

// A site picture from a link (site_picture_from_link): which links Jonz will
// fetch, and how a picture is made to fit. Nothing here reaches the network:
// every link below is refused before anything is looked up.

const picture = (width: number, height: number, format: "jpeg" | "png" | "webp") =>
  sharp({ create: { width, height, channels: 3, background: { r: 245, g: 166, b: 35 } } })[format]().toBuffer();

describe("onTheInternet", () => {
  it("says yes to addresses on the open internet", () => {
    for (const address of ["8.8.8.8", "1.1.1.1", "151.101.1.69", "2606:4700:4700::1111", "2a00:1450:4009:81f::200e"]) expect(onTheInternet(address), address).toBe(true);
  });

  it("says no to this machine, private networks and the rest that isn't the internet", () => {
    const inside = [
      "127.0.0.1", "127.8.9.10", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1",
      "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1", "192.0.2.1",
      "::1", "::", "fe80::1", "fd00::1", "fc00::1", "ff02::1", "64:ff9b::a00:1",
      // IPv4 carried inside IPv6: the old compatible form, 6to4 and Teredo.
      "::a00:1", "::7f00:1", "2002:a00:1::1", "2002:7f00:1::", "2001:0:4136:e378:8000:63bf:3fff:fdd2",
    ];
    for (const address of inside) expect(onTheInternet(address), address).toBe(false);
  });

  it("checks IPv4 inside IPv6 as IPv4", () => {
    expect(onTheInternet("::ffff:127.0.0.1")).toBe(false);
    expect(onTheInternet("::ffff:a9fe:a9fe")).toBe(false); // 169.254.169.254, the cloud's own metadata
    expect(onTheInternet("::ffff:8.8.8.8")).toBe(true);
  });

  it("says no to what isn't an address", () => {
    expect(onTheInternet("jonz.app")).toBe(false);
    expect(onTheInternet("")).toBe(false);
  });
});

describe("linkToFetch", () => {
  it("takes an https link on the usual port", () => {
    expect(linkToFetch("https://example.com/a/picture.png?size=2").toString()).toBe("https://example.com/a/picture.png?size=2");
    expect(linkToFetch("https://example.com:443/p.jpg").hostname).toBe("example.com");
  });

  it("refuses anything else, before looking anything up", () => {
    const refused = [
      ["not a link", "That isn't a link."],
      ["http://example.com/p.png", "The link must start with https://."],
      ["file:///etc/passwd", "The link must start with https://."],
      ["ftp://example.com/p.png", "The link must start with https://."],
      ["https://user:secret@example.com/p.png", "The link can't have a name or password in it."],
      ["https://example.com:8443/p.png", "The link must use the usual https port."],
      ["https://127.0.0.1/p.png", "That link isn't on the internet."],
      ["https://[::1]/p.png", "That link isn't on the internet."],
      ["https://169.254.169.254/latest/meta-data", "That link isn't on the internet."],
      ["https://[::ffff:10.0.0.1]/p.png", "That link isn't on the internet."],
      ["https://localhost/p.png", "That link isn't on the internet."],
      ["https://intranet/p.png", "That link isn't on the internet."],
    ];
    for (const [link, message] of refused) expect(() => linkToFetch(link), link).toThrow(message);
  });

  it("is what fetchPicture checks first", async () => {
    await expect(fetchPicture("https://10.0.0.1/p.png")).rejects.toMatchObject({ code: "invalid_input", message: "That link isn't on the internet." });
    await expect(fetchPicture("http://example.com/p.png")).rejects.toMatchObject({ code: "invalid_input" });
  });
});

describe("fitPicture", () => {
  it("keeps a JPEG a JPEG and a small picture its own size", async () => {
    const fitted = await fitPicture(await picture(640, 480, "jpeg"));
    expect(fitted).toMatchObject({ ext: "jpg", type: "image/jpeg", width: 640, height: 480 });
    expect((await sharp(fitted.bytes).metadata()).format).toBe("jpeg");
  });

  it("saves a PNG or WebP as WebP", async () => {
    for (const format of ["png", "webp"] as const) {
      const fitted = await fitPicture(await picture(300, 200, format));
      expect(fitted, format).toMatchObject({ ext: "webp", type: "image/webp", width: 300, height: 200 });
      expect((await sharp(fitted.bytes).metadata()).format, format).toBe("webp");
    }
  });

  it("makes a big picture at most PICTURE_MOST.edge a side, keeping its shape, under PICTURE_MOST.bytes", async () => {
    const fitted = await fitPicture(await picture(4800, 1200, "png"));
    expect(fitted).toMatchObject({ width: PICTURE_MOST.edge, height: 600 });
    expect(fitted.bytes.length).toBeLessThanOrEqual(PICTURE_MOST.bytes);
  }, 20_000);

  it("drops what the camera wrote in it", async () => {
    const withExif = await sharp(await picture(200, 100, "jpeg")).withExif({ IFD0: { Copyright: "Somebody", ImageDescription: "At home" } }).jpeg().toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();
    expect((await sharp((await fitPicture(withExif)).bytes).metadata()).exif).toBeUndefined();
  });

  it("refuses what isn't a JPEG, PNG or WebP picture", async () => {
    await expect(fitPicture(Buffer.from("<!doctype html><title>Not a picture</title>"))).rejects.toMatchObject({ code: "invalid_input", message: "That link isn't a picture Jonz can read." });
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#000" } }).gif().toBuffer();
    await expect(fitPicture(gif)).rejects.toMatchObject({ code: "invalid_input", message: "The picture must be a JPEG, PNG or WebP." });
  });
});
