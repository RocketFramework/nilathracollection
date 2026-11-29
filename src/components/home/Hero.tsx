"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowUpRight, Compass, ShieldCheck, Sparkles } from "lucide-react";
import { useTranslation } from "@/components/I18nProvider";

const HERO_SCENES = [
    {
        src: "/images/hero/central-highlands.webp",
        code: "01",
        region: "Central Highlands",
        coords: "6.8768° N, 81.0608° E",
        caption: "Misty Cloud Forests & Iconic Rail Bridges",
    },
    {
        src: "/images/hero/hatton-tea-estate.webp",
        code: "02",
        region: "Hatton Tea Estates",
        coords: "6.8916° N, 80.5955° E",
        caption: "MICHELIN Three-Key & Relais & Châteaux Bungalow Buyouts",
    },
    {
        src: "/images/hero/southern-coast.webp",
        code: "03",
        region: "Southern Coast",
        coords: "6.0329° N, 80.2168° E",
        caption: "Private Oceanfront Mansions & Heritage Fortresses",
    },
    {
        src: "/images/hero/wild-ceylon.webp",
        code: "04",
        region: "Wild Ceylon",
        coords: "6.3728° N, 81.5169° E",
        caption: "Private Naturalist-Led Leopard & Elephant Safaris",
    },
    {
        src: "/images/hero/north-central.webp",
        code: "05",
        region: "North Central",
        coords: "7.9570° N, 80.7603° E",
        caption: "Ancient Archaeological Kingdoms & Great Elephant Gatherings",
    },
];

