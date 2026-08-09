import "./globals.css";
import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { UserMenu } from "../components/user-menu";
import { Geist } from "next/font/google";
import { cn } from "@/lib/utils";
import { Providers } from "./providers";

const geist = Geist({subsets:['latin'],variable:'--font-sans'});

export const metadata: Metadata = {
  title: "Aether",
  description: "Autonomous Codebase & Developer Intelligence Platform"
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={cn("font-sans", geist.variable)}>
      <body>
        <Providers>
          <nav className="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-background/80 px-8 py-3.5 backdrop-blur-sm">
            <Link href="/" className="flex items-center gap-0.5 text-base font-semibold tracking-tight">
              <img src="/icon.svg" alt="A" className="h-5 w-5" />
              ether
            </Link>
            <UserMenu />
          </nav>
          {children}
        </Providers>
      </body>
    </html>
  );
}
