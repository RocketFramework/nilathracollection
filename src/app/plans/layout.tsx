import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Curated Sri Lanka Travel Plans & Tiers",
  description:
    "Explore Nilathra Collection's bespoke Sri Lanka travel tiers — from Classic and Premium to Ceylon Luxury and Ultra VIP private estate journeys.",
};

export default function PlansLayout({ children }: { children: React.ReactNode }) {
  return children;
}
