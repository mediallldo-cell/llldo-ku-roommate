import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LLLdo KU Roommate",
  description: "ระบบจับคู่เพื่อนร่วมห้องพักสำหรับบุคลากร"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="th"><body>{children}</body></html>;
}
