"use client";

import MainLayout from "@/components/layout/MainLayout";
import { blogPosts as staticBlogPosts, BlogPost } from "@/data/blog-posts";
import { motion } from "framer-motion";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowLeft, Calendar, User, Clock } from "lucide-react";

interface Props {
    posts?: BlogPost[];
    categories?: string[];
    activeCategory?: string;
    currentPage?: number;
    totalPages?: number;
    totalPosts?: number;
}

function buildBlogHref(category: string, page: number): string {
    const params = new URLSearchParams();
    if (category && category !== "All") params.set("category", category);
    if (page > 1) params.set("page", String(page));
    const qs = params.toString();
    return qs ? `/blog?${qs}` : "/blog";
}

export default function BlogListingContent({
    posts,
    categories: propCategories,
    activeCategory = "All",
    currentPage = 1,
    totalPages = 1,
    totalPosts,
}: Props) {
    const visiblePosts = posts ?? staticBlogPosts;
    const categories =
        propCategories && propCategories.length > 0
            ? propCategories
            : ["All", ...Array.from(new Set(visiblePosts.map((p) => p.category)))];

    return (
        <MainLayout>
            <section className="pt-32 pb-24 px-6 md:px-12 bg-neutral-50 min-h-screen">
                <div className="max-w-7xl mx-auto">
                    {/* Header */}
                    <div className="text-center mb-20 space-y-4">
                        <span className="section-subtitle">The Nilathra Journal</span>
                        <h1 className="text-5xl md:text-7xl font-serif text-logo-blue">
                            Insights &amp; Inspirations
                        </h1>
                        <p className="text-neutral-500 max-w-2xl mx-auto text-lg font-light leading-relaxed">
                            Discover the secrets of the island, from hidden heritage sites to the nuances of world-class concierge service.
                        </p>
                    </div>

                    {/* Crawlable Category Filter Links */}
                    <nav aria-label="Blog categories" className="flex flex-wrap justify-center gap-3 mb-16">
                        {categories.map((category) => {
                            const isActive = category.toLowerCase() === activeCategory.toLowerCase();
                            return (
                                <Link
                                    key={category}
                                    href={buildBlogHref(category, 1)}
                                    className={`px-6 py-2.5 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all duration-300 ${
                                        isActive
                                            ? "bg-brand-gold text-white shadow-lg scale-105"
                                            : "bg-white text-neutral-400 hover:text-logo-blue hover:bg-neutral-100 border border-neutral-100"
                                    }`}
                                >
                                    {category}
                                </Link>
                            );
                        })}
                    </nav>

                    {/* Blog Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-10">
                        {visiblePosts.map((post, idx) => (
                            <motion.article
                                key={post.slug}
                                initial={{ opacity: 0, y: 16 }}
                                animate={{ opacity: 1, y: 0 }}
                                transition={{ delay: Math.min(idx, 5) * 0.05, duration: 0.35 }}
                                className="group bg-white rounded-[2rem] overflow-hidden shadow-sm border border-neutral-100 flex flex-col h-full hover:shadow-2xl transition-all duration-500"
                            >
                                {/* Image Container */}
                                <Link href={`/blog/${post.slug}`} className="relative h-64 overflow-hidden block">
                                    <Image
                                        src={post.image}
                                        alt={post.title}
                                        fill
                                        unoptimized={post.image.startsWith("http")}
                                        className="object-cover transition-transform duration-1000 group-hover:scale-110"
                                    />
                                    <div className="absolute top-4 left-4">
                                        <span className="px-4 py-1.5 bg-white/90 backdrop-blur-md rounded-full text-[10px] font-bold uppercase tracking-widest text-logo-blue shadow-sm">
                                            {post.category}
                                        </span>
                                    </div>
                                </Link>

                                {/* Content */}
                                <div className="p-8 flex flex-col flex-grow">
                                    <div className="flex items-center gap-4 text-[10px] text-neutral-400 font-bold uppercase tracking-widest mb-4">
                                        <div className="flex items-center gap-1.5">
                                            <Calendar size={12} className="text-brand-gold" />
                                            {post.date}
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            <Clock size={12} className="text-brand-gold" />
                                            {post.readingTime}
                                        </div>
                                    </div>

                                    <h2 className="text-2xl font-serif text-logo-blue mb-4 group-hover:text-logo-red transition-colors leading-tight">
                                        <Link href={`/blog/${post.slug}`}>
                                            {post.title}
                                        </Link>
                                    </h2>

                                    <p className="text-neutral-500 text-sm font-medium leading-relaxed mb-8 line-clamp-3">
                                        {post.excerpt}
                                    </p>

                                    <div className="mt-auto pt-6 border-t border-neutral-50 flex items-center justify-between">
                                        <div className="flex items-center gap-3">
                                            <div className="w-8 h-8 rounded-full bg-brand-sand flex items-center justify-center border border-neutral-100">
                                                <User size={14} className="text-logo-blue" />
                                            </div>
                                            <span className="text-[10px] font-bold uppercase tracking-widest text-neutral-600">{post.author}</span>
                                        </div>
                                        <Link
                                            href={`/blog/${post.slug}`}
                                            aria-label={`Read ${post.title}`}
                                            className="text-logo-blue hover:text-logo-red transition-all group-hover:translate-x-1"
                                        >
                                            <ArrowRight size={20} />
                                        </Link>
                                    </div>
                                </div>
                            </motion.article>
                        ))}
                    </div>

                    {visiblePosts.length === 0 && (
                        <div className="text-center py-20">
                            <p className="text-neutral-400 font-serif text-2xl">No articles found in this category.</p>
                        </div>
                    )}

                    {/* Crawlable Server-Side Pagination */}
                    {totalPages > 1 && (
                        <nav
                            aria-label="Blog pagination"
                            className="mt-16 flex flex-col sm:flex-row items-center justify-center gap-4"
                        >
                            <div className="flex items-center gap-2 flex-wrap justify-center">
                                {currentPage > 1 ? (
                                    <Link
                                        href={buildBlogHref(activeCategory, currentPage - 1)}
                                        rel="prev"
                                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white border border-neutral-200 text-xs font-bold uppercase tracking-widest text-logo-blue hover:border-brand-gold hover:text-brand-gold transition-colors"
                                    >
                                        <ArrowLeft size={14} /> Previous
                                    </Link>
                                ) : (
                                    <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-neutral-100 border border-neutral-100 text-xs font-bold uppercase tracking-widest text-neutral-300 cursor-not-allowed">
                                        <ArrowLeft size={14} /> Previous
                                    </span>
                                )}

                                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
                                    const isCurrent = pageNum === currentPage;
                                    return (
                                        <Link
                                            key={pageNum}
                                            href={buildBlogHref(activeCategory, pageNum)}
                                            aria-current={isCurrent ? "page" : undefined}
                                            className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                                                isCurrent
                                                    ? "bg-brand-gold text-white shadow-md"
                                                    : "bg-white border border-neutral-200 text-neutral-600 hover:border-brand-gold hover:text-logo-blue"
                                            }`}
                                        >
                                            {pageNum}
                                        </Link>
                                    );
                                })}

                                {currentPage < totalPages ? (
                                    <Link
                                        href={buildBlogHref(activeCategory, currentPage + 1)}
                                        rel="next"
                                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white border border-neutral-200 text-xs font-bold uppercase tracking-widest text-logo-blue hover:border-brand-gold hover:text-brand-gold transition-colors"
                                    >
                                        Next <ArrowRight size={14} />
                                    </Link>
                                ) : (
                                    <span className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-neutral-100 border border-neutral-100 text-xs font-bold uppercase tracking-widest text-neutral-300 cursor-not-allowed">
                                        Next <ArrowRight size={14} />
                                    </span>
                                )}
                            </div>
                            {typeof totalPosts === "number" && (
                                <span className="text-[11px] text-neutral-400 font-medium">
                                    Page {currentPage} of {totalPages} · {totalPosts} articles
                                </span>
                            )}
                        </nav>
                    )}
                </div>
            </section>
        </MainLayout>
    );
}
