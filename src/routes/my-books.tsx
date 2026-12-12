import { createFileRoute } from "@tanstack/react-router";
import { MyBooks } from "@/onlinestory/App";

export const Route = createFileRoute("/my-books")({
  component: MyBooks,
});
