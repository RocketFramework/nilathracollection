import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Chauffeur Partner Registration Portal",
  description:
    "Apply to join Nilathra Collection's network of certified, safety-vetted private chauffeurs in Sri Lanka.",
};

export default function ChauffeurRegistrationLayout({ children }: { children: React.ReactNode }) {
  return children;
}
