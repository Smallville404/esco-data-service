import { storeThemes, StoreTheme } from "@/lib/storeThemes";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Check } from "lucide-react";

interface StoreThemeSelectorProps {
  selectedThemeId: string;
  onSelectTheme: (theme: StoreTheme) => void;
}

const categoryLabels: Record<StoreTheme["category"], string> = {
  professional: "Professional",
  vibrant: "Vibrant",
  minimal: "Minimal",
  luxury: "Luxury",
  playful: "Playful",
};

export default function StoreThemeSelector({ selectedThemeId, onSelectTheme }: StoreThemeSelectorProps) {
  const categories = ["professional", "vibrant", "minimal", "luxury", "playful"] as const;

  return (
    <div className="space-y-6">
      {categories.map((category) => {
        const themesInCategory = storeThemes.filter((t) => t.category === category);
        return (
          <div key={category} className="space-y-3">
            <Label className="text-sm font-medium text-muted-foreground">
              {categoryLabels[category]}
            </Label>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {themesInCategory.map((theme) => {
                const isSelected = selectedThemeId === theme.id;
                return (
                  <button
                    key={theme.id}
                    onClick={() => onSelectTheme(theme)}
                    className={cn(
                      "relative flex flex-col items-start p-3 rounded-xl border-2 transition-all hover:scale-[1.02]",
                      isSelected
                        ? "border-primary ring-2 ring-primary/20 bg-primary/5"
                        : "border-border hover:border-primary/50 bg-card"
                    )}
                  >
                    {isSelected && (
                      <div className="absolute top-2 right-2 h-5 w-5 rounded-full bg-primary flex items-center justify-center">
                        <Check className="h-3 w-3 text-primary-foreground" />
                      </div>
                    )}
                    <div className="flex gap-1.5 mb-2">
                      <div
                        className="h-6 w-6 rounded-full border-2 border-white shadow-sm"
                        style={{ backgroundColor: theme.primary }}
                      />
                      <div
                        className="h-6 w-6 rounded-full border-2 border-white shadow-sm"
                        style={{ backgroundColor: theme.accent }}
                      />
                    </div>
                    <span className="text-sm font-medium text-foreground">{theme.name}</span>
                    <span className="text-xs text-muted-foreground line-clamp-1">
                      {theme.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
