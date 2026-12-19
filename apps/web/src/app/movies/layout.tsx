import type { Metadata } from "next";

export const metadata: Metadata = { title: "All films" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
