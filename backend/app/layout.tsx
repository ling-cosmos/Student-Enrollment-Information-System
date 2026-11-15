import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "SEIS", description: "Student & Enrollment Information System" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
