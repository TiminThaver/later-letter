import type { Metadata } from "next";
import { SiteUnlockForm } from "@/components/site-unlock-form";

export const metadata: Metadata = {
  title: "Private access",
  robots: { index: false, follow: false }
};

export default function UnlockPage() {
  return <main className="page shell"><section className="confirmation unlock-card"><SiteUnlockForm /></section></main>;
}
