import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { AppNavigation } from "@/components/navigation/AppNavigation";
import { currentDeploymentDecision } from "@/lib/operations/deployment-boundary";
import { studioEnabled } from "@/components/trainer2/studio";
import "./globals.css";

// Run before streamed body content. The shell takes over after hydration.
const studioAppearance = (production: boolean) => `(() => {
  const path = window.location.pathname;
  if (!${production} && path !== '/trainer2' && !path.startsWith('/trainer2/')) return;
  let mode;
  try { mode = localStorage.getItem('studio.appearance'); } catch {}
  if (mode === 'Dark' || (mode !== 'Light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.setAttribute('data-studio-dark', '');
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = '#14201b';
    meta.id = 'studio-boot-color';
    document.head.appendChild(meta);
  }
})();`;

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export function generateMetadata(): Metadata {
  const production = currentDeploymentDecision() === "v2-production";
  return {
    title: "Personal AI Trainer",
    description: "Adaptive strength training, logging, and analytics.",
    ...(production ? {
      manifest: "/manifest.webmanifest",
      appleWebApp: { capable: true, title: "Trainer", statusBarStyle: "black" as const },
      // Next.js supplies the content-hashed apple-icon.png metadata.
    } : {}),
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const production = currentDeploymentDecision() === "v2-production";
  return (
    <html lang="en" suppressHydrationWarning={studioEnabled}>
      {studioEnabled && <head><script dangerouslySetInnerHTML={{ __html: studioAppearance(production) }} /></head>}
      <body
        className={`${geistSans.variable} ${geistMono.variable} app-root antialiased`}
      >
        {!production && <AppNavigation />}
        {children}
      </body>
    </html>
  );
}
