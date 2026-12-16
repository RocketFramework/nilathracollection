"use client";

import MainLayout from "@/components/layout/MainLayout";
import Hero from "@/components/home/Hero";
import MonthlyAllocationSection from "@/components/home/MonthlyAllocationSection";
import AccreditationSection from "@/components/home/AccreditationSection";
import {
  ArrowRight,
  ArrowUpRight,
  Quote,
  Shield,
  Crown,
  Star,
  ChevronLeft,
  ChevronRight,
  Lock,
  ShieldCheck,
  Plus,
  Minus,
  Plane,
  Compass,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useState, useEffect } from "react";
import { useTranslation } from "@/components/I18nProvider";
import dynamic from "next/dynamic";

const PackagesSection = dynamic(() => import("@/components/home/PackagesSection"), {
  ssr: true,
});

const DestinationsSection = dynamic(() => import("@/components/home/DestinationsSection"), {
  ssr: true,
});

const experienceAssets = [
  { src: "/images/hero_ultra_vip.avif", label: "Private Aviation", note: "Direct tarmac-to-estate helicopter & charter flights" },
  { src: "/images/luxury_transport_fleet_sl_1773073885754.avif", label: "Limo & SUV Fleet", note: "Chauffeured luxury & armored B6/B7 ground convoys" },
  { src: "/images/kandyan_dancers_luxury_welcome_1773073904824.avif", label: "Cultural Welcome", note: "Private royal ceremonies & heritage access" },
  { src: "/images/private_chef_luxury_dining_1773073921412.avif", label: "Bespoke Culinary", note: "Dedicated private chefs, Halal & fine-dining curation" },
  { src: "/images/bespoke_gem_jewelry_experience_1773073939946.avif", label: "Gem Curation", note: "After-hours Ceylon blue sapphire viewings" },
  { src: "/images/luxury_massage_spa_serenity_1773073961558.avif", label: "Ayurvedic Spa", note: "Private holistic wellness masters in-villa" },
  { src: "/images/luxury_bedroom_mountain_view_1773073980186.avif", label: "Sovereign Sanctuary", note: "Full tea-estate bungalow & coastal villa buyouts" },
];

const partnerLogos = [
  { src: "/images/logo/aman.webp", alt: "Aman Resorts", category: "Hotels & Stays" },
  { src: "/images/logo/anantara.webp", alt: "Anantara", category: "Hotels & Stays" },
  { src: "/images/logo/cape-weligama.webp", alt: "Cape Weligama", category: "Hotels & Stays" },
  { src: "/images/logo/tea-trails.webp", alt: "Ceylon Tea Trails", category: "Hotels & Stays" },
  { src: "/images/logo/wild-cost-tent.webp", alt: "Wild Coast Tented Lodge", category: "Hotels & Stays" },
  { src: "/images/logo/jetwinghotels.webp", alt: "Jetwing Hotels", category: "Hotels & Stays" },
  { src: "/images/logo/cinnamon.webp", alt: "Cinnamon Hotels", category: "Hotels & Stays" },
  { src: "/images/logo/shangrilla.webp", alt: "Shangri-La", category: "Hotels & Stays" },
  { src: "/images/logo/marriot.webp", alt: "Marriott", category: "Hotels & Stays" },
  { src: "/images/logo/hilton.webp", alt: "Hilton", category: "Hotels & Stays" },
  { src: "/images/logo/tharu-villas.webp", alt: "Taru Villas", category: "Hotels & Stays" },
  { src: "/images/logo/uga.webp", alt: "Uga Escapes", category: "Hotels & Stays" },
  { src: "/images/logo/kayaam-wellness.webp", alt: "Kayaam Wellness", category: "Wellness & Spa" },
  { src: "/images/logo/senok-air.webp", alt: "Senok Air", category: "Aviation & Helicopter" },
  { src: "/images/logo/aahaasa.webp", alt: "Aahaasa", category: "Aviation & Helicopter" },
  { src: "/images/logo/malkey-rent-car.webp", alt: "Malkey Limo & Chauffeur", category: "Limo & Chauffeur" },
  { src: "/images/logo/srilankapersonalchauffeurs.webp", alt: "Sri Lanka Personal Chauffeurs", category: "Limo & Chauffeur" },
  { src: "/images/logo/sea-adventures.webp", alt: "Sea Adventures", category: "Yacht & Marine" },
  { src: "/images/logo/elite-shield.webp", alt: "Elite Shield Security", category: "VIP Security" },
  { src: "/images/logo/the-one-group.webp", alt: "The One Group", category: "VIP Concierge" },
  { src: "/images/logo/avant-garde.webp", alt: "Avant Garde", category: "VIP Services" },
  { src: "/images/logo/aitken-spense.webp", alt: "Aitken Spence", category: "Luxury Travel" },
  { src: "/images/logo/tea-drop.webp", alt: "Tea Drop", category: "Bespoke Culinary" },
];

