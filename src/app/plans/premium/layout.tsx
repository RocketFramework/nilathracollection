import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Premium Sri Lanka Bespoke Travel Plan",
  description:
    "Handpicked boutique hotels, private chauffeur-driven vehicles, and tailored cultural and wildlife itineraries across Sri Lanka.",
};

export default function PremiumPlanLayout({ children }: { children: React.ReactNode }) {
  return children;
}
