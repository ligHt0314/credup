import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CredUp — Action-First Credit Health Planner",
  description:
    "Understand your credit profile, simulate measurable account changes, compare affordable repayment strategies, and track follow-through. Uses synthetic demo data in V1.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased min-h-screen">{children}</body>
    </html>
  );
}
