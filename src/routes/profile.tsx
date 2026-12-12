import { createFileRoute } from "@tanstack/react-router";
import { ProfilePage } from "@/onlinestory/components/AuthPages";
import ProtectedRoute from "@/onlinestory/components/ProtectedRoute";

export const Route = createFileRoute("/profile")({
  component: ProfileRoute,
});

function ProfileRoute() {
  return (
    <ProtectedRoute>
      <ProfilePage />
    </ProtectedRoute>
  );
}
