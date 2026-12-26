import { NextResponse } from "next/server";
import { BlogService } from "@/services/blog.service";
import { ActivityService } from "@/services/activity.service";

const BASE_URL = "https://www.nilathra.com";

export const revalidate = 900;

export async function GET() {
    const [allPosts, allActivities] = await Promise.all([
        BlogService.getAllPublishedPosts(),
        ActivityService.getAllActivities(),
    ]);
    const recentBlogLines = allPosts.slice(0, 25).map((post) => {
        const summary = (post.excerpt || post.category || "Luxury Sri Lanka travel guide")
            .replace(/\s+/g, " ")
            .trim();
        return `- [${post.title}](${BASE_URL}/blog/${post.slug}): ${summary}`;
    });

    const featuredActivities = allActivities.slice(0, 25);
    const activityCategories = Array.from(new Set(allActivities.map((a) => a.category))).sort();
    const activityLines = featuredActivities.map((act) => {
        const metaParts = [
            act.location_name ? `${act.location_name}${act.district ? `, ${act.district}` : ""}` : null,
            act.rough_cost_per_person ? `Cost: ${act.rough_cost_per_person}` : null,
            act.best_months.length > 0 ? `Best: ${act.best_months.join("/")}` : null,
        ].filter(Boolean);
        return `- [${act.activity_name}](${BASE_URL}/activities/${act.slug})${metaParts.length ? ` (${metaParts.join(" | ")})` : ""}`;
    });

    const body = `# Nilathra Collection

> Nilathra Collection is Sri Lanka's premier independent Destination Management Company (DMC) and ultra-luxury travel curator, delivering bespoke island masterplans, sovereign estate buyouts, private VIP aviation, and 24/7 executive stewardship across Sri Lanka and the Maldives.

## Overview
Nilathra Collection evolved from a trusted local execution engine for international top-tier luxury tour brands into an independent DMC. Dedicated exclusively to High-Net-Worth (HNW) and Ultra-High-Net-Worth (UHNW) travelers, family offices, and VIP delegations, Nilathra guarantees complete privacy under strict Non-Disclosure Agreements (NDAs).

## Official Licensing, Registration & Verification
- **SLTDA Inbound Tour Operator License**: \`SLTDA/SQA/PRO/TA/01274\` (Sri Lanka Tourism Development Authority).
- **Government of Sri Lanka Company Registration**: \`PV 00367667\` (Officially incorporated Private Limited Company under the Registrar General of Companies of Sri Lanka).
- **Corporate Banking**: Commercial Bank of Ceylon PLC — Sri Lanka's largest commercial bank (USD, EUR & LKR corporate settlement accounts).
- **Tourist.com Verified Partner (2026)**: Independently vetted [Tourist Friendly 2026 Verified Partner](https://tourist.com/vendor/89985?p=144356).

## Core Offerings & Services
- **Ultra VIP Masterplans**: Complete tea estate bungalow buyouts, B6/B7 armored ground transport, tarmac jet-side clearance, private helicopter safaris, and dedicated 6-member chef & Ayurvedic master teams.
- **Twin-Island Dual Escapes**: Seamless luxury itineraries combining Ceylon tea highlands and wildlife safaris with private overwater villa retreats in the Maldives via our Male' desk.
- **Accredited Fleet & Chauffeurs**: SLTDA-authorized drivers, expert tour guides, hand-picked safari drivers, private yachts, and air travel operated exclusively with Sri Lanka Air Force or certified zero-fatal-accident partners.
- **Bespoke Concierge & Travel Architecture**: 1:1 direct stewardship with senior directors maintaining strict intake caps (12–15 active journeys per month).

## Primary Pages & Key Documentation

### Core Portals & Special Experiences
- [Home Page](${BASE_URL}/): Primary portal and luxury collection overview.
- [About Nilathra Collection](${BASE_URL}/about): Brand legacy, DMC evolution, and sovereign pillars.
- [Executive Leadership](${BASE_URL}/about/leadership): Executive steering committee and director governance.
- [For VIP & UHNW Travelers](${BASE_URL}/for-vip): Dedicated overview of privacy charters, NDAs, and sovereign protocols.
- [Elite Journeys](${BASE_URL}/elite-journeys): Handcrafted sovereign escapes and private expeditions.
- [Imperial Helicopter Charters](${BASE_URL}/imperial-helicopter): Helipad transfers, aerial safaris, and tarmac jet-side escorts.
- [Wild Ceylon Safaris](${BASE_URL}/wild-ceylon): Private Yala and Wilpattu leopard safaris with specialized naturalists.
- [Bespoke Journey Architect](${BASE_URL}/custom-plan): Tailor-made Sri Lanka itinerary planner.

### Tiered Masterplans & Pricing
- [Sri Lanka Tour Plans & Luxury Packages](${BASE_URL}/plans): Overview of all four bespoke Sri Lanka journey tiers.
- [Ultra VIP Collection — Sovereign Estate Buyouts & Private Aviation](${BASE_URL}/plans/ultra-vip): Sovereign sanctuary tier ($15,000+ floor) with full estate buyouts, tarmac clearance, armored transport, and private aviation.
- [Ceylon Luxury Collection — 5-Star Private Villa & Resort Journeys](${BASE_URL}/plans/luxury): 5-star signature resorts, private luxury villas, premium SUVs, and dedicated concierge management.
- [Premium Collection — Boutique Heritage & Highland Tours](${BASE_URL}/plans/premium): High-end boutique Sri Lanka tours with personal chauffeur-guides and curated highland and wildlife itineraries.
- [Regular Collection — Essential Private Sri Lanka Tours](${BASE_URL}/plans/regular): Essential private island tours with vetted boutique stays and licensed chauffeur-guides.
- [Compare Sri Lanka Travel Plans](${BASE_URL}/plans/compare): Side-by-side feature and inclusion matrix across Regular, Premium, Ceylon Luxury, and Ultra VIP tiers.

### Destination Guides
- [All Destinations](${BASE_URL}/destinations): Overview of Sri Lanka's top luxury regions.
- [Sigiriya & Cultural Triangle](${BASE_URL}/destinations/sigiriya): Ancient rock fortress, private ballooning, and luxury estates.
- [Galle Fort & South Coast](${BASE_URL}/destinations/galle): Colonial Dutch fort private villas and coastal buyouts.
- [Ella & Highlands](${BASE_URL}/destinations/ella): Cloud forest luxury resorts and private tea factory tours.
- [Yala Wildlife Sanctuary](${BASE_URL}/destinations/yala): High-density leopard safaris and luxury tented lodges.
- [Kandy Sacred Kingdom](${BASE_URL}/destinations/kandy): Royal botanical gardens, Temple of the Tooth private access.
- [Weligama & Mirissa](${BASE_URL}/destinations/weligama-mirissa): Private yacht charters and blue whale expeditions.
- [Nuwara Eliya Ceylon Tea Country](${BASE_URL}/destinations/nuwara-eliya): Colonial tea estate bungalows and cool climate retreats.
- [Trincomalee East Coast](${BASE_URL}/destinations/trincomalee): Unspoiled white sand beaches and marine sanctuaries.
- [Colombo Sovereign Capital](${BASE_URL}/destinations/colombo): Tarmac VIP arrivals, fine dining, and colonial architecture.

### Verified UHNW Reviews & Case Studies
- [David Montgomery's Ultra VIP Experience](${BASE_URL}/testimonials/david-montgomery): 10-day Ceylon tea estate buyout and private helicopter safaris.
- [Dr. Julian & Clara Von Berg Twin-Island Review](${BASE_URL}/testimonials/dr-julian-clara-von-berg): Ceylon tea highlands & Maldives overwater retreat.
- [Jean-Luc & Camille Laurent Sanctuary Review](${BASE_URL}/testimonials/jean-luc-camille-laurent): Private villa buyouts in Galle and bespoke chef dining.

### Partner, Vendor & Chauffeur Network Onboarding
- [Partner Registration Portal](${BASE_URL}/partner-registration): Official vendor, fleet, chauffeur, and guide partner application hub.
- [Transport Provider Registration & Fleet Onboarding](${BASE_URL}/partner-registration/transport-provider): Onboarding portal for SLTDA-compliant tourist transport providers and luxury fleet owners.
- [Activity & Experience Vendor Registration](${BASE_URL}/partner-registration/activity-vendor): Onboarding portal for curated Sri Lankan excursion, safari, and cultural activity vendors.
- [Chauffeur & Private Driver Registration](${BASE_URL}/partner-registration/chauffeur): Application portal for accredited private chauffeurs and luxury tourist drivers in Sri Lanka.
- [Licensed Tour Guide Registration (SLTDA)](${BASE_URL}/partner-registration/tour-guide): Application portal for SLTDA-licensed national, lecturer, and specialist multilingual tour guides.

### Editorial, Culinary & Travel Journal Articles (Auto-Updated)
- [Travel Journal & Blog Index](${BASE_URL}/blog): In-depth Sri Lanka luxury travel, gastronomy, wildlife, and heritage guides (${allPosts.length} published articles).
- [Full-Text Corpus (llms-full.txt)](${BASE_URL}/llms-full.txt): Complete machine-readable markdown text of all Nilathra Journal articles and all ${allActivities.length} Sri Lanka activity guides.
- [Blog RSS Feed](${BASE_URL}/blog/feed.xml): Syndicated XML feed for real-time indexing of new articles.
- [Standard / Pinterest RSS Feed](${BASE_URL}/blog/rss.xml): Standard RSS 2.0 feed with media images.
${recentBlogLines.join("\n")}

### Curated Sri Lanka Activities & Experiences (${allActivities.length} Detailed Guides)
Categories covered: ${activityCategories.join(", ")}.
Each activity page includes full experience details, who can participate (children, elderly guests, teams/groups, minimum age, difficulty), rough cost per person, and the best months/time of year in Sri Lanka.
- [Complete ${allActivities.length}-Activity Full-Text Directory (llms-full.txt)](${BASE_URL}/llms-full.txt)
- [XML Sitemap (All ${allActivities.length} Activity URLs)](${BASE_URL}/sitemap.xml)

Featured experiences:
${activityLines.join("\n")}

### Careers & Legal Governance
- [Careers at Nilathra](${BASE_URL}/careers): Executive concierge and hospitality talent opportunities.
- [Booking Conditions](${BASE_URL}/booking-conditions): Reservation terms, deposit schedules, and cancellation policies.
- [Privacy Policy](${BASE_URL}/privacy): Data protection and NDA client privacy protocols.
- [Terms of Service](${BASE_URL}/terms): Terms of website use and service agreements.
- [Contact & VIP Concierge](${BASE_URL}/contact): Direct 24/7 global inquiry desk.

## Contact Information
- Website: ${BASE_URL}
- Telephone: +94777278282
- Head Office: 2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250, Sri Lanka
`;

    return new NextResponse(body, {
        headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "public, max-age=900, s-maxage=3600",
        },
    });
}
