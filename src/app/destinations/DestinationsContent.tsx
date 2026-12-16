"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useTranslation } from "@/components/I18nProvider";

const destinations = [
    {
        slug: "colombo",
        name: "Colombo",
        type: "Commerce & Culture",
        image: "/images/colombo_morning_drone.avif",
        desc: "The heartbeat of the island, where colonial heritage meets modern luxury.",
    },
    {
        slug: "galle",
        name: "Galle",
        type: "Colonial History",
        image: "/images/galle_fort.avif",
        desc: "A UNESCO World Heritage site, famous for its Dutch Fort and golden beaches.",
    },
    {
        slug: "sigiriya",
        name: "Sigiriya",
        type: "Heritage & History",
        image: "/images/sigiriya_rock.avif",
        desc: "The iconic Lion Rock fortress, a testament to ancient Sri Lankan engineering.",
    },
    {
        slug: "ella",
        name: "Ella",
        type: "Nature & Highlands",
        image: "/images/ella_hero.avif",
        desc: "Mist-covered mountains, tea plantations, and the famous Nine Arch Bridge.",
    },
    {
        slug: "kandy",
        name: "Kandy",
        type: "Culture & Royalty",
        image: "/images/kandy_real.avif",
        desc: "The sacred city, home to the Temple of the Tooth and traditional festivities.",
    },
    {
        slug: "yala",
        name: "Yala",
        type: "Wildlife & Safari",
        image: "/images/yala_hero.avif",
        desc: "Prime wildlife sanctuary famous for the highest concentration of leopards.",
    },
    {
        slug: "nuwara-eliya",
        name: "Nuwara Eliya",
        type: "Tea & Relaxation",
        image: "/images/nuwara_eliya.avif",
        desc: "Little England, a cool-climate retreat known for premium Ceylon tea.",
    },
    {
        slug: "weligama-mirissa",
        name: "Weligama & Mirissa",
        type: "Coastal Synergy",
        image: "/images/tangalle.avif",
        desc: "The heartbeat of the south coast, combining surf culture with luxury whale watching.",
    },
    {
        slug: "trincomalee",
        name: "Trincomalee",
        type: "East Coast Charm",
        image: "/images/trincomalee_hero.avif",
        desc: "Deep-sea harbors, whale watching, and untouched eastern beauty.",
    },
];

export default function DestinationsContent() {
    const t = useTranslation();
    const tOver = t.destinations.overview;

    return (
        <section className="pt-32 pb-24 px-6 md:px-12 bg-white">
            <div className="max-w-7xl mx-auto">
                <div className="text-center mb-16">
                    <span className="section-subtitle">{tOver.subtitle}</span>
                    <h1 className="section-title">{tOver.title}</h1>
                    <p className="text-brand-charcoal/60 max-w-2xl mx-auto font-light text-lg">
                        {tOver.desc}
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
                    {destinations.map((dest) => {
                        const translatedDest = tOver.items.find((item: any) => item.slug === dest.slug) || dest;

                        return (
                            <Link
                                key={dest.slug}
                                href={`/destinations/${dest.slug}`}
                                className="group block"
                            >
                                <div className="relative h-[400px] w-full mb-6 overflow-hidden rounded-sm">
                                    <Image
                                        src={dest.image}
                                        alt={`${dest.name} — luxury travel destination in Sri Lanka`}
                                        fill
                                        className="object-cover transition-transform duration-1000 group-hover:scale-110"
                                    />
                                    <div className="absolute inset-0 bg-brand-green/20 group-hover:bg-transparent transition-colors duration-500" />
                                    <div className="absolute top-4 left-4 bg-white/90 px-3 py-1 text-[10px] uppercase tracking-widest text-brand-green font-bold backdrop-blur-sm">
                                        {translatedDest.type}
                                    </div>
                                </div>
                                <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                        <h3 className="font-serif text-2xl group-hover:text-brand-gold transition-colors">{translatedDest.name}</h3>
                                        <ArrowRight size={20} className="text-brand-gold -translate-x-2 opacity-0 group-hover:translate-x-0 group-hover:opacity-100 transition-all" />
                                    </div>
                                    <p className="text-brand-charcoal/60 text-sm font-light leading-relaxed">
                                        {translatedDest.desc}
                                    </p>
                                </div>
                            </Link>
                        );
                    })}
                </div>

                {/* Maldives Regional Extension */}
                <div className="mt-24 pt-16 border-t border-brand-charcoal/10">
                    <div className="bg-slate-900 rounded-2xl overflow-hidden shadow-2xl grid grid-cols-1 lg:grid-cols-2">
                        <div className="relative h-[350px] lg:h-auto min-h-[300px]">
                            <Image
                                src="/images/maldives_luxury_villa.webp"
                                alt="Maldives Luxury Villa & Overwater Suite"
                                fill
                                className="object-cover"
                            />
                            <div className="absolute top-4 left-4 bg-brand-gold text-slate-950 px-3 py-1 text-[10px] uppercase font-bold tracking-widest rounded-full shadow-md">
                                {tOver.maldives?.badge || "Regional Extension"}
                            </div>
                        </div>
                        <div className="p-8 md:p-12 flex flex-col justify-center space-y-6 text-white">
                            <div>
                                <span className="text-brand-gold font-medium uppercase tracking-[0.2em] text-xs block mb-2">{tOver.maldives?.subtitle || "Indian Ocean Escapes"}</span>
                                <h2 className="font-serif text-3xl md:text-4xl text-white">{tOver.maldives?.title || "The Maldives Atolls"}</h2>
                                <p className="text-slate-300 font-light text-base leading-relaxed mt-4">
                                    {tOver.maldives?.desc || "Extend your Sri Lankan heritage voyage with private overwater bungalow retreats, seaplane charters, and pristine coral reef excursions in the nearby Maldives. Coordinated through our Male' regional office."}
                                </p>
                            </div>
                            <div className="pt-2 flex flex-wrap gap-4 items-center">
                                <Link
                                    href="/contact?plan=maldives-extension"
                                    className="luxury-button !bg-brand-gold !text-slate-950 hover:!bg-white text-xs uppercase font-bold tracking-widest"
                                >
                                    {tOver.maldives?.btn || "Inquire Maldives Extension"}
                                </Link>
                                <span className="text-xs text-slate-400 font-light">
                                    {tOver.maldives?.desk || "Direct Male' Desk: +960 931 0940"}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </section>
    );
}
