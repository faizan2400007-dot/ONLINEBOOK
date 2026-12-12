import { createFileRoute } from "@tanstack/react-router";
import { LibraryPage } from "@/onlinestory/App";

export const Route = createFileRoute("/library")({
  validateSearch: (search: Record<string, unknown>) => ({
    genre: typeof search.genre === "string" ? search.genre : undefined,
  }),
  component: LibraryPage,
});
