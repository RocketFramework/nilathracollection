import ContactClient from "./ContactClient";
import { Metadata } from "next";
import { headers } from "next/headers";
import { getDictionary } from "@/dictionaries";
import { I18nProvider } from "@/components/I18nProvider";
import { BASE_URL, getRequestLocale, languageAlternates, localizedUrl, ogLocale } from "@/utils/seo-i18n";

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

const planNames: Record<string, string> = {
    "ultra-vip": "Ultra VIP Plan",
    "imperial-helicopter": "The Imperial Helicopter Route",
    "elite-journey": "Luxury - Signature Ceylon Experience",
    "luxury": "Luxury Plan",
    "premium": "Premium Plan",
    "regular": "Regular Plan",
    "mixed": "Custom Mixed Plan",
};

export async function generateMetadata({
    searchParams,
}: {
    searchParams: SearchParams;
}): Promise<Metadata> {
    const params = await searchParams;
    const plan = params.plan;
    const hasParams = Object.keys(params).length > 0;

    // Handle potential string array or single string from query parameters
    const planStr = Array.isArray(plan) ? plan[0] : plan;
    const planName = planStr ? planNames[planStr] : null;

    const locale = await getRequestLocale();
    const canonical = localizedUrl("/contact", locale);
    const ogImage = `${BASE_URL}/images/luxury_resort_sunset.avif`;
    const title = planName
        ? `Contact Concierge - ${planName}`
        : "Contact Concierge | Personalized Luxury Travel Assistance";
    const description = planName
        ? `Design your bespoke ${planName.toLowerCase()} in Sri Lanka. Reach out to our 24/7 concierge team for discrete and personalized luxury travel planning.`
        : "Reach out to our 24/7 concierge team to design your legacy journey in Sri Lanka. Discrete and elegant service for discerning travelers.";

    return {
        title,
        description,
        alternates: {
            canonical,
            // Omit hreflang on noindex parameterized URLs (?plan=...) to prevent non-self-referencing hreflang errors
            ...(hasParams ? {} : { languages: languageAlternates("/contact") }),
        },
        robots: {
            index: !hasParams,
            follow: true,
        },
        openGraph: {
            title: `${title} | Nilathra Collection`,
            description,
            url: canonical,
            siteName: "Nilathra Collection",
            locale: ogLocale(locale),
            type: "website",
            images: [
                {
                    url: ogImage,
                    width: 1200,
                    height: 630,
                    alt: "Nilathra Collection 24/7 Luxury Concierge Sri Lanka",
                },
            ],
        },
        twitter: {
            card: "summary_large_image",
            title: `${title} | Nilathra Collection`,
            description,
            images: [ogImage],
        },
    };
}

export default async function ContactPage() {
    const headersList = await headers();
    const locale = headersList.get('x-locale') || 'en';
    const dict = await getDictionary(locale);

    return (
        <I18nProvider dictionary={dict}>
            <ContactClient />
        </I18nProvider>
    );
}
