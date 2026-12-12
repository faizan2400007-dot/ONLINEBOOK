import { createFileRoute } from "@tanstack/react-router";
import { Home } from "@/onlinestory/App";

export const Route = createFileRoute("/")({
  component: Home,
});
