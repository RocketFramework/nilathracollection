"use client";

import Image from "next/image";
import { motion } from "framer-motion";
import { ShieldCheck, Award, Building2, CheckCircle2, Plane, ExternalLink } from "lucide-react";
import { useTranslation } from "@/components/I18nProvider";
import TripAdvisorWidget from "@/components/home/TripAdvisorWidget";

export default function AccreditationSection() {
  const dict = useTranslation();
  const acc = dict?.home?.accreditation || {};

  return (
    <section
      id="accreditation-section"
      className="py-20 px-6 md:px-12 bg-gradient-to-b from-white via-[#FAF9F6] to-white relative overflow-hidden border-t border-brand-charcoal/5"
    >
      {/* Subtle background luxury glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-brand-gold/5 rounded-full blur-[120px] pointer-events-none" />

      <div className="max-w-7xl mx-auto relative z-10">
        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-16 space-y-4">
          <span className="text-brand-gold text-[10px] font-black uppercase tracking-[0.4em] block">
            {acc.subtitle || "Official Licensing & Accreditation"}
          </span>
          <h2 className="font-serif text-3xl md:text-5xl text-brand-green">
            {acc.title || "Accredited & Registered Agency"}
          </h2>
          <p className="text-brand-charcoal/70 font-light leading-relaxed text-sm md:text-base">
            {acc.description || "Nilathra Collection operates under strict regulatory compliance and official licensing, guaranteeing absolute legitimacy, client protection, and sovereign quality standards across Sri Lanka."}
          </p>
        </div>

        {/* Accreditation Cards Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-7 max-w-7xl mx-auto">
          {/* Card 1: Sri Lanka Tourist Board Authority Registered Agency */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5 }}
            id="accreditation-card-sltda"
            className="bg-white/80 backdrop-blur-sm border border-brand-gold/20 p-8 rounded-xl shadow-xl hover:shadow-2xl hover:border-brand-gold/50 transition-all duration-300 flex flex-col items-center text-center gap-6 group"
          >
            <div className="relative shrink-0 w-32 h-32 md:w-36 md:h-36 flex items-center justify-center p-3 bg-neutral-50 rounded-full border border-neutral-100 shadow-inner group-hover:scale-105 transition-transform duration-300">
              <Image
                src="/images/accreditation/sltda_registered_agency.png"
                alt={acc.sltda_title || "Sri Lanka Tourism Development Authority Registered Agency"}
                width={144}
                height={144}
                className="object-contain max-h-full"
                priority
              />
            </div>

            <div className="space-y-3.5 flex-1 flex flex-col items-center w-full min-w-0">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-gold/10 border border-brand-gold/30 text-brand-gold text-[11px] font-bold uppercase tracking-wider">
                <Award size={14} />
                <span>{acc.sltda_badge || "SLTDA Registered Agency"}</span>
              </div>
              <h3 className="font-serif text-xl md:text-2xl text-brand-green font-bold">
                {acc.sltda_title || "Sri Lanka Tourism Development Authority"}
              </h3>
              <div className="inline-flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-lg bg-[#FAF9F6] border border-brand-gold/30 max-w-full">
                <span className="text-[9px] font-bold uppercase tracking-wider text-brand-charcoal/60">
                  {acc.sltda_license_label || "SLTDA License No."}
                </span>
                <span className="font-mono text-[11px] font-bold text-brand-green tracking-tight break-all">
                  SLTDA/SQA/PRO/TA/01274
                </span>
              </div>
              <p className="text-brand-charcoal/70 text-xs md:text-sm font-light leading-relaxed">
                {acc.sltda_desc || "Officially licensed Inbound Tour Operator registered under the Sri Lanka Tourism Development Authority (SLTDA)."}
              </p>

              <ul className="space-y-2 pt-4 mt-auto border-t border-neutral-100 text-xs text-brand-charcoal/80 w-full text-left">
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-brand-gold shrink-0 mt-0.5" />
                  <span>{acc.sltda_bullet1 || "Licensed Destination Management Company"}</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-brand-gold shrink-0 mt-0.5" />
                  <span>{acc.sltda_bullet2 || "Certified High Safety & Service Standards"}</span>
                </li>
              </ul>
            </div>
          </motion.div>

          {/* Card 2: Sri Lanka Government Registered Company */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.12 }}
            id="accreditation-card-gov"
            className="bg-white/80 backdrop-blur-sm border border-brand-gold/20 p-8 rounded-xl shadow-xl hover:shadow-2xl hover:border-brand-gold/50 transition-all duration-300 flex flex-col items-center text-center gap-6 group"
          >
            <div className="relative shrink-0 w-32 h-32 md:w-36 md:h-36 flex items-center justify-center p-3 bg-neutral-50 rounded-full border border-neutral-100 shadow-inner group-hover:scale-105 transition-transform duration-300">
              <Image
                src="/images/accreditation/sl_gov_registered_company.png"
                alt={acc.gov_title || "Sri Lanka Government Registered Company"}
                width={144}
                height={144}
                className="object-contain max-h-full"
                priority
              />
            </div>

            <div className="space-y-3.5 flex-1 flex flex-col items-center w-full min-w-0">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-green/10 border border-brand-green/30 text-brand-green text-[11px] font-bold uppercase tracking-wider">
                <Building2 size={14} />
                <span>{acc.gov_badge || "Government Registered Company"}</span>
              </div>
              <h3 className="font-serif text-xl md:text-2xl text-brand-green font-bold">
                {acc.gov_title || "Government of Sri Lanka"}
              </h3>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-brand-gold/10 border border-brand-gold/30 text-brand-charcoal text-xs font-mono font-semibold tracking-wide">
                <span>{acc.gov_reg_label || "Reg. No:"}</span>
                <span className="text-brand-green font-bold">PV 00367667</span>
              </div>
              <p className="text-brand-charcoal/70 text-xs md:text-sm font-light leading-relaxed">
                {acc.gov_desc || "Officially incorporated Private Limited Company (Pvt Ltd) registered under the Registrar General of Companies of Sri Lanka (Reg. No: PV 00367667)."}
              </p>

              <ul className="space-y-2 pt-4 mt-auto border-t border-neutral-100 text-xs text-brand-charcoal/80 w-full text-left">
                <li className="flex items-start gap-2">
                  <ShieldCheck size={14} className="text-brand-green shrink-0 mt-0.5" />
                  <span>{acc.gov_bullet1 || "Full Corporate Legal Sovereignty"}</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck size={14} className="text-brand-green shrink-0 mt-0.5" />
                  <span>{acc.gov_bullet2 || "Financial Guarantee & Consumer Security"}</span>
                </li>
                <li className="flex items-start gap-2">
                  <ShieldCheck size={14} className="text-brand-green shrink-0 mt-0.5" />
                  <span>{acc.gov_bullet3 || "Corporate Banking: Commercial Bank of Ceylon PLC (USD, EUR & LKR)"}</span>
                </li>
              </ul>
            </div>
          </motion.div>

          {/* Card 3: Tourist.com Verified Trusted Partner 2026 */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ duration: 0.5, delay: 0.24 }}
            id="accreditation-card-tourist-com"
            className="bg-white/80 backdrop-blur-sm border border-brand-gold/20 p-8 rounded-xl shadow-xl hover:shadow-2xl hover:border-brand-gold/50 transition-all duration-300 flex flex-col items-center text-center gap-6 group"
          >
            <a
              href="https://tourist.com/vendor/89985?p=144356"
              target="_blank"
              rel="noopener noreferrer"
              aria-label={acc.tourist_com_title || "Tourist.com Verified Partner 2026"}
              className="relative shrink-0 w-32 h-32 md:w-36 md:h-36 flex items-center justify-center p-2 group-hover:scale-105 transition-transform duration-300"
            >
              <Image
                src="/images/accreditation/tourist_com_verified_partner_2026.webp"
                alt={acc.tourist_com_title || "Tourist.com Verified Partner 2026"}
                width={132}
                height={156}
                className="object-contain max-h-full drop-shadow-md"
                priority
              />
            </a>

            <div className="space-y-3.5 flex-1 flex flex-col items-center w-full min-w-0">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 text-[11px] font-bold uppercase tracking-wider">
                <CheckCircle2 size={14} />
                <span>{acc.tourist_com_badge || "Verified Partner 2026"}</span>
              </div>
              <h3 className="font-serif text-xl md:text-2xl text-brand-green font-bold">
                {acc.tourist_com_title || "Tourist.com Trusted Partner"}
              </h3>
              <a
                href="https://tourist.com/vendor/89985?p=144356"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-[#0F1B2B]/5 hover:bg-emerald-50 border border-[#0F1B2B]/15 hover:border-emerald-400/50 text-[#0F1B2B] hover:text-emerald-800 text-xs font-mono font-semibold tracking-wide transition-colors"
              >
                <span>{acc.tourist_com_year_label || "Tourist Friendly · 2026"}</span>
                <ExternalLink size={12} className="shrink-0" />
              </a>
              <p className="text-brand-charcoal/70 text-xs md:text-sm font-light leading-relaxed">
                {acc.tourist_com_desc || "Recognized as a Tourist Friendly 2026 Verified Partner on Tourist.com, independently vetted for traveler trust, responsiveness, and authentic Sri Lankan hospitality."}
              </p>

              <ul className="space-y-2 pt-4 mt-auto border-t border-neutral-100 text-xs text-brand-charcoal/80 w-full text-left">
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>{acc.tourist_com_bullet1 || "Independently Vetted Global Travel Partner"}</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 size={14} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>{acc.tourist_com_bullet2 || "Verified 2026 Tourist Friendly Distinction"}</span>
                </li>
              </ul>

              <a
                href="https://tourist.com/vendor/89985?p=144356"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-flex items-center justify-center gap-1.5 w-full px-4 py-2 rounded-lg bg-[#0F1B2B] hover:bg-brand-green text-white text-[11px] font-bold uppercase tracking-wider transition-colors"
              >
                <span>{acc.tourist_com_cta || "Verify on Tourist.com"}</span>
                <ExternalLink size={12} />
              </a>
            </div>
          </motion.div>
        </div>

        {/* TripAdvisor Rated Badge */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: 0.2 }}
          className="mt-10 flex justify-center"
        >
          <div className="bg-white/90 backdrop-blur-sm border border-brand-gold/25 px-8 py-5 rounded-2xl shadow-lg flex flex-col sm:flex-row items-center gap-5">
            <div className="text-center sm:text-left space-y-0.5">
              <span className="text-brand-gold text-[10px] font-black uppercase tracking-[0.3em] block">
                Verified Traveler Reviews
              </span>
              <p className="font-serif text-lg text-brand-green font-semibold">
                Nilathra Collection on TripAdvisor
              </p>
            </div>
            <TripAdvisorWidget />
          </div>
        </motion.div>

        {/* Verified Professional Network Guarantee Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5, delay: 0.25 }}
          id="accreditation-card-network-guarantee"
          className="mt-12 bg-gradient-to-r from-brand-charcoal via-[#1A241F] to-brand-charcoal border border-brand-gold/30 p-8 md:p-10 rounded-2xl shadow-2xl text-white relative overflow-hidden"
        >
          {/* Subtle gold ambient glow */}
          <div className="absolute top-0 right-0 w-96 h-96 bg-brand-gold/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-brand-gold/20 pb-6">
              <div className="space-y-1">
                <span className="text-brand-gold text-[10px] font-black uppercase tracking-[0.3em] block">
                  {acc.network_subtitle || "Strict Quality & Service Standard"}
                </span>
                <h3 className="font-serif text-2xl md:text-3xl text-white font-bold">
                  {acc.network_title || "SLTDA Authorized & Hand-Picked Network"}
                </h3>
              </div>
              <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-brand-gold/20 border border-brand-gold/40 text-brand-gold text-xs font-bold uppercase tracking-wider shrink-0 self-start md:self-auto">
                <ShieldCheck size={16} />
                <span>{acc.network_badge || "100% Certified & Vetted"}</span>
              </div>
            </div>

            <p className="text-neutral-300 text-sm md:text-base font-light leading-relaxed max-w-4xl">
              {acc.network_desc || "For absolute client safety and sovereign quality, Nilathra Collection exclusively engages Sri Lanka Tourism Development Authority (SLTDA) Authorized Drivers and Tour Guides, alongside hand-picked veteran Safari Drivers, hand-picked Yacht Captains, and audited Activity Providers."}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
              {/* Pillar 1: SLTDA Drivers */}
              <div className="bg-white/5 border border-white/10 p-4 rounded-xl space-y-2 hover:border-brand-gold/40 transition-colors">
                <div className="flex items-center gap-2 text-brand-gold font-bold text-xs uppercase tracking-wider">
                  <CheckCircle2 size={16} className="shrink-0" />
                  <span>{acc.network_item1_title || "SLTDA Authorized Drivers"}</span>
                </div>
                <p className="text-neutral-400 text-xs font-light leading-normal">
                  {acc.network_item1_desc || "Officially licensed, background-vetted tourist drivers with flawless safety records."}
                </p>
              </div>

              {/* Pillar 2: SLTDA Tour Guides */}
              <div className="bg-white/5 border border-white/10 p-4 rounded-xl space-y-2 hover:border-brand-gold/40 transition-colors">
                <div className="flex items-center gap-2 text-brand-gold font-bold text-xs uppercase tracking-wider">
                  <CheckCircle2 size={16} className="shrink-0" />
                  <span>{acc.network_item2_title || "SLTDA Registered Guides"}</span>
                </div>
                <p className="text-neutral-400 text-xs font-light leading-normal">
                  {acc.network_item2_desc || "Certified National & Lecturer Guides possessing deep historical erudition and language fluency."}
                </p>
              </div>

              {/* Pillar 3: Hand-Picked Safari & Yacht Captains */}
              <div className="bg-white/5 border border-white/10 p-4 rounded-xl space-y-2 hover:border-brand-gold/40 transition-colors">
                <div className="flex items-center gap-2 text-brand-gold font-bold text-xs uppercase tracking-wider">
                  <CheckCircle2 size={16} className="shrink-0" />
                  <span>{acc.network_item3_title || "Hand-Picked Safari & Yachts"}</span>
                </div>
                <p className="text-neutral-400 text-xs font-light leading-normal">
                  {acc.network_item3_desc || "Veteran 4x4 wildlife trackers for Yala/Wilpattu & certified marine captains for private yacht charters."}
                </p>
              </div>

              {/* Pillar 4: Zero-Fatal-Accident Aviation */}
              <div className="bg-white/5 border border-white/10 p-4 rounded-xl space-y-2 hover:border-brand-gold/40 transition-colors border-brand-gold/20">
                <div className="flex items-center gap-2 text-brand-gold font-bold text-xs uppercase tracking-wider">
                  <Plane size={16} className="shrink-0 text-brand-gold" />
                  <span>{acc.network_item4_title || "Zero-Fatal-Accident Aviation"}</span>
                </div>
                <p className="text-neutral-400 text-xs font-light leading-normal">
                  {acc.network_item4_desc || "Air travel & helicopter charters operated exclusively with the Sri Lanka Air Force or private partners with a flawless zero fatal accident history."}
                </p>
              </div>

              {/* Pillar 5: Vetted Activity Providers */}
              <div className="bg-white/5 border border-white/10 p-4 rounded-xl space-y-2 hover:border-brand-gold/40 transition-colors sm:col-span-2 lg:col-span-2">
                <div className="flex items-center gap-2 text-brand-gold font-bold text-xs uppercase tracking-wider">
                  <CheckCircle2 size={16} className="shrink-0" />
                  <span>{acc.network_item5_title || "Vetted Activity Partners"}</span>
                </div>
                <p className="text-neutral-400 text-xs font-light leading-normal">
                  {acc.network_item5_desc || "Hand-picked local masters, wellness practitioners, and adventure operators meeting strict safety audits."}
                </p>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
