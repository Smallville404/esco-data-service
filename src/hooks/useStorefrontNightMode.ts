import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "public-storefront-night-mode";

export function useStorefrontNightMode() {
  const [isNightMode, setIsNightMode] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(STORAGE_KEY) === "true";
  });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, String(isNightMode));
    document.documentElement.style.colorScheme = isNightMode ? "dark" : "light";
  }, [isNightMode]);

  const toggleNightMode = useCallback(() => {
    setIsNightMode((prev) => !prev);
  }, []);

  return { isNightMode, setIsNightMode, toggleNightMode };
}
