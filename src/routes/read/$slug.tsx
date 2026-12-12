import { createFileRoute } from "@tanstack/react-router";
import { Reader } from "@/onlinestory/App";

export const Route = createFileRoute("/read/$slug")({
  validateSearch: (search: Record<string, unknown>) => {
    const n = Number(search.chapter ?? 0);
    return { chapter: Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0 };
  },
  component: Reader,
});
