import { NextResponse } from "next/server";
import { BlogService } from "@/services/blog.service";
import { ActivityService } from "@/services/activity.service";

const BASE_URL = "https://www.nilathra.com";

export const revalidate = 900;

function toAbsoluteUrl(url: string): string {
    return /^https?:\/\//i.test(url) ? url : `${BASE_URL}${url.startsWith("/") ? "" : "/"}${url}`;
}

function cleanMarkdownForLlm(content: string): string {
    return content
        .replace(/<figure[^>]*>[\s\S]*?<img[^>]*src=["']([^"']+)["'][^>]*alt=["']([^"']*)["'][^>]*>[\s\S]*?<\/figure>/gi, (_m, src, alt) => `![${alt}](${toAbsoluteUrl(src)})`)
        .replace(/<[^>]+>/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

export async function GET() {
    const sections = [
        "# Nilathra Collection — Full Editorial & Travel Journal Index (llms-full.txt)",
        "",
        "> Machine-readable full-text corpus of Nilathra Collection's Sri Lanka travel, culinary, culture, wildlife, and luxury guides.",
        `> Website: ${BASE_URL}`,
        `> Blog Index: ${BASE_URL}/blog`,
        `> RSS Feed: ${BASE_URL}/blog/feed.xml`,
        `> Standard / Pinterest RSS: ${BASE_URL}/blog/rss.xml`,
        `> Sitemap: ${BASE_URL}/sitemap.xml`,
        "",
        "---",
        "",
    ];

    const [allPosts, allActivities] = await Promise.all([
        BlogService.getAllPublishedPosts(),
        ActivityService.getAllActivities(),
    ]);
    for (const post of allPosts) {
        sections.push(`## ${post.title}`);
        sections.push(`- URL: ${BASE_URL}/blog/${post.slug}`);
        sections.push(`- Category: ${post.category}`);
        sections.push(`- Published: ${post.date}`);
        sections.push(`- Author: ${post.author}`);
        sections.push(`- Cover Image: ${toAbsoluteUrl(post.image)}`);
        if (post.keywords?.length) {
            sections.push(`- Keywords: ${post.keywords.join(", ")}`);
        }
        sections.push(`- Summary: ${post.excerpt}`);
        sections.push("");
        sections.push(cleanMarkdownForLlm(post.content));
        if (post.faq?.length) {
            sections.push("");
            sections.push("### Frequently Asked Questions");
            for (const item of post.faq) {
                sections.push(`**Q: ${item.question}**`);
                sections.push(`A: ${item.answer}`);
                sections.push("");
            }
        }
        sections.push("");
        sections.push("---");
        sections.push("");
    }

    sections.push("# Curated Sri Lanka Activities & Experiences Directory");
    sections.push("");
    sections.push(`> Detailed guides for ${allActivities.length} Sri Lanka experiences including suitability (children, elderly, teams), rough cost per person, and seasonal timing.`);
    sections.push("");

    for (const act of allActivities) {
        sections.push(`## ${act.activity_name} (${act.location_name}${act.district ? `, ${act.district}` : ""})`);
        sections.push(`- URL: ${BASE_URL}/activities/${act.slug}`);
        sections.push(`- Category: ${act.category}`);
        sections.push(`- Duration: ${act.duration_hours} hours`);
        if (act.difficulty_level) sections.push(`- Difficulty: ${act.difficulty_level}`);
        const suitability: string[] = [];
        if (act.suitable_for_children !== null) suitability.push(`Children: ${act.suitable_for_children ? "Yes" : "No"}${act.min_age ? ` (min age ${act.min_age}+)` : ""}`);
        if (act.suitable_for_elderly !== null) suitability.push(`Elderly: ${act.suitable_for_elderly ? "Yes" : "No"}`);
        if (act.suitable_for_teams !== null) suitability.push(`Teams/Groups: ${act.suitable_for_teams ? "Yes" : "No"}`);
        if (suitability.length) sections.push(`- Suitability: ${suitability.join(" | ")}`);
        if (act.rough_cost_per_person) sections.push(`- Rough Cost Per Person: ${act.rough_cost_per_person}${act.cost_notes ? ` (${act.cost_notes})` : ""}`);
        if (act.best_months.length) sections.push(`- Best Months: ${act.best_months.join(", ")}`);
        if (act.best_time_of_year) sections.push(`- Best Time of Year: ${act.best_time_of_year}`);
        if (act.who_can_experience) sections.push(`- Who Can Experience: ${act.who_can_experience}`);
        sections.push("");
        sections.push(act.detailed_description || act.description);
        if (act.highlights.length) {
            sections.push("");
            sections.push("### Highlights");
            for (const h of act.highlights) sections.push(`- ${h}`);
        }
        if (act.what_to_bring.length) {
            sections.push("");
            sections.push("### What to Bring");
            for (const w of act.what_to_bring) sections.push(`- ${w}`);
        }
        sections.push("");
        sections.push("---");
        sections.push("");
    }

    return new NextResponse(sections.join("\n"), {
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=3600, s-maxage=86400",
        },
    });
}
