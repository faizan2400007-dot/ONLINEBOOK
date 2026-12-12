import { useEffect } from "react";
import { createRootRoute, HeadContent, Outlet, Scripts, useRouterState } from "@tanstack/react-router";
import { AuthProvider } from "@/lib/auth/provider";
import { PreviewHostBridge } from "@/components/preview-host-bridge";
import { AuthProvider as StoryAuthProvider } from "@/onlinestory/auth/AuthProvider";
import { Header, NotFound } from "@/onlinestory/App";
import { useMotion } from "@/onlinestory/motion";
import { SecretChatOverlay } from "@/onlinestory/SecretChatOverlay";
import appCss from "../styles.css?url";

const APP_NAME = "OnlineStory";

function ScrollReset() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: `${APP_NAME} — Stories worth getting lost in` },
      {
        name: "description",
        content: "A quiet library of timeless classics and original stories. Read online, save books, and pick up where you left off.",
      },
      { name: "theme-color", content: "#17130f" },
    ],
    links: [
      { rel: "preconnect", href: "https://uboblmhrvplwqvphqrwf.supabase.co", crossOrigin: "anonymous" },
      { rel: "dns-prefetch", href: "https://uboblmhrvplwqvphqrwf.supabase.co" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "stylesheet", href: appCss },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Cormorant+Garamond:ital,wght@0,400;0,600;1,400&family=Playfair+Display:ital,wght@0,400;0,500;0,600;1,400;1,500&display=swap",
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      { rel: "apple-touch-icon", href: "/__grok/icon-180.png" },
    ],
  }),
  notFoundComponent: NotFound,
  component: RootLayout,
});

function RootLayout() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const reading = pathname.startsWith("/read/");
  useMotion(true);
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <PreviewHostBridge />
        <AuthProvider>
          <StoryAuthProvider>
            <ScrollReset />
            {!reading && <Header />}
            <Outlet />
            <SecretChatOverlay />
          </StoryAuthProvider>
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}
