import { cn } from "@/lib/utils";

interface AnimatedMenuButtonProps {
  isOpen: boolean;
  onClick: () => void;
  className?: string;
}

export function AnimatedMenuButton({ isOpen, onClick, className }: AnimatedMenuButtonProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "relative flex h-10 w-10 items-center justify-center rounded-lg transition-colors hover:bg-muted focus:outline-none focus:ring-2 focus:ring-primary/50",
        className
      )}
      aria-label={isOpen ? "Close menu" : "Open menu"}
    >
      <div className="flex flex-col items-center justify-center gap-1.5 w-6">
        <span
          className={cn(
            "block h-0.5 w-6 bg-foreground transition-all duration-300 ease-in-out",
            isOpen ? "translate-y-2 rotate-45" : ""
          )}
        />
        <span
          className={cn(
            "block h-0.5 bg-foreground transition-all duration-300 ease-in-out",
            isOpen ? "w-0 opacity-0" : "w-4"
          )}
        />
        <span
          className={cn(
            "block h-0.5 w-6 bg-foreground transition-all duration-300 ease-in-out",
            isOpen ? "-translate-y-2 -rotate-45" : ""
          )}
        />
      </div>
    </button>
  );
}
