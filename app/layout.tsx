import type { Metadata } from "next";
import { Archivo, Fraunces, IBM_Plex_Mono } from "next/font/google";
import { themeBootstrapScript } from "@/lib/theme";
import "./globals.css";

const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  axes: ["opsz"],
});

const ui = Archivo({
  variable: "--font-ui",
  subsets: ["latin"],
});

const mono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  // Other sites need the picture's whole address. Change this if the site moves.
  metadataBase: new URL("https://colophon-nine.vercel.app"),
  title: { default: "Colophon", template: "%s · Colophon" },
  description:
    "Ask a question about a dataset and get the answer with its receipts: the SQL, the rows, the bytes sent to the model and the checks that ran.",
  // The picture is app/opengraph-image.png. No `url` here: some sites would link to it instead, and a shared answer
  // is held in the part of the address it would drop.
  openGraph: { siteName: "Colophon", type: "website" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${display.variable} ${ui.variable} ${mono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
