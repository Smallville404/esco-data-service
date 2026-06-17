function extractMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return "";
}

/** Turn database / API errors into short, user-friendly copy. */
export function getFriendlyErrorMessage(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const raw = extractMessage(error).trim();
  const lower = raw.toLowerCase();

  if (!raw) return fallback;

  if (
    lower.includes("profiles_phone_number_unique") ||
    (lower.includes("duplicate key") && lower.includes("phone"))
  ) {
    return "This phone number is already registered to another account.";
  }

  if (
    lower.includes("store_username") ||
    (lower.includes("duplicate key") && lower.includes("username"))
  ) {
    return "This username is already taken. Please choose another one.";
  }

  if (lower.includes("already registered") || lower.includes("already taken")) {
    return raw;
  }

  if (lower.includes("invalid input syntax")) {
    return "One of the values you entered is not valid.";
  }

  if (
    lower.includes("duplicate key") ||
    lower.includes("violates unique constraint") ||
    lower.includes("violates not-null constraint")
  ) {
    return "That value is already in use or invalid. Please check and try again.";
  }

  if (lower.includes("row-level security") || lower.includes("permission denied")) {
    return "You do not have permission to perform this action.";
  }

  return raw.length > 160 ? fallback : raw;
}
