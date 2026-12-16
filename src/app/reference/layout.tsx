import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sri Lanka Travel Essentials & Reference Guide",
  description:
    "Essential Sri Lanka travel reference covering ETA visas, seasonal weather, health & safety, local etiquette, and luxury packing tips.",
};

export default function ReferenceLayout({ children }: { children: React.ReactNode }) {
  return children;
}
