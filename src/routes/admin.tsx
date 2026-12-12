import { createFileRoute } from "@tanstack/react-router";
import { Admin } from "@/onlinestory/App";
import ProtectedRoute from "@/onlinestory/components/ProtectedRoute";

export const Route = createFileRoute("/admin")({
  component: AdminRoute,
});

function AdminRoute() {
  return (
    <ProtectedRoute admin>
      <Admin />
    </ProtectedRoute>
  );
}
