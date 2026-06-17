// Comprehensive store theme presets
export interface StoreTheme {
  id: string;
  name: string;
  primary: string;
  accent: string;
  description: string;
  category: "professional" | "vibrant" | "minimal" | "luxury" | "playful";
}

export const storeThemes: StoreTheme[] = [
  // Professional
  { id: "gold_rush", name: "Gold Rush", primary: "#FBBF24", accent: "#1F2937", description: "Classic gold with deep slate", category: "professional" },
  { id: "ocean_blue", name: "Ocean Blue", primary: "#3B82F6", accent: "#1E3A8A", description: "Corporate blue tones", category: "professional" },
  { id: "slate_steel", name: "Slate Steel", primary: "#64748B", accent: "#0F172A", description: "Modern industrial look", category: "professional" },
  { id: "forest_green", name: "Forest Green", primary: "#22C55E", accent: "#14532D", description: "Nature-inspired trust", category: "professional" },
  
  // Vibrant
  { id: "sunset_orange", name: "Sunset Orange", primary: "#F97316", accent: "#7C2D12", description: "Warm and energetic", category: "vibrant" },
  { id: "electric_purple", name: "Electric Purple", primary: "#8B5CF6", accent: "#4C1D95", description: "Bold and creative", category: "vibrant" },
  { id: "hot_pink", name: "Hot Pink", primary: "#EC4899", accent: "#831843", description: "Bold and feminine", category: "vibrant" },
  { id: "lime_punch", name: "Lime Punch", primary: "#84CC16", accent: "#365314", description: "Fresh and lively", category: "vibrant" },
  
  // Minimal
  { id: "pure_mono", name: "Pure Mono", primary: "#171717", accent: "#FAFAFA", description: "Clean black and white", category: "minimal" },
  { id: "soft_gray", name: "Soft Gray", primary: "#6B7280", accent: "#F3F4F6", description: "Subtle and elegant", category: "minimal" },
  { id: "warm_sand", name: "Warm Sand", primary: "#A8A29E", accent: "#FAFAF9", description: "Earthy and calm", category: "minimal" },
  
  // Luxury
  { id: "rose_gold", name: "Rose Gold", primary: "#F472B6", accent: "#1C1917", description: "Premium feminine", category: "luxury" },
  { id: "midnight_gold", name: "Midnight Gold", primary: "#D4AF37", accent: "#0A0A0A", description: "Opulent and rich", category: "luxury" },
  { id: "champagne", name: "Champagne", primary: "#C9B037", accent: "#2D2D2D", description: "Sophisticated elegance", category: "luxury" },
  { id: "emerald_elite", name: "Emerald Elite", primary: "#10B981", accent: "#022C22", description: "Regal green tones", category: "luxury" },
  
  // Playful
  { id: "candy_pop", name: "Candy Pop", primary: "#F472B6", accent: "#7C3AED", description: "Fun and youthful", category: "playful" },
  { id: "tropical", name: "Tropical", primary: "#14B8A6", accent: "#0891B2", description: "Beach vibes", category: "playful" },
  { id: "citrus_burst", name: "Citrus Burst", primary: "#FACC15", accent: "#EA580C", description: "Energetic and fresh", category: "playful" },
];

export const getThemeById = (id: string): StoreTheme | undefined => {
  return storeThemes.find((theme) => theme.id === id);
};

export const getThemesByCategory = (category: StoreTheme["category"]): StoreTheme[] => {
  return storeThemes.filter((theme) => theme.category === category);
};
