import { noticesInTurn, safeNoticeLink, STATUS_RETURNS_AFTER_MS, wordsFor, type Notice, type SiteLanguage } from "@app/core";
import { Gift, Newspaper, TriangleAlert, type LucideIcon } from "lucide-react";

import { readNotices } from "@/lib/api";
import { noticeScript } from "@/lib/notices";

import { NoticeClose } from "./notice-close";

const ICON: Record<Notice["kind"], LucideIcon> = { status: TriangleAlert, offer: Gift, news: Newspaper };

/**
 * The owner's notices for the site (Shows on: Site or Both), at the very
 * top of every page, drawn as the app draws its band: a status on ink
 * under hazard tape, an offer on amber, news on the page's own colour. One
 * at a time; the first this browser hasn't closed shows.
 */
export async function SiteNotice({ lang }: { lang: SiteLanguage }) {
  const notices = noticesInTurn(await readNotices(), {}, new Date());
  if (!notices.length) return null;
  const words = wordsFor(lang, "housemates");
  return (
    <>
      {notices.map((notice, i) => {
        const Icon = ICON[notice.kind];
        const link = safeNoticeLink(notice.linkUrl);
        return (
          <div
            key={notice.id}
            role="alert"
            className={`notice ${notice.kind}`}
            data-notice={notice.id}
            data-kind={notice.kind}
            data-ends={notice.endsAt ?? undefined}
            hidden={i > 0}
          >
            {notice.kind === "status" ? <div className="tape thin" /> : null}
            <div className="wrap noticein">
              <Icon className="noticeicon" size={20} strokeWidth={2.5} aria-hidden />
              <p>
                <b>{notice.title}</b>
                {notice.body ? words("common.join.lead", { text: notice.body }) : null}
                {link && notice.linkLabel ? (
                  <>
                    {" "}
                    <a href={link}>{notice.linkLabel}</a>
                  </>
                ) : null}
              </p>
              <NoticeClose id={notice.id} notices={notices} label={words("common.notice.close")} />
            </div>
          </div>
        );
      })}
      <script dangerouslySetInnerHTML={{ __html: noticeScript(STATUS_RETURNS_AFTER_MS) }} />
    </>
  );
}
