import { createAdminClient } from '@/utils/supabase/admin';
import { ActivityDetailDTO, getActivitySlug } from '@/dtos/activity.dto';

function mapRowToActivityDTO(row: any): ActivityDetailDTO {
    return {
        id: Number(row.id),
        slug: getActivitySlug({
            id: Number(row.id),
            slug: row.slug,
            activity_name: row.activity_name || '',
            location_name: row.location_name || '',
        }),
        category: row.category || 'Experience',
        activity_name: row.activity_name || '',
        location_name: row.location_name || '',
        district: row.district || '',
        lat: row.lat !== null && row.lat !== undefined ? Number(row.lat) : null,
        lng: row.lng !== null && row.lng !== undefined ? Number(row.lng) : null,
        description: row.description || '',
        detailed_description: row.detailed_description ?? null,
        duration_hours: Number(row.duration_hours) || 1,
        optimal_start_time: row.optimal_start_time ?? null,
        optimal_end_time: row.optimal_end_time ?? null,
        time_flexible: Boolean(row.time_flexible),
        images: Array.isArray(row.images) ? row.images.filter(Boolean) : [],
        who_can_experience: row.who_can_experience ?? null,
        suitable_for_children:
            typeof row.suitable_for_children === 'boolean' ? row.suitable_for_children : null,
        suitable_for_elderly:
            typeof row.suitable_for_elderly === 'boolean' ? row.suitable_for_elderly : null,
        suitable_for_teams:
            typeof row.suitable_for_teams === 'boolean' ? row.suitable_for_teams : null,
        min_age:
            row.min_age !== null && row.min_age !== undefined && row.min_age !== ''
                ? Number(row.min_age)
                : null,
        difficulty_level: row.difficulty_level ?? null,
        rough_cost_per_person: row.rough_cost_per_person ?? null,
        cost_notes: row.cost_notes ?? null,
        best_time_of_year: row.best_time_of_year ?? null,
        best_months: Array.isArray(row.best_months) ? row.best_months.filter(Boolean) : [],
        highlights: Array.isArray(row.highlights) ? row.highlights.filter(Boolean) : [],
        what_to_bring: Array.isArray(row.what_to_bring) ? row.what_to_bring.filter(Boolean) : [],
        seo_title: row.seo_title ?? null,
        seo_description: row.seo_description ?? null,
    };
}

export class ActivityService {
    static async getAllActivities(): Promise<ActivityDetailDTO[]> {
        try {
            const db = createAdminClient();
            const { data, error } = await db
                .from('activities')
                .select('*')
                .order('activity_name', { ascending: true });

            if (error || !data) {
                console.error('ActivityService.getAllActivities error:', error);
                return [];
            }

            return data.map(mapRowToActivityDTO);
        } catch (err) {
            console.error('ActivityService.getAllActivities exception:', err);
            return [];
        }
    }

    static async getActivityBySlug(slug: string): Promise<ActivityDetailDTO | null> {
        const cleanSlug = decodeURIComponent(slug || '').trim().toLowerCase();
        if (!cleanSlug) return null;

        try {
            const db = createAdminClient();

            // 1. Try direct DB lookup on slug column (works once migration is applied)
            const { data: bySlug, error: slugErr } = await db
                .from('activities')
                .select('*')
                .eq('slug', cleanSlug)
                .maybeSingle();

            if (!slugErr && bySlug) {
                return mapRowToActivityDTO(bySlug);
            }

            // 2. Fallback: support "<name>-<id>" or pure numeric "<id>" URLs
            const idMatch = cleanSlug.match(/(?:^|-)(\d+)$/);
            if (idMatch) {
                const candidateId = Number(idMatch[1]);
                if (!Number.isNaN(candidateId)) {
                    const { data: byId, error: idErr } = await db
                        .from('activities')
                        .select('*')
                        .eq('id', candidateId)
                        .maybeSingle();

                    if (!idErr && byId) {
                        return mapRowToActivityDTO(byId);
                    }
                }
            }

            // 3. Fallback: match computed slug across all activities
            const all = await this.getAllActivities();
            return all.find((a) => a.slug.toLowerCase() === cleanSlug) || null;
        } catch (err) {
            console.error('ActivityService.getActivityBySlug exception:', err);
            return null;
        }
    }

    static async getRelatedActivities(
        activity: ActivityDetailDTO,
        limit = 3
    ): Promise<ActivityDetailDTO[]> {
        const all = await this.getAllActivities();
        const others = all.filter((a) => a.id !== activity.id);

        // Prioritize same category or same district/location
        const scored = others.map((item) => {
            let score = 0;
            if (item.category.toLowerCase() === activity.category.toLowerCase()) score += 2;
            if (item.district.toLowerCase() === activity.district.toLowerCase()) score += 2;
            if (item.location_name.toLowerCase() === activity.location_name.toLowerCase()) score += 1;
            return { item, score };
        });

        scored.sort((a, b) => b.score - a.score);
        return scored.slice(0, limit).map((s) => s.item);
    }
}
