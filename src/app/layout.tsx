import type { Metadata } from "next";
import { NavigationGuard } from "@/components/shared/NavigationGuard";
import "./globals.css";

const title = "TernSkool | OJT Monitoring System";
const description = "TernSkool helps interns record attendance and submit reports, and helps instructors follow progress during on-the-job training.";

export const metadata: Metadata = {
  title,
  description,
  icons: { icon: "/images/header.svg" },
  openGraph: { title, description, siteName: "TernSkool", type: "website" },
  twitter: { card: "summary", title, description },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <NavigationGuard />
        {children}
      </body>
    </html>
  );
}