const testimonials = [
  {
    quote: "From our private tea estate bungalow buyout near the factory to helicopter transfers for Sigiriya and Yala, every moment was handled seamlessly by Sonali maintaining ultra-luxury standards. All in all, it was a exceptionally well-organized trip.",
    name: "David Montgomery",
    title: "Ultra VIP Traveler",
    location: "London, UK",
    flag: "🇬🇧",
    image: "/images/david_montgomery_tea_estate.webp",
    detailUrl: "/testimonials/david-montgomery"
  },
  {
    quote: "As someone accustomed to global top-tier concierge services, Nilathra surpassed all expectations. Their handling of our family's private aviation, close-protection security detail, and Ultra High Net-Worth privacy across Sri Lanka was flawless.",
    name: "Harrison Vance",
    title: "Forbes-List UHNW Client",
    location: "New York, USA",
    flag: "🇺🇸",
    image: "/images/srilanka_luxury_estate.webp"
  },
  {
    quote: "German precision meets warm island sovereignty. The logistical seamlessness with which Nilathra arranged our twin-island escape between Ceylon's highlands and Maldives overwater sanctuaries set a new standard for luxury travel.",
    name: "Dr. Julian & Clara Von Berg",
    title: "Private Estate & Twin-Island Guest",
    location: "Frankfurt, Germany",
    flag: "🇩🇪",
    image: "/images/dr_julian_clara_nimali.webp",
    detailUrl: "/testimonials/dr-julian-clara-von-berg"
  },
  {
    quote: "An ultra-luxury experience defined by refined elegance and absolute privacy. Villa buyouts in Galle, bespoke private chef dining, and rare gem curations were managed with true French-level art de vivre.",
    name: "Jean-Luc & Camille Laurent",
    title: "Sovereign Sanctuary Guest",
    location: "Paris, France",
    flag: "🇫🇷",
    image: "/images/jean_luc_nimali.webp",
    detailUrl: "/testimonials/jean-luc-camille-laurent"
  },
  {
    quote: "Nilathra handled our multi-generational family retreat with unmatched royal hospitality. Tarmac VIP clearance, direct helicopter transfers, and exclusive resort buyouts made our Ceylon holiday an extraordinary VIP experience.",
    name: "Rajesh & Sunita Singhania",
    title: "VIP Family & Corporate Legacy Client",
    location: "Mumbai, India",
    flag: "🇮🇳",
    image: "/images/colombo_morning_drone.avif"
  }
];

