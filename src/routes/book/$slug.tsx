import { createFileRoute } from "@tanstack/react-router";
import { BookDetail } from "@/onlinestory/App";

export const Route = createFileRoute("/book/$slug")({
  component: BookDetail,
});