export default function Hero() {
    const t = useTranslation();
    const [activeScene, setActiveScene] = useState(0);

    useEffect(() => {
        const timer = setInterval(() => {
            setActiveScene((prev) => (prev + 1) % HERO_SCENES.length);
        }, 7000);
        return () => clearInterval(timer);
    }, []);

    const scene = HERO_SCENES[activeScene];

    return (
        <section className="relative min-h-[100svh] w-full overflow-hidden bg-[#081311] text-white flex flex-col justify-between">
            {/* Cross-fading Cinematic Background with Subtle Ken Burns Motion */}
            <div className="absolute inset-0">
                <AnimatePresence mode="sync">
                    <motion.div
                        key={scene.src}
                        initial={{ opacity: 0, scale: 1.08 }}
                        animate={{ opacity: 1, scale: 1.0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0"
                    >
                        <Image
                            src={scene.src}
                            alt={`${scene.region} — ${scene.caption}`}
                            fill
                            priority={activeScene === 0}
                            quality={95}
                            className="object-cover pointer-events-none"
                            sizes="100vw"
                        />
                    </motion.div>
                </AnimatePresence>

                {/* Layered Editorial Vignette for Razor-Sharp Legibility */}
                <div className="absolute inset-0 bg-gradient-to-b from-[#081311]/75 via-[#081311]/35 to-[#081311]/90" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#081311]/85 via-[#081311]/35 to-transparent" />
            </div>

            {/* Subtle Architectural Hairline Frame (Desktop) */}
            <div className="pointer-events-none hidden lg:block absolute inset-6 border border-white/10 z-10">
                <span className="absolute -top-px -left-px w-5 h-5 border-t border-l border-[#D4AF37]" />
                <span className="absolute -top-px -right-px w-5 h-5 border-t border-r border-[#D4AF37]" />
                <span className="absolute -bottom-px -left-px w-5 h-5 border-b border-l border-[#D4AF37]" />
                <span className="absolute -bottom-px -right-px w-5 h-5 border-b border-r border-[#D4AF37]" />
            </div>

            {/* Top Spacer for Fixed Header + Coordinate Stamp */}
            <div className="relative z-20 max-w-7xl w-full mx-auto px-6 md:px-12 pt-28 md:pt-32 flex items-center justify-between text-[10px] tracking-[0.3em] uppercase text-white/60">
                <div className="inline-flex items-center gap-2.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#D4AF37] shadow-[0_0_10px_#D4AF37]" />
                    <span className="text-[#E8C868] font-semibold">Sri Lanka &amp; Maldives</span>
                    <span className="hidden sm:inline text-white/30">|</span>
                    <span className="hidden sm:inline">Private DMC &amp; Concierge</span>
                </div>
                <div className="hidden md:flex items-center gap-2 font-mono text-[10px] text-white/55">
                    <Compass className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{scene.coords}</span>
                </div>
            </div>

            {/* Main Editorial Hero Content */}
            <div className="relative z-20 max-w-7xl w-full mx-auto px-6 md:px-12 py-10 md:py-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-end">
                <div className="lg:col-span-8 space-y-6">
                    <div className="inline-flex items-center gap-3 hero-animate-subtitle">
                        <span className="h-px w-10 bg-[#D4AF37]" />
                        <span className="text-[11px] font-bold uppercase tracking-[0.38em] text-[#E8C868]">
                            {t.hero.subtitle}
                        </span>
                    </div>

                    <h1 className="font-serif text-4xl sm:text-5xl md:text-6xl lg:text-[4.5rem] xl:text-[5.25rem] leading-[1.03] tracking-tight text-white hero-animate-title">
                        {t.hero.title_part1}
                        <span className="block mt-1 italic font-light text-transparent bg-clip-text bg-gradient-to-r from-[#F6E29C] via-[#D4AF37] to-[#B68D24]">
                            {t.hero.title_part2}
                        </span>
                    </h1>

                    <p className="text-white/80 text-base md:text-lg max-w-xl font-light leading-relaxed hero-animate-desc">
                        {t.hero.description}
                    </p>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 pt-2 hero-animate-cta">
                        <Link
                            href="/custom-plan"
                            className="group inline-flex items-center justify-center gap-3 px-8 py-4 rounded-full bg-gradient-to-r from-[#D4AF37] via-[#E5C76B] to-[#C89D28] text-[#0B1A17] font-bold text-xs uppercase tracking-[0.22em] shadow-[0_12px_40px_rgba(212,175,55,0.3)] hover:shadow-[0_16px_50px_rgba(212,175,55,0.45)] hover:scale-[1.02] transition-all duration-300"
                        >
                            <span>{t.hero.btn_design}</span>
                            <ArrowUpRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                        </Link>
                        <Link
                            href="/destinations"
                            className="inline-flex items-center justify-center gap-2.5 px-8 py-4 rounded-full bg-white/10 hover:bg-white text-white hover:text-[#0B1A17] border border-white/25 backdrop-blur-md font-semibold text-xs uppercase tracking-[0.22em] transition-all duration-300"
                        >
                            <span>{t.hero.btn_explore}</span>
                        </Link>
                    </div>
                </div>

                {/* Right-Side Editorial Sovereign Card (Desktop) */}
                <div className="hidden lg:flex lg:col-span-4 flex-col justify-end items-end">
                    <div className="w-full max-w-xs rounded-2xl bg-[#0B1A17]/70 backdrop-blur-xl border border-[#D4AF37]/25 p-5 space-y-4 shadow-2xl">
                        <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.25em] text-[#E8C868] font-bold">
                            <span className="inline-flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5" />
                                Now Viewing
                            </span>
                            <span className="font-mono text-white/50">
                                {scene.code} / {String(HERO_SCENES.length).padStart(2, "0")}
                            </span>
                        </div>
                        <div>
                            <p className="font-serif text-xl text-white">{scene.region}</p>
                            <p className="text-xs text-white/70 font-light mt-1 leading-relaxed">
                                {scene.caption}
                            </p>
                        </div>
                        <div className="pt-3 border-t border-white/10 flex items-center gap-2 text-[11px] text-white/75">
                            <ShieldCheck className="w-4 h-4 text-[#D4AF37] shrink-0" />
                            <span>12–15 Private Journeys Monthly · Strict NDA</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* Bottom Interactive Scene Switcher & Sovereign Bar */}
            <div className="relative z-20 w-full border-t border-white/10 bg-[#081311]/75 backdrop-blur-md">
                <div className="max-w-7xl mx-auto px-6 md:px-12 py-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                        {HERO_SCENES.map((item, idx) => {
                            const isActive = idx === activeScene;
                            return (
                                <button
                                    key={item.code}
                                    type="button"
                                    onClick={() => setActiveScene(idx)}
                                    className={`group flex items-center gap-2 px-3.5 py-2 rounded-full text-left transition-all whitespace-nowrap cursor-pointer ${isActive
                                        ? "bg-[#D4AF37]/20 border border-[#D4AF37]/60 text-white"
                                        : "bg-white/5 border border-white/10 text-white/60 hover:text-white hover:bg-white/10"
                                        }`}
                                >
                                    <span className={`font-mono text-[10px] ${isActive ? "text-[#E8C868] font-bold" : "text-white/40"}`}>
                                        {item.code}
                                    </span>
                                    <span className="text-[11px] font-medium tracking-wider uppercase">
                                        {item.region}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="hidden xl:flex items-center gap-5 text-[10px] uppercase tracking-[0.24em] text-white/55">
                        <span>Tarmac VIP Clearance</span>
                        <span className="w-1 h-1 rounded-full bg-[#D4AF37]" />
                        <span>Private Helicopters</span>
                        <span className="w-1 h-1 rounded-full bg-[#D4AF37]" />
                        <span>Estate Buyouts</span>
                    </div>
                </div>
            </div>
        </section>
    );
}
