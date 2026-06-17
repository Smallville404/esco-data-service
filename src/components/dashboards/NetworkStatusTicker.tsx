import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import telecelIcon from "@/assets/networks/telecel.svg";
import mtnIcon from "@/assets/networks/mtn.svg";
import atIcon from "@/assets/networks/at.svg";

const STATUS_ITEMS = [
  {
    networkIcon: telecelIcon,
    prefix: "Telecel",
    highlight: "is Active",
    bg: "bg-destructive/10 dark:bg-destructive/20",
    border: "border-destructive/30",
    prefixColor: "text-destructive",
    highlightColor: "text-destructive font-extrabold",
    glow: "shadow-[0_0_15px_-3px_hsl(var(--destructive)/0.3)]",
  },
  {
    networkIcon: mtnIcon,
    prefix: "AFA Registration",
    highlight: "is Instant",
    bg: "bg-emerald-500/10 dark:bg-emerald-500/20",
    border: "border-emerald-500/30",
    prefixColor: "text-emerald-700 dark:text-emerald-300",
    highlightColor: "text-emerald-600 dark:text-emerald-400 font-extrabold",
    glow: "shadow-[0_0_15px_-3px_rgba(16,185,129,0.3)]",
  },
  {
    networkIcon: mtnIcon,
    prefix: "MTN Delivery",
    highlight: "is Super Fast",
    bg: "bg-primary/10 dark:bg-primary/20",
    border: "border-primary/30",
    prefixColor: "text-primary",
    highlightColor: "text-primary font-extrabold",
    glow: "shadow-[0_0_15px_-3px_hsl(var(--primary)/0.3)]",
  },
  {
    networkIcon: atIcon,
    prefix: "AirtelTigo",
    highlight: "is Instant",
    bg: "bg-blue-500/10 dark:bg-blue-500/20",
    border: "border-blue-500/30",
    prefixColor: "text-blue-700 dark:text-blue-300",
    highlightColor: "text-blue-600 dark:text-blue-400 font-extrabold",
    glow: "shadow-[0_0_15px_-3px_rgba(59,130,246,0.3)]",
  },
];

export function NetworkStatusTicker() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [animKey, setAnimKey] = useState(0);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const interval = setInterval(() => {
      setVisible(false);
      setTimeout(() => {
        setActiveIndex((prev) => (prev + 1) % STATUS_ITEMS.length);
        setAnimKey((k) => k + 1);
        setVisible(true);
      }, 250);
    }, 3500);
    return () => clearInterval(interval);
  }, []);

  const item = STATUS_ITEMS[activeIndex];

  return (
    <div className="relative w-full overflow-hidden rounded-xl">
      <div
        className={cn(
          "flex items-center justify-center gap-3 px-4 py-3 border transition-all duration-500 rounded-xl",
          item.bg,
          item.border,
          item.glow
        )}
      >
        {/* Network icon with pop animation */}
        <img
          key={`icon-${animKey}`}
          src={item.networkIcon}
          alt=""
          className={cn(
            "h-6 w-6 shrink-0",
            visible ? "animate-ticker-pop" : "opacity-0 scale-50"
          )}
        />

        {/* Prefix text — bounces in */}
        <span
          key={`text-${animKey}`}
          className={cn(
            "text-sm sm:text-base tracking-wide inline-flex items-baseline gap-1.5",
            visible ? "animate-ticker-bounce-in" : "opacity-0 translate-y-4"
          )}
        >
          <span className={cn("font-semibold", item.prefixColor)}>
            {item.prefix}
          </span>
          {/* Highlight text — wiggles after bouncing in */}
          <span
            key={`hl-${animKey}`}
            className={cn(
              "inline-block",
              item.highlightColor,
              visible && "animate-ticker-wiggle"
            )}
            style={{ animationDelay: "0.35s" }}
          >
            {item.highlight}
          </span>
        </span>

        {/* Dots indicator */}
        <div className="flex gap-1.5 ml-2">
          {STATUS_ITEMS.map((_, i) => (
            <span
              key={i}
              className={cn(
                "h-1.5 rounded-full transition-all duration-500",
                i === activeIndex
                  ? cn("w-5", item.prefixColor.split(" ")[0].replace("text-", "bg-"))
                  : "w-1.5 bg-muted-foreground/25"
              )}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
