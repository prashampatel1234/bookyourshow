import type { Metadata, Viewport } from "next";
import { Big_Shoulders, Libre_Franklin } from "next/font/google";
import "./globals.css";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { HouseLights } from "@/components/layout/HouseLights";
import { Providers } from "@/components/Providers";
import { Assistant } from "@/components/assistant/Assistant";

// Jobbing gothic: the plain type of tickets, timetables and programmes
const jobbing = Libre_Franklin({
  variable: "--font-jobbing",
  subsets: ["latin"],
});

// Condensed showcard lettering for boards, titles and times
const showcard = Big_Shoulders({
  variable: "--font-showcard",
  subsets: ["latin"],
  axes: ["opsz"],
  adjustFontFallback: false, // Next has no metrics for this face
});

const title = "BookYourShow: cinema tickets in Ahmedabad";
const description =
  "See what is on at cinemas in Ahmedabad tonight, choose your seats on a live seat map and get your ticket by email. A portfolio project: payments run in test mode.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://bookyourshow-pi.vercel.app"),
  title: { default: title, template: "%s | BookYourShow" },
  description,
  openGraph: { type: "website", siteName: "BookYourShow", title, description, locale: "en_IN" },
  twitter: { card: "summary_large_image", title, description },
};

export const viewport: Viewport = { themeColor: "#bfe0cc" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${jobbing.variable} ${showcard.variable} antialiased`}>
      <body>
        <Providers>
          <HouseLights>
            <Navbar />
            <main className="flex-1">{children}</main>
            <Footer />
            <Assistant />
          </HouseLights>
        </Providers>
      </body>
    </html>
  );
}
