import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Classic Sri Lanka Curated Travel Plan",
  description:
    "Authentic Sri Lanka itineraries featuring vetted boutique stays, cultural highlights, and seamless private travel logistics.",
};

export default function RegularPlanLayout({ children }: { children: React.ReactNode }) {
  return children;
}
