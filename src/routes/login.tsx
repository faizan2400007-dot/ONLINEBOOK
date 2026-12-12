import { createFileRoute } from "@tanstack/react-router";
import { AuthPage } from "@/onlinestory/components/AuthPages";

function safeFrom(value: unknown) {
  if (typeof value !== "string") return "/profile";
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("://")) return "/profile";
  return value;
}

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>) => ({
    from: safeFrom(search.from),
  }),
  component: AuthPage,
});
