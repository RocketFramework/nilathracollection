"use client";

import { useState, useEffect } from "react";
import MainLayout from "@/components/layout/MainLayout";
import { useRouter } from "next/navigation";
import { Phone, Mail, MapPin, MessageCircle, Send, Globe, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
import { submitInquiryAction } from "@/actions/contact.actions";
import { logPageViewAction } from "@/actions/log.actions";
import { PhoneInput } from "@/components/ui/PhoneInput";
import { useTranslation } from "@/components/I18nProvider";

export default function ContactClient() {
    const dict = useTranslation();
    const c = dict?.contact || {};

    const router = useRouter();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [form, setForm] = useState({
        name: "",
        email: "",
        phone: "",
        departureCountry: "",
        inquiryType: "Super Luxury VIP Experience",
        startDate: "",
        durationNights: 7,
        adults: 2,
        children: 0,
        infants: 0,
        budget: 5000,
        message: ""
    });

    useEffect(() => {
        if (typeof window !== "undefined") {
            const params = new URLSearchParams(window.location.search);
            const plan = params.get("plan");
            const nights = params.get("nights");
            const travelers = params.get("travelers");
            const budget = params.get("budget");
            const month = params.get("month");

            setForm(prev => {
                let inquiryType = prev.inquiryType;
                if (plan === "ultra-vip") inquiryType = "Ultra VIP Plan";
                else if (plan === "imperial-helicopter") inquiryType = "The Imperial Helicopter Route";
                else if (plan === "elite-journey") inquiryType = "Luxury - Signature Ceylon Experience";
                else if (plan === "luxury") inquiryType = "Luxury Plan";
                else if (plan === "premium") inquiryType = "Premium Plan";
                else if (plan === "regular") inquiryType = "Regular Plan";
                else if (plan === "mixed") inquiryType = "Custom Mixed Plan";

                let startDate = prev.startDate;
                let message = prev.message;
                if (month && /^\d{4}-\d{2}$/.test(month)) {
                    const [yr, mo] = month.split("-").map(Number);
                    const monthDate = new Date(yr, mo - 1, 1);
                    if (!isNaN(monthDate.getTime())) {
                        const today = new Date();
                        const isSameMonth = today.getFullYear() === yr && today.getMonth() === mo - 1;
                        startDate = isSameMonth
                            ? `${yr}-${String(mo).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`
                            : `${month}-01`;
                        if (!message) {
                            const monthName = monthDate.toLocaleDateString("en-US", { month: "long", year: "numeric" });
                            message = `I would like to request a private group allocation for ${monthName} (48-hour courtesy hold).`;
                        }
                    }
                }

                return {
                    ...prev,
                    inquiryType,
                    startDate,
                    message,
                    durationNights: nights ? parseInt(nights) || prev.durationNights : prev.durationNights,
                    adults: travelers ? parseInt(travelers) || prev.adults : prev.adults,
                    budget: budget ? parseInt(budget) || prev.budget : prev.budget
                };
            });
        }

        const fetchLocation = async () => {
            try {
                const response = await fetch("https://get.geojs.io/v1/ip/geo.json");
                const data = await response.json();
                if (data.country) {
                     setForm(prev => ({ ...prev, departureCountry: data.country }));
                }
            } catch (error) {
                // Silently fail if location tracking is blocked by adblockers or fails
            }
        };
        fetchLocation();

        // Log page view
        logPageViewAction('Contact Page').catch(console.error);
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSubmitting(true);
        setError(null);

        try {
            const result = await submitInquiryAction(form);
            if (result.success) {
                router.push("/contact/thank-you");
            } else {
                setError(result.error || "Failed to deliver inquiry.");
            }
        } catch (err) {
            setError("Something went wrong. Please try again.");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <MainLayout>
            <section className="pt-32 pb-24 px-6 md:px-12 bg-white">
                <div className="max-w-7xl mx-auto">
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-20">
                        <div>
                            <span className="section-subtitle">{c.subtitle || "Get In Touch"}</span>
                            <h1 className="section-title !text-6xl mb-8">
                                {c.title_prefix || "Let's Design Your"} <span className="text-brand-gold italic">{c.title_highlight || "Legacy Journey"}</span>.
                            </h1>
                            <p className="text-brand-charcoal/60 text-lg font-light leading-relaxed mb-12">
                                {c.description || "Our concierges are available 24/7 to assist with your inquiries. Whether it's a quick question or a detailed request for a super luxury VIP experience, we are here to provide discreet and elegant service."}
                            </p>

                            <div className="space-y-10">
                                {/* Sri Lanka Contact Hub */}
                                <div className="bg-brand-sand/60 p-6 rounded-lg border border-brand-gold/20 space-y-4">
                                    <div className="flex items-center gap-2 text-brand-green font-serif text-2xl font-bold">
                                        <Globe className="text-brand-gold" size={24} />
                                        <span>{c.sl_hub_title || "Travel to Sri Lanka"}</span>
                                        <span className="text-xs bg-brand-gold/20 text-brand-green font-sans uppercase font-bold px-2 py-0.5 rounded-full ml-auto">{c.sl_hub_badge || "Headquarters"}</span>
                                    </div>
                                    
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                                        <div className="flex items-start gap-3">
                                            <Phone className="text-brand-gold shrink-0 mt-1" size={18} />
                                            <div>
                                                <p className="text-[10px] uppercase tracking-widest text-brand-charcoal/50 font-bold">{c.direct_line || "Direct Line"}</p>
                                                <a href="tel:+94777278282" className="text-base font-serif hover:text-brand-gold transition-colors">+94 77 727 8282</a>
                                            </div>
                                        </div>

                                        <div className="flex items-start gap-3">
                                            <Mail className="text-brand-gold shrink-0 mt-1" size={18} />
                                            <div>
                                                <p className="text-[10px] uppercase tracking-widest text-brand-charcoal/50 font-bold">{c.email_concierge || "Email Concierge"}</p>
                                                <a href="mailto:concierge@nilathra.com" className="text-base font-serif hover:text-brand-gold transition-colors">concierge@nilathra.com</a>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-start gap-3 pt-1 border-t border-brand-charcoal/10">
                                        <MapPin className="text-brand-gold shrink-0 mt-1" size={18} />
                                        <div>
                                            <p className="text-[10px] uppercase tracking-widest text-brand-charcoal/50 font-bold">{c.hq_address_title || "Headquarters Address"}</p>
                                            <p className="text-sm font-serif">{c.hq_address || "2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250"}</p>
                                        </div>
                                    </div>

                                    {/* Sri Lanka Dedicated Travel Agents */}
                                    <div className="pt-4 border-t border-brand-charcoal/10">
                                        <p className="text-[10px] uppercase tracking-widest text-brand-charcoal/50 font-bold mb-3">{c.sl_agents_title || "Your Sri Lanka Dedicated Agents"}</p>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <div className="bg-white/80 p-3 rounded-md border border-brand-gold/15 flex flex-col items-center text-center shadow-sm">
                                                <div className="relative w-16 h-16 rounded-full overflow-hidden mb-2 border border-brand-gold/40 shrink-0">
                                                    <Image
                                                        src="/images/team/sonali.webp"
                                                        alt="Sonali - Sri Lanka Travel Agent"
                                                        fill
                                                        className="object-cover"
                                                    />
                                                </div>
                                                <h4 className="font-serif font-bold text-sm text-brand-green">Sonali</h4>
                                                <a href="mailto:sonali@nilathra.com" className="text-[11px] font-sans text-brand-gold hover:underline font-semibold block mt-0.5">
                                                    sonali@nilathra.com
                                                </a>
                                                <p className="text-[11px] text-brand-charcoal/70 leading-snug mt-1">
                                                    {c.sonali_bio || "Passionate about Ceylon tea tasting, colonial architecture & fine art photography."}
                                                </p>
                                            </div>

                                            <div className="bg-white/80 p-3 rounded-md border border-brand-gold/15 flex flex-col items-center text-center shadow-sm">
                                                <div className="relative w-16 h-16 rounded-full overflow-hidden mb-2 border border-brand-gold/40 shrink-0">
                                                    <Image
                                                        src="/images/team/ruchika.webp"
                                                        alt="Ruchika - Sri Lanka Travel Agent"
                                                        fill
                                                        className="object-cover"
                                                    />
                                                </div>
                                                <h4 className="font-serif font-bold text-sm text-brand-green">Ruchika</h4>
                                                <a href="mailto:ruchika@nilathra.com" className="text-[11px] font-sans text-brand-gold hover:underline font-semibold block mt-0.5">
                                                    ruchika@nilathra.com
                                                </a>
                                                <p className="text-[11px] text-brand-charcoal/70 leading-snug mt-1">
                                                    {c.ruchika_bio || "Enthusiastic wild safari tracker, coastal wave surfer & gourmet culinary guide."}
                                                </p>
                                            </div>

                                            <div className="bg-white/80 p-3 rounded-md border border-brand-gold/15 flex flex-col items-center text-center shadow-sm">
                                                <div className="relative w-16 h-16 rounded-full overflow-hidden mb-2 border border-brand-gold/40 shrink-0">
                                                    <Image
                                                        src="/images/team/nimali.webp"
                                                        alt="Nimali - Sri Lanka Travel Agent"
                                                        fill
                                                        className="object-cover"
                                                    />
                                                </div>
                                                <h4 className="font-serif font-bold text-sm text-brand-green">Nimali</h4>
                                                <a href="mailto:nimali@nilathra.com" className="text-[11px] font-sans text-brand-gold hover:underline font-semibold block mt-0.5">
                                                    nimali@nilathra.com
                                                </a>
                                                <p className="text-[11px] text-brand-charcoal/70 leading-snug mt-1">
                                                    {c.nimali_bio || "Dedicated to Ayurveda wellness retreats, highland tea country trekking & history."}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                {/* Maldives Contact Hub */}
                                <div className="bg-brand-sand/60 p-6 rounded-lg border border-brand-gold/20 space-y-4">
                                    <div className="flex items-center gap-2 text-brand-green font-serif text-2xl font-bold">
                                        <Globe className="text-brand-gold" size={24} />
                                        <span>{c.mv_hub_title || "Travel to Maldives"}</span>
                                        <span className="text-xs bg-brand-green/10 text-brand-green font-sans uppercase font-bold px-2 py-0.5 rounded-full ml-auto">{c.mv_hub_badge || "Regional Office"}</span>
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                                        <div className="flex items-start gap-3">
                                            <Phone className="text-brand-gold shrink-0 mt-1" size={18} />
                                            <div>
                                                <p className="text-[10px] uppercase tracking-widest text-brand-charcoal/50 font-bold">{c.direct_line || "Direct Line"}</p>
                                                <a href="tel:+9609310940" className="text-base font-serif hover:text-brand-gold transition-colors">+960 931 0940</a>
                                            </div>
                                        </div>

                                        <div className="flex items-start gap-3">
                                            <Mail className="text-brand-gold shrink-0 mt-1" size={18} />
                                            <div>
                                                <p className="text-[10px] uppercase tracking-widest text-brand-charcoal/50 font-bold">{c.email_concierge || "Email Concierge"}</p>
                                                <a href="mailto:maldives@nilathra.com" className="text-base font-serif hover:text-brand-gold transition-colors">maldives@nilathra.com</a>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="flex items-start gap-3 pt-1 border-t border-brand-charcoal/10">
                                        <MapPin className="text-brand-gold shrink-0 mt-1" size={18} />
                                        <div>
                                            <p className="text-[10px] uppercase tracking-widest text-brand-charcoal/50 font-bold">{c.mv_address_title || "Maldives Office Address"}</p>
                                            <p className="text-sm font-serif">{c.mv_address || "H.Crimson Light, 2-A, Lonuziyaaraiy Magu, Male' Maldives"}</p>
                                        </div>
                                    </div>

                                    {/* Maldives Dedicated Travel Agent */}
                                    <div className="pt-4 border-t border-brand-charcoal/10">
                                        <p className="text-[10px] uppercase tracking-widest text-brand-charcoal/50 font-bold mb-3">{c.mv_agent_title || "Your Maldives Dedicated Agent"}</p>
                                        <div className="flex items-center gap-4 bg-white/80 p-3 rounded-md border border-brand-gold/15 shadow-sm">
                                            <div className="relative w-16 h-16 rounded-full overflow-hidden shrink-0 border border-brand-gold/40">
                                                <Image
                                                    src="/images/team/ashee.webp"
                                                    alt="Ashee - Maldives Travel Agent"
                                                    fill
                                                    className="object-cover"
                                                />
                                            </div>
                                            <div>
                                                <h4 className="font-serif font-bold text-sm text-brand-green">Ashee</h4>
                                                <a href="mailto:ashee@nilathra.com" className="text-[11px] font-sans text-brand-gold hover:underline font-semibold block mt-0.5">
                                                    ashee@nilathra.com
                                                </a>
                                                <p className="text-[11px] text-brand-charcoal/70 leading-snug mt-1">
                                                    {c.ashee_bio || "Passionate marine reef conservationist, certified deep-sea diver & luxury catamaran sailing enthusiast."}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>

                                <div className="pt-4 border-t border-brand-charcoal/5">
                                    <Link
                                        href="https://wa.me/94777278282"
                                        target="_blank"
                                        className="flex items-center gap-4 text-brand-green font-bold tracking-widest uppercase hover:text-brand-gold transition-colors"
                                    >
                                        <MessageCircle fill="currentColor" size={24} className="text-green-500" /> {c.whatsapp_btn || "WhatsApp Us Instantly"}
                                    </Link>
                                </div>
                            </div>
                        </div>

                        <div className="bg-brand-sand p-10 md:p-16 rounded-sm shadow-xl relative overflow-hidden">
                            <div className="absolute top-0 right-0 p-4 opacity-5">
                                <Globe size={300} />
                            </div>

                            <h3 className="font-serif text-3xl text-brand-green mb-10 relative z-10">{c.form_title || "Send a Private Inquiry"}</h3>
                                    <form onSubmit={handleSubmit} className="space-y-6 relative z-10">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase tracking-widest font-bold text-brand-charcoal/40">{c.full_name || "Full Name"} <span className="text-red-500 font-bold">*</span></label>
                                                <input
                                                    type="text"
                                                    required
                                                    value={form.name}
                                                    onChange={e => setForm({ ...form, name: e.target.value })}
                                                    className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 outline-none focus:border-brand-gold transition-colors text-brand-charcoal"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase tracking-widest font-bold text-brand-charcoal/40">{c.email_address || "Email Address"} <span className="text-red-500 font-bold">*</span></label>
                                                <input
                                                    type="email"
                                                    required
                                                    value={form.email}
                                                    onChange={e => setForm({ ...form, email: e.target.value })}
                                                    className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 outline-none focus:border-brand-gold transition-colors text-brand-charcoal"
                                                />
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase tracking-widest font-bold text-brand-charcoal/40">{c.phone_number || "Phone Number"} <span className="text-red-500 font-bold">*</span></label>
                                                <PhoneInput
                                                    required={true}
                                                    value={form.phone}
                                                    onPhoneChange={(val) => setForm({ ...form, phone: val })}
                                                    onCountryChange={(countryName) => setForm(prev => ({ ...prev, departureCountry: countryName }))}
                                                    className="w-full bg-white/50 border-b border-brand-charcoal/20 outline-none focus-within:border-brand-gold transition-colors"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase tracking-widest font-bold text-brand-charcoal/40">{c.departure_country || "Departure Country"} <span className="text-red-500 font-bold">*</span></label>
                                                <input
                                                    type="text"
                                                    required
                                                    value={form.departureCountry}
                                                    onChange={e => setForm({ ...form, departureCountry: e.target.value })}
                                                    className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 outline-none focus:border-brand-gold transition-colors text-brand-charcoal"
                                                />
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase tracking-widest font-bold text-brand-charcoal/40">{c.start_date || "Expected Start Date"} <span className="text-red-500 font-bold">*</span></label>
                                                <input
                                                    type="date"
                                                    required
                                                    value={form.startDate}
                                                    onChange={e => setForm({ ...form, startDate: e.target.value })}
                                                    className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 outline-none focus:border-brand-gold transition-colors text-brand-charcoal"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase tracking-widest font-bold text-brand-charcoal/40">{c.duration || "Duration (Days)"} <span className="text-red-500 font-bold">*</span></label>
                                                <input
                                                    type="number"
                                                    min={1}
                                                    required
                                                    value={form.durationNights}
                                                    onChange={e => setForm({ ...form, durationNights: parseInt(e.target.value) || 0 })}
                                                    className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 outline-none focus:border-brand-gold transition-colors text-brand-charcoal"
                                                />
                                            </div>
                                        </div>

                                        <div className="space-y-2">
                                            <label className="text-[10px] uppercase tracking-widest font-bold text-brand-charcoal/40">{c.party_composition || "Party Composition"} <span className="text-red-500 font-bold">*</span></label>
                                            <div className="grid grid-cols-3 gap-4">
                                                <div className="relative">
                                                    <span className="absolute left-0 top-1/2 -translate-y-1/2 text-[10px] text-brand-charcoal/30 uppercase font-bold pl-1">A</span>
                                                    <input
                                                        type="number"
                                                        min={1}
                                                        required
                                                        value={form.adults}
                                                        onChange={e => setForm({ ...form, adults: parseInt(e.target.value) || 0 })}
                                                        className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 pl-6 outline-none focus:border-brand-gold transition-colors"
                                                        placeholder={c.adults || "Adults"}
                                                    />
                                                </div>
                                                <div className="relative">
                                                    <span className="absolute left-0 top-1/2 -translate-y-1/2 text-[10px] text-brand-charcoal/30 uppercase font-bold pl-1">C</span>
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        value={form.children}
                                                        onChange={e => setForm({ ...form, children: parseInt(e.target.value) || 0 })}
                                                        className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 pl-6 outline-none focus:border-brand-gold transition-colors"
                                                        placeholder={c.children || "Children"}
                                                    />
                                                </div>
                                                <div className="relative">
                                                    <span className="absolute left-0 top-1/2 -translate-y-1/2 text-[10px] text-brand-charcoal/30 uppercase font-bold pl-1">I</span>
                                                    <input
                                                        type="number"
                                                        min={0}
                                                        value={form.infants}
                                                        onChange={e => setForm({ ...form, infants: parseInt(e.target.value) || 0 })}
                                                        className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 pl-6 outline-none focus:border-brand-gold transition-colors"
                                                        placeholder={c.infants || "Infants"}
                                                    />
                                                </div>
                                            </div>
                                        </div>

                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase tracking-widest font-bold text-brand-charcoal/40">{c.estimated_budget || "Estimated Budget (USD)"} <span className="text-red-500 font-bold">*</span></label>
                                                <input
                                                    type="number"
                                                    min={500}
                                                    step={500}
                                                    required
                                                    value={form.budget}
                                                    onChange={e => setForm({ ...form, budget: parseInt(e.target.value) || 0 })}
                                                    className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 outline-none focus:border-brand-gold transition-colors"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-[10px] uppercase tracking-widest font-bold text-brand-charcoal/40">{c.inquiry_type || "Inquiry Type"} <span className="text-red-500 font-bold">*</span></label>
                                                <select
                                                    required
                                                    value={form.inquiryType}
                                                    onChange={e => setForm({ ...form, inquiryType: e.target.value })}
                                                    className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 outline-none focus:border-brand-gold transition-colors appearance-none"
                                                >
                                                    <option>Super Luxury VIP Experience</option>
                                                    <option>The Imperial Helicopter Route</option>
                                                    <option>Luxury - Signature Ceylon Experience</option>
                                                    <option>Ultra VIP Plan</option>
                                                    <option>Luxury Plan</option>
                                                    <option>Premium Plan</option>
                                                    <option>Regular Plan</option>
                                                    <option>Custom Mixed Plan</option>
                                                    <option>Deluxe Collection Package</option>
                                                    <option>Standard Premium Plan</option>
                                                    <option>Custom Mix Itinerary</option>
                                                    <option>General Inquiry</option>
                                                </select>
                                            </div>
                                        </div>

                                        <div className="space-y-2">
                                            <label className="text-[10px] uppercase tracking-widest font-bold text-brand-charcoal/40">{c.message || "Message"} <span className="text-red-500 font-bold">*</span></label>
                                            <textarea
                                                rows={4}
                                                required
                                                value={form.message}
                                                onChange={e => setForm({ ...form, message: e.target.value })}
                                                className="w-full bg-white/50 border-b border-brand-charcoal/20 p-3 outline-none focus:border-brand-gold transition-colors resize-none text-brand-charcoal"
                                            ></textarea>
                                        </div>

                                        {error && (
                                            <p className="text-red-500 text-sm font-medium">{error}</p>
                                        )}

                                        <button
                                            disabled={isSubmitting}
                                            className="luxury-button w-full flex items-center justify-center gap-4 !bg-brand-charcoal hover:!bg-brand-green disabled:opacity-50 transition-all"
                                        >
                                            {isSubmitting ? (c.btn_submitting || "Delivering...") : (c.btn_submit || "Deliver Inquiry")} <Send size={18} />
                                        </button>

                                        {/* What Happens Next Section */}
                                        <div className="mt-6 p-5 bg-white/80 rounded-md border border-brand-gold/30 space-y-3 text-xs text-brand-charcoal/80 leading-relaxed shadow-sm">
                                            <p className="font-serif font-bold text-sm text-brand-green flex items-center gap-2">
                                                <CheckCircle2 size={16} className="text-brand-gold shrink-0" /> {c.next_title || "What Happens Next?"}
                                            </p>
                                            <p>
                                                {c.next_p1 || "As soon as you send this request, we will receive an instant notification and one of our dedicated travel agents will be assigned to help plan your trip. She will reach out directly to you via WhatsApp to understand your requirements and collaborate on your plan."}
                                            </p>
                                            <p className="font-medium text-brand-green/90 italic">
                                                {c.next_p2 || "The level of dedication and personal commitment you receive from your agent will be truly next-level—you will feel how different we are from the very second you get in touch with us."}
                                            </p>
                                            <p>
                                                {c.next_p3 || "If you promptly share your travel preferences (such as sea, history, nature, adventure, village life, culture) along with your preferred travel style (Luxury or VIP), we will be able to assist you with a customized plan and budget within the next 12–24 hours."}
                                            </p>
                                            <p>
                                                {c.next_p4 || "Once your draft itinerary is completed, we will provide you access to a private tourist portal where you can jointly work with us to fine-tune the tour to your exact liking."}
                                            </p>
                                        </div>
                                    </form>
                        </div>
                    </div>
                </div>
            </section>

            {/* Global Hubs & Indian Ocean Map Section */}
            <section className="py-20 px-6 md:px-12 relative bg-brand-charcoal text-white overflow-hidden">
                {/* Map Image & Vignette Overlay */}
                <div className="absolute inset-0 grayscale opacity-20 mix-blend-luminosity">
                    <Image
                        src="/images/luxury_resort_sunset.avif"
                        alt="Sri Lanka luxury beachfront resort pool at sunset — Nilathra Collection global concierge"
                        fill
                        className="object-cover"
                    />
                </div>
                <div className="absolute inset-0 bg-gradient-to-t from-brand-charcoal via-brand-charcoal/90 to-brand-charcoal/70" />

                <div className="max-w-7xl mx-auto relative z-10 space-y-12">
                    <div className="text-center space-y-3">
                        <span className="text-brand-gold text-[10px] font-black uppercase tracking-[0.4em] block">
                            {c.hubs_subtitle || "Sovereign Indian Ocean Presence"}
                        </span>
                        <h2 className="font-serif text-3xl md:text-5xl text-white">{c.hubs_title || "Our Headquarters & Regional Offices"}</h2>
                        <p className="text-white/60 text-sm max-w-2xl mx-auto font-light leading-relaxed">
                            {c.hubs_desc || "Positioned strategically across the Indian Ocean to deliver seamless Ceylon heritage journeys and Maldives overwater escapes."}
                        </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-5xl mx-auto">
                        {/* Sri Lanka Location */}
                        <div className="bg-white/10 backdrop-blur-md p-8 rounded-md border border-brand-gold/30 hover:border-brand-gold transition-all group shadow-xl">
                            <div className="flex items-start gap-4">
                                <div className="p-3 bg-brand-gold/20 rounded-full border border-brand-gold/40 text-brand-gold shrink-0 group-hover:scale-110 transition-transform">
                                    <MapPin size={26} />
                                </div>
                                <div className="space-y-2">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs bg-brand-gold/30 text-brand-gold font-sans uppercase font-bold px-2.5 py-0.5 rounded-full">{c.sl_hub_badge || "Headquarters"}</span>
                                        <span className="text-xs text-white/50 font-serif">Colombo, Sri Lanka</span>
                                    </div>
                                    <h3 className="font-serif text-xl font-bold text-white">Nilathra Collection — Sri Lanka</h3>
                                    <p className="text-sm text-white/80 font-light leading-relaxed">
                                        {c.hq_address || "2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250"}
                                    </p>
                                    <p className="text-xs text-brand-gold font-serif pt-2 font-medium tracking-wide">
                                        {c.direct_line || "Direct Line"}: +94 77 727 8282
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* Maldives Location */}
                        <div className="bg-white/10 backdrop-blur-md p-8 rounded-md border border-brand-gold/30 hover:border-brand-gold transition-all group shadow-xl">
                            <div className="flex items-start gap-4">
                                <div className="p-3 bg-brand-gold/20 rounded-full border border-brand-gold/40 text-brand-gold shrink-0 group-hover:scale-110 transition-transform">
                                    <MapPin size={26} />
                                </div>
                                <div className="space-y-2">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs bg-brand-green/50 text-brand-gold font-sans uppercase font-bold px-2.5 py-0.5 rounded-full border border-brand-gold/20">{c.mv_hub_badge || "Regional Office"}</span>
                                        <span className="text-xs text-white/50 font-serif">Male&apos;, Maldives</span>
                                    </div>
                                    <h3 className="font-serif text-xl font-bold text-white">Nilathra Collection — Maldives</h3>
                                    <p className="text-sm text-white/80 font-light leading-relaxed">
                                        {c.mv_address || "H.Crimson Light, 2-A, Lonuziyaaraiy Magu, Male' Maldives"}
                                    </p>
                                    <p className="text-xs text-brand-gold font-serif pt-2 font-medium tracking-wide">
                                        {c.direct_line || "Direct Line"}: +960 931 0940
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </section>
        </MainLayout>
    );
}
