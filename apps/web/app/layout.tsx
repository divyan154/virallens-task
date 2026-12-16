import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ViralLens — chat with your documents",
  description: "Upload documents, ask questions, get cited answers.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
