import type { Metadata } from "next";
import Link from "next/link";
import { Instrument_Sans, Newsreader } from "next/font/google";
import "./globals.css";

const sans = Instrument_Sans({ subsets: ["latin"], variable: "--font-sans" });
const serif = Newsreader({ subsets: ["latin"], variable: "--font-serif" });

export const metadata: Metadata = {
  title: { default: "Later Letter — Write to your future self", template: "%s · Later Letter" },
  description: "Write a private letter today and receive it on a day in your future.",
  robots: { index: false, follow: false }
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body>
        <header className="site-header shell">
          <Link className="brand" href="/" aria-label="Later Letter home"><span className="brand-mark" aria-hidden="true" />Later Letter</Link>
          <nav className="nav" aria-label="Primary navigation">
            <Link href="/dashboard">My letters</Link>
            <Link className="button-link" href="/#write">Write a letter</Link>
          </nav>
        </header>
        {children}
        <footer className="footer"><div className="shell"><span>Made for the person you are becoming.</span><span>Private. Always.</span></div></footer>
      </body>
    </html>
  );
}
