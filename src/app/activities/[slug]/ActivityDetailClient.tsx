"use client";

import React, { useState } from "react";
import Link from "next/link";
import MainLayout from "@/components/layout/MainLayout";
import { ActivityDetailDTO } from "@/dtos/activity.dto";
import {
    MapPin,
    Clock,
    CalendarDays,
    Users,
    Baby,
    HeartHandshake,
    Briefcase,
    Sparkles,
    CheckCircle2,
    XCircle,
    HelpCircle,
    ChevronLeft,
    ChevronRight,
    ArrowLeft,
    ArrowRight,
    Sun,
    Compass,
    DollarSign,
    Backpack,
    Gauge,
} from "lucide-react";

const ALL_MONTHS = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

interface ActivityDetailClientProps {
    activity: ActivityDetailDTO;
    relatedActivities: ActivityDetailDTO[];
}

function SuitabilityBadge({
    label,
    value,
    sublabel,
    icon: Icon,
}: {
    label: string;
    value: boolean | null;
    sublabel?: string | null;
    icon: React.ComponentType<{ size?: number; className?: string }>;
}) {
    const statusConfig =
        value === true
            ? {
                  badgeText: "Suitable",
                  badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
                  cardClass: "border-emerald-200/70 bg-emerald-50/30",
                  StatusIcon: CheckCircle2,
              }
            : value === false
            ? {
                  badgeText: "Not Recommended",
                  badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
                  cardClass: "border-amber-200/70 bg-amber-50/30",
                  StatusIcon: XCircle,
              }
            : {
                  badgeText: "On Request",
                  badgeClass: "bg-neutral-100 text-neutral-600 border-neutral-200",
                  cardClass: "border-neutral-200 bg-neutral-50/50",
                  StatusIcon: HelpCircle,
              };

    const StatusIcon = statusConfig.StatusIcon;

    return (
        <div className={`rounded-xl border p-4 flex flex-col gap-2.5 ${statusConfig.cardClass}`}>
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-brand-charcoal font-semibold text-sm">
                    <Icon size={17} className="text-brand-gold shrink-0" />
                    <span>{label}</span>
                </div>
                <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${statusConfig.badgeClass}`}
                >
                    <StatusIcon size={12} />
                    {statusConfig.badgeText}
                </span>
            </div>
            {sublabel && <p className="text-xs text-neutral-600 leading-relaxed">{sublabel}</p>}
        </div>
    );
}

export default function ActivityDetailClient({
    activity,
    relatedActivities,
}: ActivityDetailClientProps) {
    const [activeImageIndex, setActiveImageIndex] = useState(0);
    const images = activity.images.length > 0 ? activity.images : [];
    const hasMultipleImages = images.length > 1;

    const nextImage = () =>
        setActiveImageIndex((prev) => (prev + 1) % images.length);
    const prevImage = () =>
        setActiveImageIndex((prev) => (prev - 1 + images.length) % images.length);

    const bestMonthsNormalized = new Set(
        activity.best_months.map((m) => m.slice(0, 3).toLowerCase())
    );

    const paragraphs = (activity.detailed_description || activity.description || "")
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean);

    const optimalWindowText =
        activity.optimal_start_time && activity.optimal_end_time
            ? `${activity.optimal_start_time} – ${activity.optimal_end_time}`
            : activity.time_flexible
            ? "Flexible timing throughout the day"
            : "Scheduled departure";

    return (
        <MainLayout>
            <div className="bg-[#FAF8F5] min-h-screen pt-24 pb-20">
                <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
                    {/* Breadcrumb */}
                    <nav
                        aria-label="Breadcrumb"
                        className="flex flex-wrap items-center gap-2 text-xs text-neutral-500 mb-6"
                    >
                        <Link href="/" className="hover:text-brand-green transition-colors">
                            Home
                        </Link>
                        <span>/</span>
                        <Link href="/custom-plan" className="hover:text-brand-green transition-colors">
                            Custom Plan &amp; Activities
                        </Link>
                        <span>/</span>
                        <span className="text-brand-charcoal font-medium truncate">
                            {activity.activity_name}
                        </span>
                    </nav>

                    {/* Hero Header */}
                    <div className="mb-8">
                        <div className="flex flex-wrap items-center gap-2.5 mb-3">
                            <span className="px-3 py-1 rounded-full bg-brand-green text-white text-[11px] font-semibold uppercase tracking-wider">
                                {activity.category}
                            </span>
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-neutral-200 text-neutral-700 text-xs font-medium">
                                <MapPin size={13} className="text-brand-gold" />
                                {activity.location_name}
                                {activity.district ? `, ${activity.district}` : ""}
                            </span>
                            {activity.difficulty_level && (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-neutral-200 text-neutral-700 text-xs font-medium">
                                    <Gauge size={13} className="text-brand-gold" />
                                    {activity.difficulty_level}
                                </span>
                            )}
                        </div>

                        <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl text-brand-charcoal leading-tight mb-4">
                            {activity.activity_name}
                        </h1>

                        {activity.description && (
                            <p className="text-base sm:text-lg text-neutral-600 max-w-3xl leading-relaxed">
                                {activity.description}
                            </p>
                        )}
                    </div>

                    {/* Image Gallery */}
                    {images.length > 0 && (
                        <div className="mb-10">
                            <div className="relative rounded-2xl overflow-hidden bg-neutral-900 aspect-[16/9] max-h-[520px] w-full shadow-lg">
                                <img
                                    src={images[activeImageIndex]}
                                    alt={`${activity.activity_name} in ${activity.location_name}, Sri Lanka — photo ${activeImageIndex + 1}`}
                                    className="w-full h-full object-cover"
                                />
                                {hasMultipleImages && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={prevImage}
                                            aria-label="Previous image"
                                            className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                                        >
                                            <ChevronLeft size={20} />
                                        </button>
                                        <button
                                            type="button"
                                            onClick={nextImage}
                                            aria-label="Next image"
                                            className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 hover:bg-black/70 text-white flex items-center justify-center backdrop-blur-sm transition-colors"
                                        >
                                            <ChevronRight size={20} />
                                        </button>
                                        <div className="absolute bottom-4 right-4 px-3 py-1 rounded-full bg-black/60 text-white text-xs font-medium backdrop-blur-sm">
                                            {activeImageIndex + 1} / {images.length}
                                        </div>
                                    </>
                                )}
                            </div>

                            {hasMultipleImages && (
                                <div className="flex items-center gap-3 mt-3 overflow-x-auto pb-1">
                                    {images.map((img, idx) => (
                                        <button
                                            key={`${img}-${idx}`}
                                            type="button"
                                            onClick={() => setActiveImageIndex(idx)}
                                            className={`relative w-24 h-16 rounded-lg overflow-hidden border-2 transition-all shrink-0 ${
                                                idx === activeImageIndex
                                                    ? "border-brand-gold shadow-sm"
                                                    : "border-transparent opacity-70 hover:opacity-100"
                                            }`}
                                        >
                                            <img
                                                src={img}
                                                alt={`${activity.activity_name} thumbnail ${idx + 1}`}
                                                className="w-full h-full object-cover"
                                            />
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* Quick Facts Strip */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
                        <div className="bg-white rounded-xl border border-neutral-200/80 p-4 flex items-start gap-3 shadow-sm">
                            <div className="w-9 h-9 rounded-lg bg-brand-gold/10 text-brand-gold flex items-center justify-center shrink-0">
                                <Clock size={18} />
                            </div>
                            <div>
                                <div className="text-[11px] uppercase tracking-wider font-semibold text-neutral-400">
                                    Duration
                                </div>
                                <div className="text-sm font-semibold text-brand-charcoal mt-0.5">
                                    {activity.duration_hours}{" "}
                                    {activity.duration_hours === 1 ? "hour" : "hours"}
                                </div>
                            </div>
                        </div>

                        <div className="bg-white rounded-xl border border-neutral-200/80 p-4 flex items-start gap-3 shadow-sm">
                            <div className="w-9 h-9 rounded-lg bg-brand-gold/10 text-brand-gold flex items-center justify-center shrink-0">
                                <Sun size={18} />
                            </div>
                            <div>
                                <div className="text-[11px] uppercase tracking-wider font-semibold text-neutral-400">
                                    Best Time of Day
                                </div>
                                <div className="text-sm font-semibold text-brand-charcoal mt-0.5">
                                    {optimalWindowText}
                                </div>
                            </div>
                        </div>

                        <div className="bg-white rounded-xl border border-neutral-200/80 p-4 flex items-start gap-3 shadow-sm">
                            <div className="w-9 h-9 rounded-lg bg-brand-gold/10 text-brand-gold flex items-center justify-center shrink-0">
                                <DollarSign size={18} />
                            </div>
                            <div>
                                <div className="text-[11px] uppercase tracking-wider font-semibold text-neutral-400">
                                    Rough Cost / Person
                                </div>
                                <div className="text-sm font-semibold text-brand-charcoal mt-0.5">
                                    {activity.rough_cost_per_person || "Tailored on request"}
                                </div>
                            </div>
                        </div>

                        <div className="bg-white rounded-xl border border-neutral-200/80 p-4 flex items-start gap-3 shadow-sm">
                            <div className="w-9 h-9 rounded-lg bg-brand-gold/10 text-brand-gold flex items-center justify-center shrink-0">
                                <MapPin size={18} />
                            </div>
                            <div>
                                <div className="text-[11px] uppercase tracking-wider font-semibold text-neutral-400">
                                    Location
                                </div>
                                <div className="text-sm font-semibold text-brand-charcoal mt-0.5">
                                    {activity.location_name}
                                    {activity.district ? `, ${activity.district}` : ""}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Main Content + Sticky Sidebar */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
                        {/* Left 2 Columns: Rich Editorial Details */}
                        <div className="lg:col-span-2 space-y-8">
                            {/* 1. About This Experience in Detail */}
                            <section className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-8 shadow-sm">
                                <div className="flex items-center gap-2.5 mb-4">
                                    <Sparkles size={20} className="text-brand-gold" />
                                    <h2 className="font-serif text-2xl text-brand-charcoal">
                                        About This Experience
                                    </h2>
                                </div>

                                <div className="space-y-4 text-neutral-700 leading-relaxed text-[15px]">
                                    {paragraphs.map((para, idx) => (
                                        <p key={idx}>{para}</p>
                                    ))}
                                </div>

                                {activity.highlights.length > 0 && (
                                    <div className="mt-6 pt-6 border-t border-neutral-100">
                                        <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500 mb-3">
                                            Experience Highlights
                                        </h3>
                                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                            {activity.highlights.map((item, idx) => (
                                                <li
                                                    key={idx}
                                                    className="flex items-start gap-2 text-sm text-neutral-700"
                                                >
                                                    <CheckCircle2
                                                        size={16}
                                                        className="text-brand-gold shrink-0 mt-0.5"
                                                    />
                                                    <span>{item}</span>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </section>

                            {/* 2. Who Can Experience This Activity */}
                            <section className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-8 shadow-sm">
                                <div className="flex items-center gap-2.5 mb-4">
                                    <Users size={20} className="text-brand-gold" />
                                    <h2 className="font-serif text-2xl text-brand-charcoal">
                                        Who Can Experience This Activity
                                    </h2>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
                                    <SuitabilityBadge
                                        label="Children"
                                        value={activity.suitable_for_children}
                                        sublabel={
                                            activity.min_age
                                                ? `Recommended minimum age: ${activity.min_age}+ years`
                                                : activity.suitable_for_children === true
                                                ? "Family-friendly experience"
                                                : activity.suitable_for_children === false
                                                ? "Better suited for adults"
                                                : "Confirm age guidelines with our team"
                                        }
                                        icon={Baby}
                                    />
                                    <SuitabilityBadge
                                        label="Elderly Guests"
                                        value={activity.suitable_for_elderly}
                                        sublabel={
                                            activity.suitable_for_elderly === true
                                                ? "Comfortable pace for seniors"
                                                : activity.suitable_for_elderly === false
                                                ? "Involves physical exertion or uneven terrain"
                                                : "Can often be adapted privately"
                                        }
                                        icon={HeartHandshake}
                                    />
                                    <SuitabilityBadge
                                        label="Teams & Groups"
                                        value={activity.suitable_for_teams}
                                        sublabel={
                                            activity.suitable_for_teams === true
                                                ? "Great for corporate retreats & private groups"
                                                : activity.suitable_for_teams === false
                                                ? "Best enjoyed solo or in small parties"
                                                : "Private group arrangements available"
                                        }
                                        icon={Briefcase}
                                    />
                                </div>

                                {activity.who_can_experience ? (
                                    <div className="space-y-3 text-neutral-700 leading-relaxed text-[15px]">
                                        {activity.who_can_experience
                                            .split(/\n{2,}/)
                                            .filter(Boolean)
                                            .map((p, idx) => (
                                                <p key={idx}>{p.trim()}</p>
                                            ))}
                                    </div>
                                ) : (
                                    <p className="text-sm text-neutral-600 leading-relaxed">
                                        Our travel specialists tailor{" "}
                                        <span className="font-medium text-brand-charcoal">
                                            {activity.activity_name}
                                        </span>{" "}
                                        to your group&apos;s pace, mobility, and preferences—whether you are
                                        traveling with children, senior family members, or as a corporate team.
                                    </p>
                                )}
                            </section>

                            {/* 3. Rough Cost Per Person */}
                            <section className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-8 shadow-sm">
                                <div className="flex items-center gap-2.5 mb-4">
                                    <DollarSign size={20} className="text-brand-gold" />
                                    <h2 className="font-serif text-2xl text-brand-charcoal">
                                        Rough Cost Per Person
                                    </h2>
                                </div>

                                <div className="rounded-xl bg-[#FAF8F5] border border-brand-gold/30 p-5 mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                                    <div>
                                        <div className="text-xs uppercase tracking-wider font-semibold text-neutral-500">
                                            Estimated Guide Price
                                        </div>
                                        <div className="text-2xl font-serif font-semibold text-brand-green mt-1">
                                            {activity.rough_cost_per_person ||
                                                "Custom quoted based on group size & season"}
                                        </div>
                                    </div>
                                    <span className="text-xs text-neutral-500 sm:text-right max-w-xs">
                                        Indicative per-person estimate for planning purposes
                                    </span>
                                </div>

                                {activity.cost_notes ? (
                                    <p className="text-sm text-neutral-700 leading-relaxed">
                                        {activity.cost_notes}
                                    </p>
                                ) : (
                                    <p className="text-sm text-neutral-600 leading-relaxed">
                                        Final pricing varies depending on private vs. shared arrangements,
                                        seasonality, transport transfers, and whether{" "}
                                        {activity.activity_name} is bundled into a bespoke Sri Lanka itinerary
                                        with Nilathra Collection.
                                    </p>
                                )}
                            </section>

                            {/* 4. Best Time of the Year */}
                            <section className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-8 shadow-sm">
                                <div className="flex items-center gap-2.5 mb-4">
                                    <CalendarDays size={20} className="text-brand-gold" />
                                    <h2 className="font-serif text-2xl text-brand-charcoal">
                                        Best Time of the Year
                                    </h2>
                                </div>

                                {bestMonthsNormalized.size > 0 && (
                                    <div className="mb-5">
                                        <div className="text-xs font-semibold uppercase tracking-wider text-neutral-400 mb-2.5">
                                            Ideal Months
                                        </div>
                                        <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                                            {ALL_MONTHS.map((month) => {
                                                const isBest = bestMonthsNormalized.has(
                                                    month.toLowerCase()
                                                );
                                                return (
                                                    <div
                                                        key={month}
                                                        className={`py-2 rounded-lg text-center text-xs font-semibold border transition-colors ${
                                                            isBest
                                                                ? "bg-brand-green text-white border-brand-green shadow-sm"
                                                                : "bg-neutral-50 text-neutral-400 border-neutral-200/70"
                                                        }`}
                                                    >
                                                        {month}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}

                                {activity.best_time_of_year ? (
                                    <div className="space-y-3 text-neutral-700 leading-relaxed text-[15px]">
                                        {activity.best_time_of_year
                                            .split(/\n{2,}/)
                                            .filter(Boolean)
                                            .map((p, idx) => (
                                                <p key={idx}>{p.trim()}</p>
                                            ))}
                                    </div>
                                ) : (
                                    <p className="text-sm text-neutral-600 leading-relaxed">
                                        Sri Lanka&apos;s dual-monsoon climate means weather varies by region.
                                        Contact our specialists for the ideal seasonal window for{" "}
                                        {activity.activity_name} in {activity.location_name}.
                                    </p>
                                )}
                            </section>

                            {/* 5. Optional: What to Bring */}
                            {activity.what_to_bring.length > 0 && (
                                <section className="bg-white rounded-2xl border border-neutral-200/80 p-6 sm:p-8 shadow-sm">
                                    <div className="flex items-center gap-2.5 mb-4">
                                        <Backpack size={20} className="text-brand-gold" />
                                        <h2 className="font-serif text-2xl text-brand-charcoal">
                                            What to Bring &amp; Preparation Tips
                                        </h2>
                                    </div>
                                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                        {activity.what_to_bring.map((item, idx) => (
                                            <li
                                                key={idx}
                                                className="flex items-start gap-2 text-sm text-neutral-700"
                                            >
                                                <CheckCircle2
                                                    size={16}
                                                    className="text-brand-green shrink-0 mt-0.5"
                                                />
                                                <span>{item}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            )}
                        </div>

                        {/* Right Column: Sticky Action Card */}
                        <aside className="lg:sticky lg:top-28 space-y-5">
                            <div className="bg-brand-green text-white rounded-2xl p-6 shadow-lg">
                                <div className="inline-flex items-center gap-1.5 text-brand-gold text-xs font-semibold uppercase tracking-wider mb-2">
                                    <Compass size={14} />
                                    Bespoke Sri Lanka Planning
                                </div>
                                <h3 className="font-serif text-2xl mb-2">
                                    Include This in Your Journey
                                </h3>
                                <p className="text-sm text-white/80 leading-relaxed mb-6">
                                    Add{" "}
                                    <span className="text-white font-medium">
                                        {activity.activity_name}
                                    </span>{" "}
                                    to your custom Sri Lanka itinerary and let our concierge handle
                                    private transfers, permits, and expert guides.
                                </p>

                                <div className="space-y-3">
                                    <Link
                                        href={`/custom-plan?activity=${activity.id}`}
                                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-brand-gold hover:bg-brand-gold/90 text-brand-charcoal font-semibold text-sm transition-colors shadow-sm"
                                    >
                                        <span>Add to Custom Plan</span>
                                        <ArrowRight size={16} />
                                    </Link>

                                    <Link
                                        href="/contact"
                                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white font-medium text-sm transition-colors"
                                    >
                                        <span>Ask a Travel Specialist</span>
                                    </Link>
                                </div>
                            </div>

                            <Link
                                href="/custom-plan"
                                className="flex items-center justify-center gap-2 w-full py-3 px-4 rounded-xl bg-white border border-neutral-200 hover:border-brand-gold/60 text-sm font-medium text-neutral-700 hover:text-brand-green transition-colors"
                            >
                                <ArrowLeft size={15} />
                                <span>Explore All Sri Lanka Activities</span>
                            </Link>
                        </aside>
                    </div>

                    {/* Related Activities (Internal SEO Links) */}
                    {relatedActivities.length > 0 && (
                        <section className="mt-16 pt-12 border-t border-neutral-200">
                            <div className="flex items-end justify-between gap-4 mb-6">
                                <div>
                                    <p className="text-xs font-bold uppercase tracking-wider text-brand-gold mb-1">
                                        Continue Exploring
                                    </p>
                                    <h2 className="font-serif text-2xl sm:text-3xl text-brand-charcoal">
                                        Similar Experiences in Sri Lanka
                                    </h2>
                                </div>
                                <Link
                                    href="/custom-plan"
                                    className="text-sm font-semibold text-brand-green hover:text-brand-gold transition-colors inline-flex items-center gap-1"
                                >
                                    <span>View all</span>
                                    <ArrowRight size={15} />
                                </Link>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                {relatedActivities.map((rel) => (
                                    <Link
                                        key={rel.id}
                                        href={`/activities/${rel.slug}`}
                                        className="group bg-white rounded-2xl border border-neutral-200 hover:border-brand-gold/60 overflow-hidden shadow-sm hover:shadow-md transition-all flex flex-col"
                                    >
                                        <div className="relative h-44 bg-neutral-100 overflow-hidden">
                                            {rel.images[0] ? (
                                                <img
                                                    src={rel.images[0]}
                                                    alt={rel.activity_name}
                                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                                />
                                            ) : (
                                                <div className="w-full h-full flex items-center justify-center text-brand-green/30">
                                                    <Compass size={32} />
                                                </div>
                                            )}
                                            <span className="absolute top-3 left-3 px-2.5 py-1 rounded bg-black/50 backdrop-blur-sm text-white text-[10px] font-semibold uppercase tracking-wider">
                                                {rel.category}
                                            </span>
                                        </div>
                                        <div className="p-5 flex-1 flex flex-col">
                                            <h3 className="font-serif text-lg text-brand-charcoal group-hover:text-brand-green transition-colors mb-1.5">
                                                {rel.activity_name}
                                            </h3>
                                            <p className="text-xs text-neutral-500 line-clamp-2 mb-4">
                                                {rel.description}
                                            </p>
                                            <div className="mt-auto flex items-center justify-between text-xs text-neutral-500">
                                                <span className="inline-flex items-center gap-1">
                                                    <MapPin size={12} className="text-brand-gold" />
                                                    {rel.location_name}
                                                </span>
                                                <span className="inline-flex items-center gap-1">
                                                    <Clock size={12} />
                                                    {rel.duration_hours}h
                                                </span>
                                            </div>
                                        </div>
                                    </Link>
                                ))}
                            </div>
                        </section>
                    )}
                </div>
            </div>
        </MainLayout>
    );
}
