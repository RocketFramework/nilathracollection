export type ActivityDifficultyLevel = 'Easy' | 'Moderate' | 'Challenging';

export interface ActivityDetailDTO {
    id: number;
    slug: string;
    category: string;
    activity_name: string;
    location_name: string;
    district: string;
    lat: number | null;
    lng: number | null;
    description: string;
    detailed_description: string | null;
    duration_hours: number;
    optimal_start_time: string | null;
    optimal_end_time: string | null;
    time_flexible: boolean;
    images: string[];
    who_can_experience: string | null;
    suitable_for_children: boolean | null;
    suitable_for_elderly: boolean | null;
    suitable_for_teams: boolean | null;
    min_age: number | null;
    difficulty_level: ActivityDifficultyLevel | string | null;
    rough_cost_per_person: string | null;
    cost_notes: string | null;
    best_time_of_year: string | null;
    best_months: string[];
    highlights: string[];
    what_to_bring: string[];
    seo_title: string | null;
    seo_description: string | null;
}

export function slugifyActivityText(text: string): string {
    return text
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 90);
}

export function getActivitySlug(activity: {
    id?: number;
    slug?: string | null;
    activity_name: string;
    location_name?: string | null;
}): string {
    if (activity.slug && activity.slug.trim() !== '') {
        return activity.slug.trim();
    }
    const base = slugifyActivityText(
        activity.location_name
            ? `${activity.activity_name}-${activity.location_name}`
            : activity.activity_name
    );
    return activity.id ? `${base || 'activity'}-${activity.id}` : (base || 'activity');
}
