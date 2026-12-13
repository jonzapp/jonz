"use client";

import { closeNotice, type ClosedNotices, type Notice } from "@app/core";
import { X } from "lucide-react";

import { CLOSED_NOTICES_KEY } from "@/lib/notices";

declare global {
  interface Window {
    jonzNotices?: () => void;
  }
}

/** A band's close button: this browser remembers it, and the next notice (if any) shows instead. */
export function NoticeClose({ id, notices, label }: { id: string; notices: readonly Notice[]; label: string }) {
  const close = () => {
    let closed: ClosedNotices = {};
    try {
      closed = JSON.parse(localStorage.getItem(CLOSED_NOTICES_KEY) ?? "{}") as ClosedNotices;
    } catch {
      closed = {};
    }
    localStorage.setItem(CLOSED_NOTICES_KEY, JSON.stringify(closeNotice({ closed, id, notices, now: new Date() })));
    window.jonzNotices?.();
  };
  return (
    <button type="button" className="noticeclose" aria-label={label} onClick={close}>
      <X size={20} strokeWidth={2.5} aria-hidden />
    </button>
  );
}
