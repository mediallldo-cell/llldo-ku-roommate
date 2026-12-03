import type { Metadata } from "next";
import "./globals.css";
import Providers from "./providers";

export const metadata: Metadata = {
  title: "LLLdo KU Roommate",
  description: "ระบบจับคู่เพื่อนร่วมห้องพัก LLLDO KU"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="th"><body><Providers>{children}</Providers></body></html>;
}
