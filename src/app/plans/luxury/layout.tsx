import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Ceylon Luxury Sri Lanka Private Tours",
  description:
    "Signature 5-star resorts, tea-estate bungalows, dedicated concierge, and privately guided luxury journeys across Sri Lanka.",
};

export default function LuxuryPlanLayout({ children }: { children: React.ReactNode }) {
  return children;
}