function TestimonialsSection() {
  const dict = useTranslation();
  const t = dict?.testimonials || {};
  const [activeIdx, setActiveIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const defaultList = testimonials;
  const currentDictItem = t.items && t.items[activeIdx] ? t.items[activeIdx] : null;
  const currentFallback = defaultList[activeIdx % defaultList.length];

  const currentQuote = currentDictItem?.quote || currentFallback.quote;
  const currentName = currentDictItem?.name || currentFallback.name;
  const currentTitle = currentDictItem?.title || currentFallback.title;
  const currentLocation = currentDictItem?.location || currentFallback.location;
  const currentFlag = currentFallback.flag;
  const currentImage = currentFallback.image;
  const currentDetailUrl = currentFallback.detailUrl;
  const totalCount = t.items?.length || defaultList.length;

  useEffect(() => {
    if (isPaused) return;
    const timer = setInterval(() => {
      setActiveIdx((prev) => (prev + 1) % totalCount);
    }, 14000);
    return () => clearInterval(timer);
  }, [isPaused, totalCount]);

  return (
    <section
      className="py-28 bg-[#0B1A17] text-white px-6 md:px-12 overflow-hidden relative"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Ambient Gold Aura */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-24 -left-24 w-[420px] h-[420px] rounded-full bg-[#D4AF37]/10 blur-[120px]" />
        <div className="absolute -bottom-24 -right-24 w-[420px] h-[420px] rounded-full bg-emerald-500/10 blur-[120px]" />
      </div>

      <div className="max-w-6xl mx-auto relative z-10 space-y-14">
        <div className="text-center space-y-3">
          <span className="inline-flex items-center gap-3 text-[#E8C868] text-[10px] font-bold uppercase tracking-[0.42em]">
            <span className="h-px w-8 bg-[#D4AF37]/60" />
            {t.subtitle || "Global Sovereign Experiences & UHNW Reviews"}
            <span className="h-px w-8 bg-[#D4AF37]/60" />
          </span>
        </div>

        {/* Confidentiality & NDA Charter Plaque */}
        <div className="max-w-4xl mx-auto rounded-2xl bg-white/[0.04] border border-[#D4AF37]/25 backdrop-blur-md p-6 md:p-7 space-y-3.5 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2.5 text-[#E8C868] font-bold uppercase tracking-[0.2em] text-[11px]">
              <Lock size={15} />
              <span>{t.nda_title || "Sovereign Discretion & Strict NDA Charter"}</span>
            </div>
            <span className="text-[10px] text-[#E8C868] uppercase tracking-widest font-semibold px-3 py-1 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/30">
              {t.nda_badge || "UHNW Privacy Protocol"}
            </span>
          </div>
          <p className="font-serif italic font-light text-white/85 text-sm md:text-base leading-relaxed">
            &ldquo;{t.nda_quote || "Over 95% of Nilathra Collection's Ultra-VIP and Sovereign journeys operate under strict Non-Disclosure Agreements (NDAs). To preserve the privacy, security, and total anonymity of our Forbes-list, royal, and high-profile clientele, we never publish guest identities, flight manifests, or reviews without explicit written authorization. The select experiences featured below are published with prior written authorization."}&rdquo;
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-between gap-3 text-[11px] text-white/60 border-t border-white/10">
            <span className="flex items-center gap-1.5 text-[#E8C868]/90 font-medium">
              <ShieldCheck size={14} /> {t.nda_peer_note || "Confidential Peer Verification Available for Family Offices & Advisors"}
            </span>
            <Link
              href="/contact?topic=nda-reference-request"
              className="text-[#E8C868] hover:text-white underline underline-offset-4 tracking-wider uppercase text-[10px] font-bold transition-colors"
            >
              {t.nda_request || "Request NDA Peer Reference"} &rarr;
            </Link>
          </div>
        </div>

        {/* Split Portrait + Quote Editorial Showcase */}
        <div className="rounded-3xl bg-white/[0.03] border border-white/10 p-8 md:p-12 shadow-2xl">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeIdx}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -14 }}
              transition={{ duration: 0.45 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center"
            >
              {/* Visual Portrait Frame */}
              <div className="lg:col-span-4">
                <div className="relative aspect-[4/5] w-full max-w-xs mx-auto rounded-2xl overflow-hidden border border-[#D4AF37]/35 shadow-2xl">
                  <Image
                    src={currentImage}
                    alt={currentName}
                    fill
                    className="object-cover"
                    sizes="(max-width: 1024px) 100vw, 320px"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B1A17]/90 via-transparent to-transparent" />
                  <div className="absolute bottom-4 left-4 right-4">
                    <p className="font-serif text-lg text-white font-semibold flex items-center gap-2">
                      {currentName} <span className="text-base">{currentFlag}</span>
                    </p>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-[#E8C868] mt-0.5">
                      {currentLocation}
                    </p>
                  </div>
                </div>
              </div>

              {/* Quote Copy */}
              <div className="lg:col-span-8 space-y-6 text-left">
                <Quote className="text-[#D4AF37]/60" size={42} />
                <blockquote className="font-serif text-2xl md:text-3xl lg:text-[2.1rem] leading-relaxed italic font-light text-white/95">
                  &ldquo;{currentQuote}&rdquo;
                </blockquote>
                <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/10">
                  <div>
                    <p className="text-xs uppercase tracking-[0.25em] text-[#E8C868] font-bold">
                      {currentTitle}
                    </p>
                    <p className="text-xs text-white/55 mt-0.5">{currentLocation}</p>
                  </div>
                  {currentDetailUrl && (
                    <Link
                      href={currentDetailUrl}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#D4AF37]/15 hover:bg-[#D4AF37] text-[#E8C868] hover:text-[#0B1A17] border border-[#D4AF37]/40 text-[11px] uppercase tracking-[0.2em] font-bold transition-all duration-300"
                    >
                      <span>{t.read_full || "Read Full Journey & Testimonial"}</span>
                      <ArrowRight size={14} />
                    </Link>
                  )}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

          {/* Controls */}
          <div className="flex items-center justify-between gap-4 mt-10 pt-6 border-t border-white/10">
            <span className="font-mono text-xs text-white/45">
              {String(activeIdx + 1).padStart(2, "0")} / {String(totalCount).padStart(2, "0")}
            </span>

            <div className="flex gap-2">
              {testimonials.map((_, idx) => (
                <button
                  key={idx}
                  onClick={() => setActiveIdx(idx)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    idx === activeIdx ? "w-10 bg-[#D4AF37]" : "w-2.5 bg-white/25 hover:bg-white/50"
                  }`}
                  aria-label={`Go to slide ${idx + 1}`}
                />
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={() => setActiveIdx((prev) => (prev - 1 + totalCount) % totalCount)}
                className="p-2.5 rounded-full border border-white/20 hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors cursor-pointer"
                aria-label="Previous review"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                onClick={() => setActiveIdx((prev) => (prev + 1) % totalCount)}
                className="p-2.5 rounded-full border border-white/20 hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors cursor-pointer"
                aria-label="Next review"
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function formatPartnerName(src: string) {
  const fileName = src.split('/').pop()?.split('.')[0] || '';
  return fileName
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function PartnerMarquee() {
  const duplicatedLogos = [...partnerLogos, ...partnerLogos];
  return (
    <div className="relative w-full overflow-hidden py-9 bg-white/70 border-y border-[#0B1A17]/10">
      <div className="absolute inset-y-0 left-0 w-24 md:w-48 bg-gradient-to-r from-[#F6F3EC] to-transparent z-10 pointer-events-none" />
      <div className="absolute inset-y-0 right-0 w-24 md:w-48 bg-gradient-to-l from-[#F6F3EC] to-transparent z-10 pointer-events-none" />

      <div className="flex gap-20 items-center flex-row flex-nowrap animate-marquee hover:pause-marquee min-w-max" id="partner-marquee-track">
        {duplicatedLogos.map((logo, index) => {
          const partnerName = formatPartnerName(logo.src);
          return (
            <div
              key={`${logo.alt}-${index}`}
              id={`partner-logo-${logo.alt.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${index}`}
              className="relative flex-shrink-0 flex flex-col items-center justify-start pt-1.5 w-44 h-24 group cursor-pointer"
            >
              <div className="relative w-36 h-16 transition-all duration-500 filter grayscale opacity-65 group-hover:filter-none group-hover:opacity-100 group-hover:scale-105">
                <Image
                  src={logo.src}
                  alt={logo.alt}
                  fill
                  style={{ objectFit: 'contain' }}
                  className="object-contain"
                  sizes="180px"
                />
              </div>
              <span className="text-[9px] tracking-[0.22em] uppercase font-bold text-[#0B1A17]/40 group-hover:text-[#B38B1D] transition-all duration-300 pointer-events-none whitespace-nowrap mt-2.5">
                {partnerName}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function ExperienceGallery() {
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentIndex((prev) => (prev + 1) % experienceAssets.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const current = experienceAssets[currentIndex];

  return (
    <div className="w-full space-y-4">
      <div className="relative w-full h-[460px] md:h-[580px] rounded-2xl overflow-hidden bg-[#0B1A17] shadow-[0_30px_80px_rgba(11,26,23,0.18)] border border-[#D4AF37]/20">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentIndex}
            className="absolute inset-0 w-full h-full"
            initial={{ opacity: 0, scale: 1.05 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          >
            <Image
              src={current.src}
              alt={`${current.label} — ${current.note}`}
              fill
              className="object-cover"
              priority={currentIndex === 0}
              sizes="(max-width: 768px) 100vw, 50vw"
              quality={75}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#081311]/90 via-[#081311]/20 to-transparent flex items-end p-7 md:p-10">
              <div className="w-full flex items-end justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-3">
                    <span className="text-[#E8C868] font-serif italic text-xl">
                      {String(currentIndex + 1).padStart(2, '0')}
                    </span>
                    <span className="h-px w-8 bg-[#D4AF37]/60" />
                    <span className="text-white text-xs tracking-[0.24em] uppercase font-semibold">
                      {current.label}
                    </span>
                  </div>
                  <p className="text-white/75 text-xs md:text-sm font-light max-w-md">
                    {current.note}
                  </p>
                </div>
                <span className="hidden sm:inline font-mono text-[11px] text-white/45">
                  / {String(experienceAssets.length).padStart(2, '0')}
                </span>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Interactive Chapter Selector Pills */}
      <div className="flex flex-wrap gap-2">
        {experienceAssets.map((item, idx) => (
          <button
            key={item.label}
            type="button"
            onClick={() => setCurrentIndex(idx)}
            className={`px-3 py-1.5 rounded-full text-[10px] uppercase tracking-[0.18em] font-semibold transition-all cursor-pointer ${
              idx === currentIndex
                ? "bg-[#0B1A17] text-[#E8C868] border border-[#D4AF37]/50 shadow-sm"
                : "bg-[#F6F3EC] text-[#0B1A17]/60 border border-[#0B1A17]/10 hover:border-[#D4AF37]/50 hover:text-[#0B1A17]"
            }`}
          >
            {String(idx + 1).padStart(2, "0")} · {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function HomeClient() {
  const t = useTranslation();
  const [openFaqIdx, setOpenFaqIdx] = useState<number>(0);

  const faqItems = t.home.faqs || [
    {
      q: "What makes Nilathra's Ultra VIP package different from standard luxury travel?",
      a: "Standard luxury focus on hotels; Ultra VIP focus on sovereignty. We provide jet-side tarmac clearance, standby helicopters, and total estate buyouts. You don't just stay in a hotel; you own the property for the duration of your stay, supported by a 6-member chef team and absolute security detail."
    },
    {
      q: "How does Nilathra ensure the security of international high-profile guests?",
      a: "We employ highly trained Close Protection Details (CPD) and utilize B6/B7 armored vehicles for ground movement. Our logistical planning ensures discreet entry and exit points, and we work under strict Non-Disclosure Agreements (NDAs) to protect our clients' identities at all times."
    },
    {
      q: "Can I customize a journey that blends different luxury tiers?",
      a: "Absolutely. Our 'Mixed Collection' is specifically designed for total fluidity. You might choose Ultra VIP transport with Luxury Collection resort stays, or balance the intensity of cultural exploration with the serenity of a 5-star spa retreat. We architect the masterplan around your specific rhythm."
    },
    {
      q: "Is Sri Lanka a suitable destination for family luxury travel?",
      a: "Sri Lanka is exceptional for families. Our Premium and Luxury plans offer spacious multi-room suites, child-friendly logistics, and curated educational experiences such as turtle hatchery visits and junior ranger safari programs, all managed with 24/7 driver-guide support."
    },
    {
      q: "What is the best time of year to visit Sri Lanka for a luxury escape?",
      a: "Sri Lanka is a year-round destination thanks to its dual monsoon system. For the South and West coasts (Galle, Colombo, Yala), the ideal window is December to April. For the East coast and ancient cities, May to September offers pristine weather. We adjust your itinerary to match the best seasonal horizons."
    }
  ];

  return (
    <MainLayout>
      <Hero />

      {/* 1. Sovereign Partner Network Gallery */}
      <section className="py-20 bg-[#F6F3EC] text-[#0B1A17] relative overflow-hidden">
        <div className="max-w-7xl mx-auto px-6 md:px-12 mb-12 flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <span className="inline-flex items-center gap-2.5 text-[#B38B1D] text-[10px] font-black uppercase tracking-[0.4em]">
              <span className="h-px w-8 bg-[#D4AF37]" />
              {t.home.partners_subtitle}
            </span>
            <h2 className="font-serif text-3xl md:text-5xl text-[#0B1A17] leading-tight">
              {t.home.partners_title}
            </h2>
          </div>
          <p className="text-[#0B1A17]/65 max-w-md font-light leading-relaxed text-sm">
            {t.home.partners_desc}
          </p>
        </div>
        <PartnerMarquee />
      </section>

      {/* 1.5 Private Monthly Allocation Ledger (Tactful Scarcity) */}
      <MonthlyAllocationSection />

      {/* 2. Editorial Brand Story & Interactive 7-Chapter Experience Showcase */}
      <section className="py-28 px-6 md:px-12 bg-white relative overflow-hidden">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-16 items-center">
          <motion.div
            initial={{ opacity: 0, x: -20 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true }}
            className="lg:col-span-5 space-y-8"
          >
            <div className="space-y-3">
              <span className="inline-flex items-center gap-2.5 text-[#B38B1D] text-[10px] font-black uppercase tracking-[0.4em]">
                <span className="h-px w-8 bg-[#D4AF37]" />
                {t.home.brand_subtitle}
              </span>
              <h2 className="font-serif text-4xl md:text-5xl text-[#0B1A17] leading-[1.1]">
                {t.home.brand_title}
              </h2>
            </div>

            <div className="space-y-5 text-[#0B1A17]/70 font-light leading-relaxed text-base md:text-lg">
              <p>{t.home.brand_p1}</p>
              <p>{t.home.brand_p2}</p>
              <p>{t.home.brand_p3}</p>
            </div>

            {/* Editorial Metrics Strip */}
            <div className="grid grid-cols-3 gap-6 pt-6 border-t border-[#0B1A17]/10">
              <div>
                <p className="font-serif text-3xl md:text-4xl text-[#0B1A17]">12+</p>
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#0B1A17]/50 font-bold mt-1">
                  {t.home.years}
                </p>
              </div>
              <div>
                <p className="font-serif text-3xl md:text-4xl text-[#B38B1D]">95%+</p>
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#0B1A17]/50 font-bold mt-1">
                  Under Strict NDA
                </p>
              </div>
              <div>
                <p className="font-serif text-3xl md:text-4xl text-[#0B1A17]">24/7</p>
                <p className="text-[10px] uppercase tracking-[0.2em] text-[#0B1A17]/50 font-bold mt-1">
                  Director Desk
                </p>
              </div>
            </div>
          </motion.div>

          <div className="lg:col-span-7">
            <ExperienceGallery />
          </div>
        </div>
      </section>

      {/* 3. Official Government & Tourism Board Accreditation */}
      <AccreditationSection />

      {/* 4. The Nilathra Standard — Deep Obsidian-Emerald Editorial Monolith */}
      <section className="py-28 px-6 md:px-12 bg-[#0B1A17] text-white relative overflow-hidden">
        <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[700px] h-[300px] bg-[#D4AF37]/10 blur-[140px]" />
        <div className="max-w-7xl mx-auto relative z-10">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8 mb-20">
            <div className="space-y-4 max-w-2xl">
              <span className="inline-flex items-center gap-2.5 text-[#E8C868] text-[10px] font-black uppercase tracking-[0.4em]">
                <span className="h-px w-8 bg-[#D4AF37]" />
                {t.home.stand_subtitle}
              </span>
              <h2 className="font-serif text-4xl md:text-6xl leading-[1.06]">
                {t.home.stand_title}
              </h2>
            </div>
            <p className="text-white/65 max-w-md font-light leading-relaxed text-sm md:text-base">
              {t.home.stand_desc}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                numeral: "I",
                title: t.home.stand_card1_title || "Unyielding Reliability",
                icon: Shield,
                text: t.home.stand_card1_text || "In an unpredictable world, Nilathra stands as your constant. We maintain direct relationships with every vendor, from private jet handlers to boutique estate owners. This ensures that every promise made is a promise kept, backed by 24/7 on-ground logistical support and real-time response teams."
              },
              {
                numeral: "II",
                title: t.home.stand_card2_title || "Sovereign Exclusivity",
                icon: Crown,
                text: t.home.stand_card2_text || "Privacy is the ultimate luxury. Our Ultra VIP and Luxury collections are built around the concept of the 'Sovereign Sanctuary'. We specialize in property buyouts, private transport lanes, and absolute identity protection, ensuring your presence on the island remains as discreet as you desire."
              },
              {
                numeral: "III",
                title: t.home.stand_card3_title || "Absolute Authenticity",
                icon: Star,
                text: t.home.stand_card3_text || "We reject the generic. Every Nilathra journey is infused with the genuine spirit of Sri Lanka. Whether it's a private Kandyan dance performance at your hotel or a sunrise meditation session with a local monk, our experiences are curated to provide deep, meaningful connections to the island's heritage."
              }
            ].map((item, idx) => (
              <motion.div
                key={item.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.1 }}
                className="group relative rounded-2xl bg-white/[0.03] border border-white/10 hover:border-[#D4AF37]/45 p-8 md:p-10 transition-all duration-500 overflow-hidden"
              >
                <span className="absolute top-6 right-8 font-serif italic text-6xl text-[#D4AF37]/10 group-hover:text-[#D4AF37]/25 transition-colors select-none">
                  {item.numeral}
                </span>
                <div className="w-12 h-12 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#E8C868] mb-7">
                  <item.icon size={22} />
                </div>
                <h3 className="text-2xl font-serif text-white mb-4 group-hover:text-[#E8C868] transition-colors">
                  {item.title}
                </h3>
                <p className="text-white/65 font-light leading-relaxed text-sm">
                  {item.text}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* 5. Split-Screen Indian Ocean Twin-Island Feature (Sri Lanka × Maldives) */}
      <section className="relative bg-[#102420] text-white overflow-hidden">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 relative min-h-[340px] lg:min-h-[480px]">
            <Image
              src="/images/maldives_luxury_villa.webp"
              alt="Maldives overwater villa extension paired with Sri Lanka"
              fill
              className="object-cover"
              sizes="(max-width: 1024px) 100vw, 50vw"
            />
            <div className="absolute inset-0 bg-gradient-to-t lg:bg-gradient-to-r from-[#102420] via-transparent to-transparent" />
            <div className="absolute bottom-6 left-6 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#081311]/75 backdrop-blur-md border border-[#D4AF37]/35 text-[11px] text-[#E8C868] font-semibold tracking-wider uppercase">
              <Plane className="w-3.5 h-3.5" />
              <span>75 Min Direct Hop · Male&apos; Concierge Desk</span>
            </div>
          </div>

          <div className="lg:col-span-6 p-8 md:p-14 lg:p-16 flex flex-col justify-center space-y-6">
            <span className="inline-flex items-center gap-2.5 text-[#E8C868] text-[10px] font-black uppercase tracking-[0.35em]">
              <span className="h-px w-8 bg-[#D4AF37]" />
              {t.home.twin_subtitle || "Twin-Island Sovereignty"}
            </span>
            <h3 className="font-serif text-3xl md:text-4xl lg:text-5xl text-white leading-tight">
              {t.home.twin_title || "Ceylon Heritage & Maldives Overwater Escapes"}
            </h3>
            <p className="text-white/75 text-sm md:text-base font-light leading-relaxed max-w-xl">
              {t.home.twin_desc || "Combine Sri Lanka's wildlife safaris, tea estates, and ancient fortresses with private overwater villa retreats in the Maldives. Coordinated seamlessly through our Male' desk."}
            </p>
            <div className="pt-2">
              <Link
                href="/contact?plan=maldives-extension"
                className="group inline-flex items-center gap-3 px-8 py-4 bg-gradient-to-r from-[#D4AF37] to-[#E5C76B] text-[#0B1A17] font-bold uppercase tracking-[0.2em] text-xs rounded-full hover:shadow-[0_12px_35px_rgba(212,175,55,0.35)] transition-all"
              >
                <span>{t.home.twin_btn || "Explore Maldives Extension"}</span>
                <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* 6. Curated Collections */}
      <PackagesSection />

      {/* 7. Magazine Editorial Feature & Journal Callout */}
      <section className="py-28 px-6 md:px-12 bg-[#F6F3EC] border-y border-[#0B1A17]/10">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-14 items-center">
          <div className="lg:col-span-6 space-y-6">
            <span className="inline-flex items-center gap-2.5 text-[#B38B1D] text-[10px] font-black uppercase tracking-[0.38em]">
              <Compass className="w-3.5 h-3.5" />
              Sovereign Curation
            </span>
            <h2 className="text-3xl md:text-5xl font-serif text-[#0B1A17] leading-[1.1]">
              {t.home.seo_subtitle}{" "}
              <span className="text-[#B38B1D] italic block mt-1">{t.home.seo_title2}</span>
            </h2>
            <p className="text-[#0B1A17]/70 font-light leading-relaxed text-base">
              {t.home.seo_p1}
            </p>
            <div className="space-y-4 text-[#0B1A17]/65 font-light text-sm leading-relaxed border-l-2 border-[#D4AF37]/50 pl-6">
              <p>{t.home.seo_p2}</p>
              <p>{t.home.seo_p3}</p>
            </div>
            <div className="flex flex-wrap gap-2.5 pt-2">
              {["VIP Concierge", "Private Jet Charters", "Security Detail", "Luxury Villa Buyouts"].map((service) => (
                <span
                  key={service}
                  className="px-4 py-2 bg-white rounded-full text-[10px] font-bold uppercase tracking-[0.18em] text-[#0B1A17] border border-[#0B1A17]/10 shadow-xs"
                >
                  {service}
                </span>
              ))}
            </div>
            <div className="pt-2">
              <Link
                href="/blog"
                className="inline-flex items-center gap-2.5 text-[#0B1A17] hover:text-[#B38B1D] font-bold uppercase tracking-[0.24em] text-[11px] group transition-colors"
              >
                <span>{t.home.read_journal}</span>
                <ArrowRight size={15} className="transition-transform group-hover:translate-x-1.5" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="grid grid-cols-2 gap-4">
              <div className="relative aspect-[3/4] rounded-2xl overflow-hidden shadow-xl">
                <Image
                  src="/images/castlereach.webp"
                  alt="Hatton tea-estate bungalow overlooking Castlereagh Reservoir"
                  fill
                  className="object-cover hover:scale-105 transition-transform duration-700"
                  sizes="(max-width: 1024px) 50vw, 25vw"
                />
              </div>
              <div className="space-y-4 pt-8">
                <div className="relative aspect-[4/3] rounded-2xl overflow-hidden shadow-xl">
                  <Image
                    src="/images/amangalla-galle.webp"
                    alt="Heritage luxury sanctuary in Galle Fort"
                    fill
                    className="object-cover hover:scale-105 transition-transform duration-700"
                    sizes="(max-width: 1024px) 50vw, 25vw"
                  />
                </div>
                <div className="rounded-2xl bg-[#0B1A17] text-white p-6 space-y-2 shadow-xl border border-[#D4AF37]/25">
                  <p className="text-[10px] uppercase tracking-[0.28em] text-[#E8C868] font-bold">
                    Featured Journal
                  </p>
                  <p className="font-serif text-lg leading-snug">
                    Bespoke 5–14-Day Itineraries for Dubai Families
                  </p>
                  <Link
                    href="/blog/bespoke-5-14-day-itineraries-for-dubai-families"
                    className="inline-flex items-center gap-1.5 text-[11px] uppercase tracking-[0.2em] text-[#E8C868] hover:text-white pt-1 font-semibold"
                  >
                    Read Article <ArrowUpRight size={13} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8. Destinations */}
      <DestinationsSection />

      {/* 9. Travel Architecture — 4 Numbered Editorial Pillars */}
      <section className="py-28 px-6 md:px-12 bg-[#F6F3EC] border-t border-[#0B1A17]/10 relative overflow-hidden">
        <div className="max-w-6xl mx-auto space-y-16">
          <div className="text-center space-y-4 max-w-3xl mx-auto">
            <span className="inline-flex items-center gap-3 text-[#B38B1D] text-[10px] font-black uppercase tracking-[0.4em]">
              <span className="h-px w-8 bg-[#D4AF37]" />
              {t.home.guide_subtitle}
              <span className="h-px w-8 bg-[#D4AF37]" />
            </span>
            <h2 className="font-serif text-3xl md:text-5xl text-[#0B1A17] leading-tight">
              {t.home.guide_title}
            </h2>
            <p className="text-[#0B1A17]/70 font-serif italic text-lg leading-relaxed pt-2">
              {t.home.guide_p1}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[
              { title: t.home.guide_card1_title, desc: t.home.guide_card1_desc, label: "01" },
              { title: t.home.guide_card2_title, desc: t.home.guide_card2_desc, label: "02" },
              { title: t.home.guide_card3_title, desc: t.home.guide_card3_desc, label: "03" },
              { title: t.home.guide_card4_title, desc: t.home.guide_card4_desc, label: "04" },
            ].map((card, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: idx * 0.08 }}
                viewport={{ once: true }}
                className="bg-white border border-[#0B1A17]/10 p-9 rounded-2xl hover:border-[#D4AF37]/60 hover:shadow-[0_24px_60px_rgba(11,26,23,0.08)] transition-all duration-500 group relative overflow-hidden"
              >
                <div className="flex items-start justify-between gap-4 mb-4">
                  <span className="font-mono text-xs font-bold tracking-[0.25em] text-[#B38B1D] px-3 py-1 rounded-full bg-[#F6F3EC] border border-[#D4AF37]/30">
                    {card.label}
                  </span>
                </div>
                <h3 className="font-serif text-2xl text-[#0B1A17] mb-3 group-hover:text-[#B38B1D] transition-colors">
                  {card.title}
                </h3>
                <p className="text-[#0B1A17]/65 leading-relaxed text-sm font-light">
                  {card.desc}
                </p>
              </motion.div>
            ))}
          </div>

          <p className="text-[#0B1A17]/65 font-light leading-relaxed text-sm max-w-3xl mx-auto text-center border-t border-[#0B1A17]/10 pt-10">
            {t.home.guide_p2}
          </p>
        </div>
      </section>

      {/* 10. Interactive Editorial FAQ Accordion */}
      <section className="py-28 px-6 md:px-12 bg-white">
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-14 space-y-3">
            <span className="inline-flex items-center gap-3 text-[#B38B1D] text-[10px] font-black uppercase tracking-[0.4em]">
              <span className="h-px w-8 bg-[#D4AF37]" />
              {t.home.faq_subtitle}
              <span className="h-px w-8 bg-[#D4AF37]" />
            </span>
            <h2 className="font-serif text-3xl md:text-5xl text-[#0B1A17]">{t.home.faq_title}</h2>
            <p className="text-[#0B1A17]/60 font-light text-sm md:text-base max-w-2xl mx-auto">
              {t.home.faq_desc}
            </p>
          </div>

          <div className="divide-y divide-[#0B1A17]/10 border-y border-[#0B1A17]/10">
            {faqItems.map((item: any, idx: number) => {
              const isOpen = openFaqIdx === idx;
              return (
                <div key={idx} className="py-6">
                  <button
                    type="button"
                    onClick={() => setOpenFaqIdx(isOpen ? -1 : idx)}
                    className="w-full flex items-center justify-between gap-6 text-left group cursor-pointer"
                  >
                    <h3 className="font-serif text-lg md:text-xl text-[#0B1A17] group-hover:text-[#B38B1D] transition-colors flex items-baseline gap-3">
                      <span className="font-mono text-xs text-[#B38B1D] font-bold">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span>{item.q}</span>
                    </h3>
                    <span className={`shrink-0 w-8 h-8 rounded-full border flex items-center justify-center transition-colors ${isOpen ? "bg-[#0B1A17] border-[#0B1A17] text-[#E8C868]" : "border-[#0B1A17]/20 text-[#0B1A17]/60 group-hover:border-[#D4AF37]"}`}>
                      {isOpen ? <Minus size={14} /> : <Plus size={14} />}
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.3 }}
                        className="overflow-hidden"
                      >
                        <p className="pt-4 pl-8 pr-8 text-[#0B1A17]/70 text-sm md:text-base font-light leading-relaxed">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 11. Sovereign Testimonials & NDA Charter */}
      <TestimonialsSection />

      {/* 12. Full-Bleed Architectural Finale CTA */}
      <section className="relative py-32 px-6 md:px-12 bg-[#081311] text-white overflow-hidden">
        <Image
          src="/images/luxury_resort_sunset.avif"
          alt="Begin your bespoke Sri Lanka journey with Nilathra Collection"
          fill
          className="object-cover opacity-35 pointer-events-none"
          sizes="100vw"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#081311] via-[#081311]/70 to-[#081311]/90" />

        <div className="relative z-10 max-w-4xl mx-auto rounded-3xl border border-[#D4AF37]/30 bg-[#0B1A17]/65 backdrop-blur-xl p-10 md:p-20 text-center space-y-7 shadow-2xl">
          <span className="inline-flex items-center gap-3 text-[#E8C868] text-[10px] font-black uppercase tracking-[0.42em]">
            <span className="h-px w-8 bg-[#D4AF37]" />
            {t.home.cta_subtitle}
            <span className="h-px w-8 bg-[#D4AF37]" />
          </span>
          <h2 className="font-serif text-4xl sm:text-5xl md:text-6xl leading-[1.06] text-white">
            {t.home.cta_title}
          </h2>
          <p className="text-white/75 text-base md:text-lg max-w-2xl mx-auto font-light leading-relaxed">
            {t.home.cta_desc}
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <Link
              href="/custom-plan"
              className="group inline-flex items-center justify-center gap-3 px-10 py-4 rounded-full bg-gradient-to-r from-[#D4AF37] via-[#E5C76B] to-[#C89D28] text-[#0B1A17] font-bold text-xs uppercase tracking-[0.22em] shadow-[0_14px_40px_rgba(212,175,55,0.35)] hover:scale-[1.02] transition-all"
            >
              <span>{t.home.cta_btn1}</span>
              <ArrowUpRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
            </Link>
            <Link
              href="/contact"
              className="inline-flex items-center justify-center px-10 py-4 rounded-full border border-white/30 bg-white/5 hover:bg-white text-white hover:text-[#0B1A17] font-semibold text-xs uppercase tracking-[0.22em] transition-all"
            >
              {t.home.cta_btn2}
            </Link>
          </div>
        </div>
      </section>

      {/* Structured Data (Schema.org) */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "TravelAgency",
            "@id": "https://www.nilathra.com/#organization",
            "name": "Nilathra Collection",
            "description": "The best travel agency in Sri Lanka specializing in luxury, curated, and VIP travel experiences.",
            "url": "https://www.nilathra.com",
            "telephone": "+94777278282",
            "address": {
              "@type": "PostalAddress",
              "streetAddress": "2nd Floor, No, Lotus Tower, 275 Nawala Rd",
              "addressLocality": "Sri Jayawardenepura Kotte",
              "addressRegion": "Western Province",
              "postalCode": "10250",
              "addressCountry": "LK"
            },
            "image": "https://www.nilathra.com/images/luxury_resort_sunset.avif",
            "priceRange": "$$$$$"
          }),
        }}
      />
    </MainLayout>
  );
}
