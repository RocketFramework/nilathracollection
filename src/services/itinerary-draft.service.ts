import { createClient } from '@supabase/supabase-js';
import { createClient as createServerClient } from '../utils/supabase/server';
import { createAdminClient } from '../utils/supabase/admin';
import { DraftItineraryVersion, ItineraryLock, InternalItineraryBlock } from '../other/interfaces';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
const supabase = createClient(supabaseUrl, supabaseAnonKey);

export class ItineraryDraftService {
    // 1. Get all draft versions for a tour (metadata only)
    static async getDraftVersions(tourId: string): Promise<Omit<DraftItineraryVersion, 'itinerary_data'>[]> {
        const supabaseAdmin = createAdminClient();
        const { data, error } = await supabaseAdmin
            .from('draft_itinerary_versions')
            .select('id, tour_id, version_number, label, created_by, created_at, parent_version_id, adults, children, infants, single_rooms, double_rooms, triple_rooms, family_rooms')
            .eq('tour_id', tourId)
            .order('version_number', { ascending: false });

        if (error) throw error;
        return data as Omit<DraftItineraryVersion, 'itinerary_data'>[];
    }

    // 2. Save or update a draft version
    static async saveDraftVersion(
        tourId: string,
        itineraryData: InternalItineraryBlock[],
        label: string | null,
        userId: string | null,
        versionId: string | null = null,
        parentVersionId: string | null = null,
        counts?: {
            adults: number;
            children: number;
            infants: number;
            single_rooms: number;
            double_rooms: number;
            triple_rooms: number;
            family_rooms: number;
        }
    ): Promise<DraftItineraryVersion> {
        const supabaseAdmin = createAdminClient();

        // If versionId is provided, try updating the existing version
        if (versionId) {
            const updatePayload: any = {
                itinerary_data: itineraryData,
                adults: counts?.adults ?? 2,
                children: counts?.children ?? 0,
                infants: counts?.infants ?? 0,
                single_rooms: counts?.single_rooms ?? 0,
                double_rooms: counts?.double_rooms ?? 0,
                triple_rooms: counts?.triple_rooms ?? 0,
                family_rooms: counts?.family_rooms ?? 0
            };
            if (label && label.trim() !== '') {
                updatePayload.label = label;
            }
            const { data, error } = await supabaseAdmin
                .from('draft_itinerary_versions')
                .update(updatePayload)
                .eq('id', versionId)
                .select('*')
                .maybeSingle();

            if (!error && data) {
                return data as DraftItineraryVersion;
            }
        }

        // Otherwise create a new version snapshot (retry on 23505 in case of concurrent saves)
        let lastError: any = null;
        for (let attempt = 0; attempt < 3; attempt++) {
            const { data: latest, error: fetchError } = await supabaseAdmin
                .from('draft_itinerary_versions')
                .select('version_number')
                .eq('tour_id', tourId)
                .order('version_number', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (fetchError) throw fetchError;
            const nextVersion = latest ? latest.version_number + 1 : 1;

            const { data, error } = await supabaseAdmin
                .from('draft_itinerary_versions')
                .insert([{
                    tour_id: tourId,
                    version_number: nextVersion,
                    label,
                    itinerary_data: itineraryData,
                    created_by: userId,
                    parent_version_id: parentVersionId,
                    adults: counts?.adults ?? 2,
                    children: counts?.children ?? 0,
                    infants: counts?.infants ?? 0,
                    single_rooms: counts?.single_rooms ?? 0,
                    double_rooms: counts?.double_rooms ?? 0,
                    triple_rooms: counts?.triple_rooms ?? 0,
                    family_rooms: counts?.family_rooms ?? 0
                }])
                .select('*')
                .single();

            if (!error && data) {
                return data as DraftItineraryVersion;
            }
            if ((error as any)?.code === '23505') {
                lastError = error;
                continue;
            }
            throw error;
        }
        throw lastError || new Error('Failed to save draft version after retries.');
    }

    // 3. Acquire a lock on an itinerary
    static async acquireLock(tourId: string, userId: string, lockDurationMinutes: number = 5): Promise<ItineraryLock | null> {
        const supabaseAdmin = createAdminClient();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + lockDurationMinutes * 60 * 1000);

        // Check if there is an active lock by someone else
        const { data: existingLock, error: checkError } = await supabaseAdmin
            .from('itinerary_locks')
            .select('*')
            .eq('tour_id', tourId)
            .maybeSingle();

        if (checkError) throw checkError;

        if (existingLock) {
            const isExpired = new Date(existingLock.expires_at).getTime() < now.getTime();
            const isOwnedBySelf = existingLock.locked_by === userId;

            if (!isExpired && !isOwnedBySelf) {
                // Active lock exists by someone else - cannot acquire
                return null;
            }

            // Lock is expired or owned by self - update it
            const { data, error } = await supabaseAdmin
                .from('itinerary_locks')
                .update({
                    locked_by: userId,
                    locked_at: now.toISOString(),
                    expires_at: expiresAt.toISOString()
                })
                .eq('tour_id', tourId)
                .select('*')
                .single();

            if (error) throw error;
            return data as ItineraryLock;
        }

        // No lock exists - insert a new one
        const { data, error } = await supabaseAdmin
            .from('itinerary_locks')
            .insert([{
                tour_id: tourId,
                locked_by: userId,
                locked_at: now.toISOString(),
                expires_at: expiresAt.toISOString()
            }])
            .select('*')
            .single();

        if (error) throw error;
        return data as ItineraryLock;
    }

    // 4. Refresh lock (Heartbeat)
    static async refreshLock(tourId: string, userId: string, lockDurationMinutes: number = 5): Promise<ItineraryLock | null> {
        const supabaseAdmin = createAdminClient();
        const now = new Date();
        const expiresAt = new Date(now.getTime() + lockDurationMinutes * 60 * 1000);

        const { data, error } = await supabaseAdmin
            .from('itinerary_locks')
            .update({
                expires_at: expiresAt.toISOString()
            })
            .eq('tour_id', tourId)
            .eq('locked_by', userId)
            .select('*')
            .maybeSingle();

        if (error) throw error;
        return data as ItineraryLock | null;
    }

    // 5. Release a lock
    static async releaseLock(tourId: string, userId: string): Promise<boolean> {
        const supabaseAdmin = createAdminClient();
        const { error } = await supabaseAdmin
            .from('itinerary_locks')
            .delete()
            .eq('tour_id', tourId)
            .eq('locked_by', userId);

        if (error) throw error;
        return true;
    }

    // 6. Check active lock status
    static async checkLockStatus(tourId: string): Promise<ItineraryLock | null> {
        const serverClient = await createServerClient();
        const { data, error } = await serverClient
            .from('itinerary_locks')
            .select('*')
            .eq('tour_id', tourId)
            .maybeSingle();

        if (error) throw error;
        if (!data) return null;

        const now = new Date();
        const isExpired = new Date(data.expires_at).getTime() < now.getTime();
        return isExpired ? null : (data as ItineraryLock);
    }

    // 7. Get a specific draft version (with full itinerary_data)
    static async getDraftVersion(versionId: string): Promise<DraftItineraryVersion> {
        const supabaseAdmin = createAdminClient();
        const { data, error } = await supabaseAdmin
            .from('draft_itinerary_versions')
            .select('*')
            .eq('id', versionId)
            .single();

        if (error) throw error;
        return data as DraftItineraryVersion;
    }
}
