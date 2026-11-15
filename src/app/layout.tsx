import type { Metadata } from "next";
import "./globals.css";

const title = "TrackTern | OJT Monitoring System";
const description = "TrackTern helps interns record attendance and submit reports, and helps instructors follow progress during on-the-job training.";

export const metadata: Metadata = {
  title,
  description,
  icons: { icon: "/images/favicon.png" },
  openGraph: { title, description, siteName: "TrackTern", type: "website" },
  twitter: { card: "summary", title, description },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
