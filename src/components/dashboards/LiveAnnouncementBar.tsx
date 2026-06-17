import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Megaphone, Pencil, Radio } from "lucide-react";
import { cn } from "@/lib/utils";

interface LiveAnnouncementBarProps {
  title: string;
  message: string;
  className?: string;
  settingsHref?: string;
}

function messageLines(message: string): string[] {
  const lines = message.split(/\r?\n/).map((line) => line.trimEnd());
  const filtered = lines.filter((line, index) => line.length > 0 || lines.slice(index + 1).some((l) => l.trim().length > 0));
  return filtered.length > 0 ? filtered : ["Stay tuned for the latest updates from Fab Data Hub."];
}

export function LiveAnnouncementBar({ title, message, className, settingsHref }: LiveAnnouncementBarProps) {
  const displayTitle = title.trim() || "Announcement";
  const lines = useMemo(() => messageLines(message.trim()), [message]);
  const segmentRef = useRef<HTMLDivElement>(null);
  const [marqueeDuration, setMarqueeDuration] = useState(12);

  useLayoutEffect(() => {
    const segment = segmentRef.current;
    if (!segment) return;

    const width = segment.offsetWidth;
    // ~140px/s — faster than the old 28s fixed timing, scales with content length
    const seconds = Math.min(22, Math.max(8, width / 140));
    setMarqueeDuration(seconds);
  }, [displayTitle, lines]);

  const isMultiline = lines.length > 1;

  return (
    <div
      className={cn("live-announcement-bar group relative overflow-hidden rounded-2xl", className)}
      role="region"
      aria-label="Live platform announcement"
    >
      <div
        className="pointer-events-none absolute -inset-px rounded-2xl bg-gradient-to-r from-[#f97316]/40 via-[#03c3ec]/30 to-[#71dd37]/25 opacity-60 blur-sm dark:from-[#f97316]/50 dark:via-[#03c3ec]/35 dark:to-[#f97316]/30"
        aria-hidden
      />

      <div className="relative overflow-hidden rounded-2xl border border-[#f97316]/20 bg-gradient-to-r from-[#eef0ff] via-white to-[#e8fafc] shadow-[0_4px_24px_-4px_rgba(105,108,255,0.25)] dark:border-[#f97316]/30 dark:from-[#1a1d2e] dark:via-[#232538] dark:to-[#1a2230] dark:shadow-[0_4px_28px_-6px_rgba(105,108,255,0.35)]">
        <div
          className="live-announcement-shimmer pointer-events-none absolute inset-0 opacity-[0.35] dark:opacity-[0.2]"
          aria-hidden
        />

        <div className={cn("relative flex flex-col sm:flex-row sm:items-stretch", isMultiline && "sm:items-center")}>
          <div className="flex shrink-0 items-center gap-3 border-b border-[#f97316]/10 px-4 py-3 sm:border-b-0 sm:border-r sm:py-0 sm:pl-4 sm:pr-5 dark:border-[#f97316]/20">
            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#f97316] to-[#ea580c] shadow-[0_4px_14px_rgba(105,108,255,0.45)]">
              <Megaphone className="h-5 w-5 text-white" strokeWidth={2.25} />
              <span className="live-announcement-pulse absolute -right-0.5 -top-0.5 flex h-3 w-3">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#71dd37] opacity-75" />
                <span className="relative inline-flex h-3 w-3 rounded-full border-2 border-white bg-[#71dd37] dark:border-[#232538]" />
              </span>
            </div>
            <div className="min-w-0 sm:hidden">
              <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#f97316] dark:text-[#a5a9ff]">
                Live now
              </p>
              <p className="truncate text-sm font-semibold text-[#384152] dark:text-foreground">{displayTitle}</p>
            </div>
            <div className="hidden sm:flex sm:flex-col sm:justify-center sm:gap-1">
              <span className="live-announcement-live-badge inline-flex w-fit items-center gap-1.5 rounded-full bg-[#71dd37]/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#2e7d32] dark:bg-[#71dd37]/20 dark:text-[#86efac]">
                <Radio className="h-3 w-3" />
                Live
              </span>
              <span className="text-[10px] font-medium text-[#697a8d] dark:text-muted-foreground">Platform update</span>
            </div>
          </div>

          <div
            className={cn(
              "relative min-w-0 flex-1 py-3 pl-4 pr-4 sm:py-3.5",
              isMultiline && "py-4 sm:py-4"
            )}
          >
            <p className="sr-only">
              {displayTitle}: {lines.join(" ")}
            </p>
            <div className="live-announcement-fade-edges relative overflow-hidden" aria-hidden>
              <div
                className="live-announcement-marquee-track flex w-max items-center gap-10"
                style={{ "--live-marquee-duration": `${marqueeDuration}s` } as React.CSSProperties}
              >
                {[0, 1].map((copy) => (
                  <div
                    key={copy}
                    ref={copy === 0 ? segmentRef : undefined}
                    className="flex shrink-0 items-center gap-3"
                    aria-hidden={copy === 1}
                  >
                    <span className="hidden rounded-md bg-[#f97316]/10 px-2.5 py-1 text-xs font-bold text-[#f97316] dark:bg-[#f97316]/20 dark:text-[#a5a9ff] sm:inline">
                      {displayTitle}
                    </span>
                    <span className="hidden h-4 w-px bg-[#f97316]/25 sm:block dark:bg-[#f97316]/40" aria-hidden />
                    <div
                      className={cn(
                        "flex flex-col gap-0.5",
                        !isMultiline && "justify-center"
                      )}
                    >
                      {lines.map((line, lineIndex) => (
                        <p
                          key={`${copy}-${lineIndex}`}
                          className={cn(
                            "text-sm font-medium text-[#566a7f] dark:text-foreground/90",
                            isMultiline ? "whitespace-nowrap leading-snug" : "whitespace-nowrap"
                          )}
                        >
                          {line}
                        </p>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <p className="mt-1 truncate text-xs font-semibold text-[#f97316] dark:text-[#a5a9ff] sm:hidden">
              {displayTitle}
            </p>
            {settingsHref && (
              <Link
                to={settingsHref}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#f97316] hover:underline dark:text-[#a5a9ff]"
              >
                <Pencil className="h-3 w-3" />
                Edit announcement
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
