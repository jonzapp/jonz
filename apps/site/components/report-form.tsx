"use client";

import { REPORT_KINDS, REPORT_LIMITS, TURNSTILE_SCRIPT, turnstileKey, type ReportKind } from "@app/core";
import { ImagePlus, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { cameFrom, SHOT_QUALITY, shotSize, type ReportWords } from "@/lib/report";

type Turnstile = {
  render: (el: HTMLElement, options: Record<string, unknown>) => string;
  reset: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

/** A screenshot as it will be sent: a JPEG, shrunk, and its picture for the list. */
interface Shot {
  blob: Blob;
  url: string;
}

/** Each picked picture as a JPEG no bigger than SHOT_EDGE, as the app sends its screenshots; null for one the browser can't read. */
async function asJpeg(file: File): Promise<Shot | null> {
  try {
    const picture = await createImageBitmap(file);
    const { width, height } = shotSize(picture.width, picture.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.drawImage(picture, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", SHOT_QUALITY));
    return blob && blob.size <= REPORT_LIMITS.shotBytes ? { blob, url: URL.createObjectURL(blob) } : null;
  } catch {
    return null;
  }
}

/** Cloudflare's bot check, unseen unless it needs a tap; its token, null until it has one (and after each try, as a token works once). */
function useBotCheck(): { setBox: (el: HTMLDivElement | null) => void; token: string | null; again: () => void } {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const widget = useRef<string | null>(null);
  useEffect(() => {
    if (!el) return;
    const start = () => {
      if (!window.turnstile || widget.current) return;
      widget.current = window.turnstile.render(el, {
        sitekey: turnstileKey(location.hostname),
        appearance: "interaction-only",
        callback: (t: string) => setToken(t),
        "expired-callback": () => setToken(null),
        "error-callback": () => setToken(null),
      });
    };
    if (window.turnstile) return start();
    const script = document.createElement("script");
    script.src = TURNSTILE_SCRIPT;
    script.async = true;
    script.onload = start;
    document.head.appendChild(script);
  }, [el]);
  const again = () => {
    setToken(null);
    if (window.turnstile && widget.current) window.turnstile.reset(widget.current);
  };
  return { setBox: setEl, token, again };
}

/**
 * The site's Report a problem form: a problem, an idea or a question, in
 * words, with an address to reply to and up to three screenshots, past
 * Cloudflare's bot check. It goes to POST /api/site/report, on this same
 * address, and lands in the owner's Inbox; then it says where the reply
 * will come.
 */
export function ReportForm({ words }: { words: ReportWords }) {
  const [kind, setKind] = useState<ReportKind>("problem");
  const [text, setText] = useState("");
  const [email, setEmail] = useState("");
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const { setBox, token, again } = useBotCheck();
  const pick = useRef<HTMLInputElement>(null);
  const said = words.kinds[kind];

  const add = async (files: FileList | null) => {
    const room = REPORT_LIMITS.shots - shots.length;
    const made = await Promise.all([...(files ?? [])].slice(0, room).map(asJpeg));
    setShots((was) => [...was, ...made.filter((s): s is Shot => s !== null)].slice(0, REPORT_LIMITS.shots));
    setProblem(made.includes(null) ? words.shotTooBig : null);
    if (pick.current) pick.current.value = "";
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const form = new FormData();
    form.set("kind", kind);
    form.set("words", text);
    form.set("email", email);
    form.set("token", token ?? "");
    const page = cameFrom(document.referrer, location.href);
    if (page) form.set("page", page);
    shots.forEach((shot, i) => form.append("shots", shot.blob, `shot-${i + 1}.jpg`));
    try {
      const answer = await fetch("/api/site/report", { method: "POST", body: form });
      if (answer.ok) return setSentTo(email.trim());
      setProblem(((await answer.json().catch(() => null)) as { error?: string } | null)?.error ?? words.failed);
    } catch {
      setProblem(words.failed);
    } finally {
      setBusy(false);
      again();
    }
  };

  const another = () => {
    setText("");
    setShots([]);
    setSentTo(null);
  };

  if (sentTo !== null) {
    return (
      <div className="reportsent" role="status">
        <h2 className="h3">{words.sent}</h2>
        <p className="muted">
          {words.sentBody[0]}
          <b>{sentTo}</b>
          {words.sentBody[1]}
        </p>
        <div className="btns">
          <button type="button" className="btn ghost" onClick={another}>
            {words.another}
          </button>
        </div>
      </div>
    );
  }

  return (
    <form className="reportform" onSubmit={send} noValidate={false}>
      <fieldset className="field">
        <legend>{words.kindLabel}</legend>
        <div className="seg" role="radiogroup" aria-label={words.kindLabel}>
          {REPORT_KINDS.map((k) => (
            <label key={k} className={k === kind ? "on" : undefined}>
              <input type="radio" name="kind" value={k} checked={k === kind} onChange={() => setKind(k)} />
              {words.kinds[k].label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span>{said.ask}</span>
        <textarea name="words" value={text} onChange={(e) => setText(e.target.value)} placeholder={said.placeholder} maxLength={REPORT_LIMITS.words} rows={6} required />
      </label>
      <label className="field">
        <span>{words.email}</span>
        <input type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={320} required />
        <small className="muted">{words.emailHint}</small>
      </label>
      <div className="field">
        <span>{words.shots}</span>
        {shots.length ? (
          <ul className="shots">
            {shots.map((shot, i) => (
              <li key={shot.url}>
                <img src={shot.url} alt="" />
                <button type="button" aria-label={words.removeShot[i]} onClick={() => setShots((was) => was.filter((s) => s !== shot))}>
                  <X size={18} strokeWidth={2.5} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {shots.length < REPORT_LIMITS.shots ? (
          <button type="button" className="btn ghost sm addshot" onClick={() => pick.current?.click()}>
            <ImagePlus size={20} aria-hidden />
            {words.addShot}
          </button>
        ) : null}
        <input ref={pick} type="file" accept="image/*" multiple hidden onChange={(e) => void add(e.target.files)} />
        <small className="muted">{words.shotsHint}</small>
      </div>
      <div ref={setBox} className="botcheck" />
      {problem ? (
        <p className="formproblem" role="alert">
          {problem}
        </p>
      ) : null}
      <div className="btns">
        <button type="submit" className="btn amber" disabled={busy} aria-busy={busy}>
          {busy ? words.sending : said.send}
        </button>
      </div>
    </form>
  );
}
