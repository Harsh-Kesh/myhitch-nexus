"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as React from "react";
import { NetworkStatus } from "@/components/layout/network-status";
import { MusicDock } from "@/components/music/music-dock";
import { MusicProvider } from "@/components/music/music-player";
import { ToastProvider } from "@/components/ui/toast";
import { CheckoutReturn } from "@/components/layout/checkout-return";

type Theme = "dark" | "light";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

// v3: dark became the default. The earlier key stored "light" for every visitor
// on their first page view, so it says nothing about what they chose.
const THEME_KEY = "nexus-theme-v3";

const ThemeContext = React.createContext<ThemeContextValue>({
  theme: "dark",
  setTheme: () => {},
  toggleTheme: () => {},
});

export const useTheme = () => React.useContext(ThemeContext);

function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<Theme>("dark");

  React.useEffect(() => {
    const stored = window.localStorage.getItem(THEME_KEY) as Theme | null;
    if (stored === "light" || stored === "dark") {
      setThemeState(stored);
    } else {
      setThemeState("dark");
      document.documentElement.dataset.theme = "dark";
    }
  }, []);

  React.useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const value = React.useMemo<ThemeContextValue>(() => {
    // Saved only when someone chooses, so a tab that is still opening can't save the default
    // over the choice made in another one.
    const setTheme = (next: Theme) => {
      setThemeState(next);
      window.localStorage.setItem(THEME_KEY, next);
    };
    return { theme, setTheme, toggleTheme: () => setTheme(theme === "dark" ? "light" : "dark") };
  }, [theme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

import { UploadProvider } from "@/components/upload/upload-provider";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // The mock layer is in-memory: refetching on focus just causes
            // flicker, and retries would mask genuine bugs in the fixtures.
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <ToastProvider>
          <CheckoutReturn />
          <UploadProvider>
            {/* NetworkStatus sits inside the query provider so a reconnect can
                refetch, and outside the page so it can replace it when offline. */}
            <MusicProvider>
              <NetworkStatus>{children}</NetworkStatus>
              {/* Above every route, so moving around the site never stops the music. */}
              <MusicDock />
            </MusicProvider>
          </UploadProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
