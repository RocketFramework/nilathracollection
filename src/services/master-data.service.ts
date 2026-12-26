import { createClient as createSupabaseClient } from '@/utils/supabase/client';
import { SupabaseClient } from '@supabase/supabase-js';

const supabase = createSupabaseClient();

export interface PaymentDetails {
    id?: string;
    bank_name?: string;
    branch_name?: string;
    account_name?: string;
    account_number?: string;
    swift_code?: string;
    proof_url?: string | null;
}

export interface VendorActivity {
    id?: string;
    vendor_id?: string;
    activity_id: number;
    vendor_price?: number;
    activity_name?: string; // Loaded from joining activities table
}

export interface Activity {
    id?: number;
    slug?: string | null;
    category: string;
    activity_name: string;
    location_name: string;
    district: string;
    lat?: number;
    lng?: number;
    description: string;
    detailed_description?: string | null;
    duration_hours: number;
    optimal_start_time?: string;
    optimal_end_time?: string;
    time_flexible: boolean;
    images?: string[];
    who_can_experience?: string | null;
    suitable_for_children?: boolean | null;
    suitable_for_elderly?: boolean | null;
    suitable_for_teams?: boolean | null;
    min_age?: number | null;
    difficulty_level?: string | null;
    rough_cost_per_person?: string | null;
    cost_notes?: string | null;
    best_time_of_year?: string | null;
    best_months?: string[] | null;
    highlights?: string[] | null;
    what_to_bring?: string[] | null;
    seo_title?: string | null;
    seo_description?: string | null;
}

export interface Vendor {
    id?: string;
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    lat?: number;
    lng?: number;
    description?: string;
    is_suspended?: boolean;
    has_contracted_price?: boolean;
    payment_detail_id?: string;
    payment_details?: PaymentDetails;
    vendor_activities?: VendorActivity[];
}

export interface Driver {
    id?: string;
    first_name: string;
    last_name?: string;
    phone?: string;
    license_number?: string;
    nic_number?: string;
    license_image_url?: string;
    approval_status?: string;
    approved_by?: string;
    approved_at?: string;
    is_suspended?: boolean;
    has_contracted_price?: boolean;
    per_day_rate?: number;
    payment_detail_id?: string;
    payment_details?: PaymentDetails;    review_score?: number | null; // 1-5, latest activity review only
    review_note?: string | null;
}

export interface TransportVehicle {
    id?: string;
    provider_id?: string;
    vehicle_type: string;
    make?: string;
    model?: string;
    make_and_model?: string; // legacy — kept for backward compatibility
    max_seat_capacity?: number; // excludes driver
    year_of_manufacture?: number;
    vehicle_number?: string;
    image_url?: string;
    approval_status?: string;
    approved_by?: string;
    approved_at?: string;
    with_driver?: boolean;
    km_rate?: number;
    day_rate?: number;
    max_km_per_day?: number;
    additional_km_rate?: number;
}

export interface TransportProvider {
    id?: string;
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    contact_person?: string;
    lat?: number;
    lng?: number;
    nic_number?: string;
    onboarding_code?: string;
    approval_status?: string;
    approved_by?: string;
    approved_at?: string;
    is_suspended?: boolean;
    has_contracted_price?: boolean;
    payment_detail_id?: string;
    payment_details?: PaymentDetails;
    transport_vehicles?: TransportVehicle[];    review_score?: number | null; // 1-5, latest activity review only
    review_note?: string | null;
}

export interface TourGuide {
    id?: string;
    first_name: string;
    last_name?: string;
    phone?: string;
    email?: string;
    address?: string;
    city?: string;
    district?: string;
    languages?: string[];
    license_id?: string;
    sltda_registration_number?: string;
    nic_number?: string;
    sltda_id_image_url?: string;
    approval_status?: string;
    approved_by?: string;
    approved_at?: string;
    german_proficiency?: boolean;
    french_proficiency?: boolean;
    experience_years?: number;
    is_suspended?: boolean;
    has_contracted_price?: boolean;
    daily_rate?: number;
    per_day_rate?: number;
    payment_detail_id?: string;
    payment_details?: PaymentDetails;
    review_score?: number | null; // 1-5, latest activity review only
    review_note?: string | null;
}
export interface Restaurant {
    id?: string;
    name: string;
    address?: string;
    city?: string;
    district?: string;
    cuisine_type?: string;
    contact_name?: string;
    contact_number?: string;
    email?: string;
    lat?: number;
    lng?: number;
    total_capacity?: number;
    has_breakfast: boolean;
    has_lunch: boolean;
    has_dinner: boolean;
    has_tea_cafe?: boolean;
    has_coffee_cafe?: boolean;
    has_juice_bar?: boolean;
    is_buffet: boolean;
    breakfast_rate_per_head?: number;
    lunch_rate_per_head?: number;
    dinner_rate_per_head?: number;
    tea_cafe_rate_per_head?: number;
    coffee_cafe_rate_per_head?: number;
    juice_bar_rate_per_head?: number;
    is_suspended?: boolean;
    has_contracted_price?: boolean;
    payment_detail_id?: string;
    payment_details?: PaymentDetails;    review_score?: number | null; // 1-5, latest activity review only
    review_note?: string | null;
}

export interface SeamlessConciergeCostItem {
    id?: string;
    cost_code: string;
    title: string;
    details?: string | null;
    category: string;
    default_cost: number;
    currency: string;
    costing_basis: string;
    is_generic?: boolean;
    is_active?: boolean;
    created_at?: string;
    updated_at?: string;
}

// --- Helper to save Payment Details ---
async function savePaymentDetails(details: PaymentDetails, client?: any): Promise<string | undefined> {
    const dbClient = client || supabase;
    if (!details || Object.keys(details).length === 0 || (!details.bank_name && !details.account_number)) return undefined;

    if (details.id) {
        // Update
        const { error } = await dbClient.from('payment_details').update(details).eq('id', details.id);
        if (error) throw error;
        return details.id;
    } else {
        // Insert
        const { data, error } = await dbClient.from('payment_details').insert([details]).select().single();
        if (error) throw error;
        return data.id;
    }
}

export class MasterDataService {

    // ==========================================
    // Activities CRUD
    // ==========================================
    static async getActivities(options?: {
        searchTerm?: string;
        page?: number;
        pageSize?: number;
        sortBy?: string;
        sortOrder?: 'asc' | 'desc';
        client?: SupabaseClient;
    }) {
        const supabaseClient = options?.client || supabase;
        let query = supabaseClient.from('activities').select('*', { count: 'exact' });

        if (options?.searchTerm) {
            query = query.or(`activity_name.ilike.%${options.searchTerm}%,location_name.ilike.%${options.searchTerm}%,category.ilike.%${options.searchTerm}%`);
        }

        if (options?.sortBy) {
            query = query.order(options.sortBy, { ascending: options.sortOrder !== 'desc' });
        } else {
            query = query.order('activity_name');
        }

        if (options?.page !== undefined && options?.pageSize !== undefined) {
            const from = options.page * options.pageSize;
            const to = from + options.pageSize - 1;
            query = query.range(from, to);
        }

        const { data, error, count } = await query;
        if (error) throw error;
        return { data: data as Activity[], count: count || 0 };
    }

    static async saveActivity(activity: Activity, client?: SupabaseClient): Promise<number> {
        const dbClient = client || supabase;
        const { id, ...rawData } = activity;
        const activityData: Record<string, any> = { ...rawData };

        if (typeof activityData.slug === 'string') {
            const normalized = activityData.slug
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '')
                .slice(0, 90);
            activityData.slug = normalized || null;
        }
        if (!activityData.slug && activityData.activity_name) {
            const base = `${activityData.activity_name}${activityData.location_name ? `-${activityData.location_name}` : ''}`
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/^-+|-+$/g, '')
                .slice(0, 90);
            activityData.slug = base || null;
        }

        if (id) {
            const { error } = await dbClient.from('activities').update(activityData).eq('id', id);
            if (error) throw error;
            return id;
        } else {
            const { data, error } = await dbClient.from('activities').insert([activityData]).select().single();
            if (error) throw error;
            return data.id;
        }
    }

    static async getActivity(id: string | number, client?: SupabaseClient): Promise<Activity> {
        const dbClient = client || supabase;
        const { data, error } = await dbClient.from('activities').select('*').eq('id', id).single();
        if (error) throw error;
        return data as Activity;
    }

    static async deleteActivity(id: string | number, client?: SupabaseClient): Promise<void> {
        const dbClient = client || supabase;
        const { error } = await dbClient.from('activities').delete().eq('id', id);
        if (error) throw error;
    }

    // ==========================================
    // Vendors CRUD
    // ==========================================
    static async getVendors(options?: {
        searchTerm?: string;
        page?: number;
        pageSize?: number;
        sortBy?: string;
        sortOrder?: 'asc' | 'desc';
        client?: SupabaseClient;
        ids?: string[];
    }) {
        const supabaseClient = options?.client || supabase;

        try {
            // 1. Initial Query for Vendors with count
            let query = supabaseClient.from('vendors').select('*, payment_details(*)', { count: 'exact' });

            if (options?.ids && options.ids.length > 0) {
                query = query.in('id', options.ids);
            }

            if (options?.searchTerm) {
                query = query.or(`name.ilike.%${options.searchTerm}%,email.ilike.%${options.searchTerm}%,phone.ilike.%${options.searchTerm}%`);
            }

            if (options?.sortBy) {
                query = query.order(options.sortBy, { ascending: options.sortOrder !== 'desc' });
            } else {
                query = query.order('name');
            }

            if (options?.page !== undefined && options?.pageSize !== undefined) {
                const from = options.page * options.pageSize;
                const to = from + options.pageSize - 1;
                query = query.range(from, to);
            }

            const { data: vendors, error: vError, count } = await query;

            if (vError) throw vError;
            if (!vendors) return { data: [], count: 0 };

            // 2. Fetch Vendor Activities along with Activity names
            const vendorIds = vendors.map((v: Vendor) => v.id);
            const { data: vendorActivities, error: vaError } = await supabaseClient
                .from('vendor_activities')
                .select(`
                    *,
                    activities:activities (
                        activity_name,
                        location_name,
                        district
                    )
                `)
                .in('vendor_id', vendorIds);

            if (vaError) {
                console.error("Error fetching vendor_activities, returning vendors only:", vaError);
                return { data: vendors as Vendor[], count: count || 0 };
            }

            // 3. Join in memory
            const mappedVendors = (vendors as Vendor[]).map(v => ({
                ...v,
                vendor_activities: (vendorActivities || [])
                    .filter((va: any) => va.vendor_id === v.id)
                    .map((va: any) => {
                        const actData = va.activities || va.activity;
                        const actName = Array.isArray(actData)
                            ? actData[0]?.activity_name
                            : actData?.activity_name;

                        return {
                            ...va,
                            activity_name: actName || va.name || 'Specific Activity'
                        };
                    })
            }));

            return { data: mappedVendors as Vendor[], count: count || 0 };
        } catch (err) {
            console.error("Critical error in getVendors service:", err);
            // Minimal fallback for production stability (non-paginated if error occurs)
            const { data, count } = await supabaseClient.from('vendors').select('*', { count: 'exact' }).limit(50);
            return { data: (data || []) as Vendor[], count: count || 0 };
        }
    }

    static async getVendorsForActivity(activityId: number | string) {
        // 1. Go to vendor_activities table to filter by activity to select vendor id
        const { data: vaData, error: vaError } = await supabase
            .from('vendor_activities')
            .select('vendor_id, vendor_price')
            .eq('activity_id', Number(activityId));

        if (vaError) throw vaError;
        if (!vaData || vaData.length === 0) return [];

        const vendorIds = vaData.map(va => va.vendor_id);

        // 2. Go to vendors table to select all the vendors who support this activity
        const { data: vendorsData, error: vError } = await supabase
            .from('vendors')
            .select('*, payment_details(*)')
            .in('id', vendorIds)
            .eq('is_suspended', false);

        if (vError) throw vError;

        // 3. Re-attach the specific vendor activity price so the UI has it readily available
        return vendorsData.map(v => {
            const mappedVa = vaData.find(va => va.vendor_id === v.id);
            return {
                ...v,
                vendor_activities: mappedVa ? [{
                    activity_id: Number(activityId),
                    vendor_price: mappedVa.vendor_price,
                    vendor_id: v.id
                }] : []
            };
        }) as Vendor[];
    }

    static async getVendor(id: string, options?: { client?: any }) {
        const dbClient = options?.client || supabase;
        const { data, error } = await dbClient.from('vendors').select('*, payment_details(*)').eq('id', id).single();
        if (error) throw error;

        // Fetch vendor activities
        const { data: vActivities, error: vActsError } = await dbClient
            .from('vendor_activities')
            .select(`
                id, vendor_id, activity_id, vendor_price,
                activities (activity_name)
            `).eq('vendor_id', id);

        if (vActsError) throw vActsError;

        const mappedActs = (vActivities as unknown as Array<{
            id: string;
            vendor_id: string;
            activity_id: number;
            vendor_price: number;
            activities: { activity_name: string } | Array<{ activity_name: string }> | null;
        }>).map((va) => {
            const actName = Array.isArray(va.activities)
                ? va.activities[0]?.activity_name
                : va.activities?.activity_name;
            return {
                id: va.id,
                vendor_id: va.vendor_id,
                activity_id: va.activity_id,
                vendor_price: va.vendor_price,
                activity_name: actName
            };
        });

        return { ...data, vendor_activities: mappedActs } as Vendor;
    }

    static async saveVendor(vendor: Vendor, options?: { client?: any }) {
        const dbClient = options?.client || supabase;
        const { payment_details, vendor_activities, id, payment_detail_id, ...vendorData } = vendor;

        let activePaymentId = payment_detail_id;
        if (payment_details) {
            activePaymentId = await savePaymentDetails(payment_details, dbClient);
        }

        const payload = { ...vendorData, payment_detail_id: activePaymentId };

        let savedVendorId = id;

        if (id) {
            // Update
            const { error } = await dbClient.from('vendors').update(payload).eq('id', id);
            if (error) throw error;

            // Wipe existing mapped activities for simple rewrite
            await dbClient.from('vendor_activities').delete().eq('vendor_id', id);
        } else {
            // Insert
            const { data, error } = await dbClient.from('vendors').insert([payload]).select().single();
            if (error) throw error;
            savedVendorId = data.id;
        }

        // Insert Vendor Activities mapping
        if (vendor_activities && vendor_activities.length > 0 && savedVendorId) {
            const mappedToInsert = vendor_activities.map(va => ({
                vendor_id: savedVendorId,
                activity_id: va.activity_id,
                vendor_price: va.vendor_price
            }));
            const { error: actsError } = await dbClient.from('vendor_activities').insert(mappedToInsert);
            if (actsError) throw actsError;
        }

        return savedVendorId;
    }

    static async deleteVendor(id: string, options?: { client?: SupabaseClient }) {
        const dbClient = options?.client || supabase;
        const { error: actErr } = await dbClient.from('vendor_activities').delete().eq('vendor_id', id);
        if (actErr) {
            console.warn("Notice deleting vendor activities:", actErr.message);
        }
        const { error } = await dbClient.from('vendors').delete().eq('id', id);
        if (error) throw error;
        return true;
    }

    // ==========================================
    // Transport Providers CRUD
    // ==========================================
    static async getTransportProviders(options?: {
        searchTerm?: string;
        page?: number;
        pageSize?: number;
        sortBy?: string;
        sortOrder?: 'asc' | 'desc';
        client?: SupabaseClient;
        ids?: string[];
    }) {
        const supabaseClient = options?.client || supabase;
        try {
            // 1. Initial Query for Transport Providers
            let query = supabaseClient.from('transport_providers').select('*, payment_details(*)', { count: 'exact' });

            if (options?.ids && options.ids.length > 0) {
                query = query.in('id', options.ids);
            }

            if (options?.searchTerm) {
                const term = options.searchTerm.trim();
                if (term) {
                    const vehicleOrFilters = [
                        `vehicle_type.ilike.%${term}%`,
                        `make.ilike.%${term}%`,
                        `model.ilike.%${term}%`,
                        `make_and_model.ilike.%${term}%`,
                        `vehicle_number.ilike.%${term}%`
                    ];
                    const numTerm = parseInt(term, 10);
                    if (!isNaN(numTerm)) {
                        vehicleOrFilters.push(`year_of_manufacture.eq.${numTerm}`);
                    }

                    const { data: matchingVehicles } = await supabaseClient
                        .from('transport_vehicles')
                        .select('provider_id')
                        .or(vehicleOrFilters.join(','));

                    const matchingProviderIds = Array.from(
                        new Set((matchingVehicles || []).map((v: any) => v.provider_id).filter(Boolean))
                    );

                    const providerOrFilters = [
                        `name.ilike.%${term}%`,
                        `email.ilike.%${term}%`,
                        `phone.ilike.%${term}%`,
                        `nic_number.ilike.%${term}%`,
                        `contact_person.ilike.%${term}%`
                    ];

                    if (matchingProviderIds.length > 0) {
                        providerOrFilters.push(`id.in.(${matchingProviderIds.join(',')})`);
                    }

                    query = query.or(providerOrFilters.join(','));
                }
            }

            if (options?.sortBy) {
                query = query.order(options.sortBy, { ascending: options.sortOrder !== 'desc' });
            } else {
                query = query.order('name');
            }

            if (options?.page !== undefined && options?.pageSize !== undefined) {
                const from = options.page * options.pageSize;
                const to = from + options.pageSize - 1;
                query = query.range(from, to);
            }

            const { data: providers, error: pError, count } = await query;

            if (pError) throw pError;
            if (!providers) return { data: [], count: 0 };

            // 2. Fetch associated vehicles
            const providerIds = providers.map((p: TransportProvider) => p.id);
            const { data: vehicles, error: vError } = await supabaseClient
                .from('transport_vehicles')
                .select('*')
                .in('provider_id', providerIds);

            if (vError) {
                console.error("Error fetching vehicles, returning providers only:", vError);
                return { data: providers as TransportProvider[], count: count || 0 };
            }

            // 3. Join in memory
            const mappedProviders = (providers as TransportProvider[]).map(p => ({
                ...p,
                transport_vehicles: (vehicles || []).filter((v: any) => v.provider_id === p.id)
            }));

            return { data: mappedProviders as TransportProvider[], count: count || 0 };
        } catch (err) {
            console.error("Error in getTransportProviders:", err);
            const { data, count } = await supabaseClient.from('transport_providers').select('*, payment_details(*)', { count: 'exact' }).limit(50);
            return { data: (data || []) as TransportProvider[], count: count || 0 };
        }
    }

    static async getTransportProvider(id: string, options?: { client?: any }) {
        const dbClient = options?.client || supabase;
        const { data, error } = await dbClient.from('transport_providers').select('*, payment_details(*), transport_vehicles(*)').eq('id', id).single();
        if (error) throw error;
        return data as TransportProvider;
    }

    static async saveTransportProvider(provider: TransportProvider, options?: { client?: any }) {
        const dbClient = options?.client || supabase;
        const { payment_details, transport_vehicles, id, payment_detail_id, ...providerData } = provider;

        let activePaymentId = payment_detail_id;
        if (payment_details) {
            activePaymentId = await savePaymentDetails(payment_details, dbClient);
        }

        const payload = { ...providerData, payment_detail_id: activePaymentId };

        let savedProviderId = id;

        if (id) {
            const { error } = await dbClient.from('transport_providers').update(payload).eq('id', id);
            if (error) throw error;

            // Attempt to clean up vehicles that were removed in the UI
            if (transport_vehicles) {
                const { data: existingVehicles } = await dbClient.from('transport_vehicles').select('id').eq('provider_id', id);
                const incomingIds = transport_vehicles.map(v => v.id).filter(Boolean);
                
                if (existingVehicles) {
                    const toDelete = existingVehicles.map((v: any) => v.id).filter((vid: any) => !incomingIds.includes(vid));
                    if (toDelete.length > 0) {
                        const { error: delErr } = await dbClient.from('transport_vehicles').delete().in('id', toDelete);
                        if (delErr) {
                            console.warn("Skipping deletion of some vehicles due to active database relationships:", delErr);
                        }
                    }
                }
            }
        } else {
            const { data, error } = await dbClient.from('transport_providers').insert([payload]).select().single();
            if (error) throw error;
            savedProviderId = data.id;
        }

        if (transport_vehicles && transport_vehicles.length > 0 && savedProviderId) {
            const mappedVehicles = transport_vehicles.map(v => ({
                id: v.id || crypto.randomUUID(),
                provider_id: savedProviderId,
                vehicle_type: v.vehicle_type,
                make: v.make || null,
                model: v.model || null,
                // Keep make_and_model in sync for any legacy consumers
                make_and_model: [v.make, v.model].filter(Boolean).join(' ') || v.make_and_model || null,
                max_seat_capacity: v.max_seat_capacity ?? null,
                year_of_manufacture: v.year_of_manufacture,
                vehicle_number: v.vehicle_number,
                with_driver: v.with_driver !== undefined ? v.with_driver : true,
                km_rate: v.km_rate,
                day_rate: v.day_rate,
                max_km_per_day: v.max_km_per_day,
                additional_km_rate: v.additional_km_rate,
                image_url: v.image_url || null,
                approval_status: v.approval_status || 'Pending',
                approved_by: v.approved_by || null,
                approved_at: v.approved_at || null
            }));
            
            const { error: vehError } = await dbClient.from('transport_vehicles').upsert(mappedVehicles, { onConflict: 'id' });
            if (vehError) throw vehError;
        }

        return savedProviderId;
    }

    static async deleteTransportProvider(id: string, options?: { client?: SupabaseClient }) {
        const dbClient = options?.client || supabase;
        const { error: vehErr } = await dbClient.from('transport_vehicles').delete().eq('provider_id', id);
        if (vehErr) {
            console.warn("Notice deleting associated vehicles:", vehErr.message);
        }

        const { error } = await dbClient.from('transport_providers').delete().eq('id', id);
        if (error) throw error;
        return true;
    }

    // ==========================================
    // Drivers CRUD
    // ==========================================
    static async getDrivers(options?: {
        searchTerm?: string;
        page?: number;
        pageSize?: number;
        sortBy?: string;
        sortOrder?: 'asc' | 'desc';
        client?: SupabaseClient;
    }) {
        const supabaseClient = options?.client || supabase;
        let query = supabaseClient.from('drivers').select('*, payment_details(*)', { count: 'exact' });

        if (options?.searchTerm) {
            query = query.or(`first_name.ilike.%${options.searchTerm}%,last_name.ilike.%${options.searchTerm}%,phone.ilike.%${options.searchTerm}%`);
        }

        if (options?.sortBy) {
            query = query.order(options.sortBy, { ascending: options.sortOrder !== 'desc' });
        } else {
            query = query.order('first_name');
        }

        if (options?.page !== undefined && options?.pageSize !== undefined) {
            const from = options.page * options.pageSize;
            const to = from + options.pageSize - 1;
            query = query.range(from, to);
        }

        const { data, error, count } = await query;
        if (error) throw error;
        return { data: data as Driver[], count: count || 0 };
    }

    static async getDriver(id: string, options?: { client?: any }) {
        const dbClient = options?.client || supabase;
        const { data, error } = await dbClient.from('drivers').select('*, payment_details(*)').eq('id', id).single();
        if (error) throw error;
        return data as Driver;
    }

    static async saveDriver(driver: Driver, options?: { client?: any }) {
        const dbClient = options?.client || supabase;
        const { payment_details, id, payment_detail_id, ...driverData } = driver;

        let activePaymentId = payment_detail_id;
        if (payment_details) {
            activePaymentId = await savePaymentDetails(payment_details, dbClient);
        }

        const payload = { ...driverData, payment_detail_id: activePaymentId };

        let savedId = id;
        if (id) {
            const { error } = await dbClient.from('drivers').update(payload).eq('id', id);
            if (error) throw error;
        } else {
            const { data, error } = await dbClient.from('drivers').insert([payload]).select().single();
            if (error) throw error;
            savedId = data.id;
        }
        return savedId;
    }

    static async deleteDriver(id: string, options?: { client?: SupabaseClient }) {
        const dbClient = options?.client || supabase;
        const { error } = await dbClient.from('drivers').delete().eq('id', id);
        if (error) throw error;
        return true;
    }

    // ==========================================
    // Tour Guides CRUD
    // ==========================================
    static async getTourGuides(options?: {
        searchTerm?: string;
        page?: number;
        pageSize?: number;
        sortBy?: string;
        sortOrder?: 'asc' | 'desc';
        client?: SupabaseClient;
        ids?: string[];
    }) {
        const supabaseClient = options?.client || supabase;
        let query = supabaseClient.from('tour_guides').select('*, payment_details(*)', { count: 'exact' });

        if (options?.ids && options.ids.length > 0) {
            query = query.in('id', options.ids);
        }

        if (options?.searchTerm) {
            query = query.or(`first_name.ilike.%${options.searchTerm}%,last_name.ilike.%${options.searchTerm}%,phone.ilike.%${options.searchTerm}%`);
        }

        if (options?.sortBy) {
            query = query.order(options.sortBy, { ascending: options.sortOrder !== 'desc' });
        } else {
            query = query.order('first_name');
        }

        if (options?.page !== undefined && options?.pageSize !== undefined) {
            const from = options.page * options.pageSize;
            const to = from + options.pageSize - 1;
            query = query.range(from, to);
        }

        const { data, error, count } = await query;
        if (error) throw error;
        const mappedData = (data || []).map((item: any) => ({
            ...item,
            per_day_rate: item.daily_rate ?? item.per_day_rate ?? 20
        }));
        return { data: mappedData as TourGuide[], count: count || 0 };
    }

    static async getTourGuide(id: string, options?: { client?: any }) {
        const dbClient = options?.client || supabase;
        const { data, error } = await dbClient.from('tour_guides').select('*, payment_details(*)').eq('id', id).single();
        if (error) throw error;
        return {
            ...data,
            per_day_rate: data?.daily_rate ?? data?.per_day_rate ?? 20
        } as TourGuide;
    }

    static async saveTourGuide(guide: TourGuide, options?: { client?: any }) {
        const dbClient = options?.client || supabase;
        const { payment_details, id, payment_detail_id, per_day_rate, daily_rate, ...guideData } = guide;

        let activePaymentId = payment_detail_id;
        if (payment_details) {
            activePaymentId = await savePaymentDetails(payment_details, dbClient);
        }

        const rate = daily_rate ?? per_day_rate;

        const payload: Record<string, any> = {
            ...guideData,
            payment_detail_id: activePaymentId
        };

        if (rate !== undefined) {
            payload.daily_rate = rate;
        }

        let savedId = id;
        if (id) {
            const { error } = await dbClient.from('tour_guides').update(payload).eq('id', id);
            if (error) throw error;
        } else {
            const { data, error } = await dbClient.from('tour_guides').insert([payload]).select().single();
            if (error) throw error;
            savedId = data.id;
        }
        return savedId;
    }

    static async deleteTourGuide(id: string, options?: { client?: SupabaseClient }) {
        const dbClient = options?.client || supabase;
        const { error } = await dbClient.from('tour_guides').delete().eq('id', id);
        if (error) throw error;
        return true;
    }

    // ==========================================
    // Restaurants CRUD
    // ==========================================
    static async getRestaurants(options?: {
        searchTerm?: string;
        page?: number;
        pageSize?: number;
        sortBy?: string;
        sortOrder?: 'asc' | 'desc';
        client?: SupabaseClient;
        ids?: string[];
    }) {
        const supabaseClient = options?.client || supabase;
        let query = supabaseClient.from('restaurants').select('*, payment_details(*)', { count: 'exact' });

        if (options?.ids && options.ids.length > 0) {
            query = query.in('id', options.ids);
        }

        if (options?.searchTerm) {
            query = query.or(`name.ilike.%${options.searchTerm}%,address.ilike.%${options.searchTerm}%,email.ilike.%${options.searchTerm}%`);
        }

        if (options?.sortBy) {
            query = query.order(options.sortBy, { ascending: options.sortOrder !== 'desc' });
        } else {
            query = query.order('name');
        }

        if (options?.page !== undefined && options?.pageSize !== undefined) {
            const from = options.page * options.pageSize;
            const to = from + options.pageSize - 1;
            query = query.range(from, to);
        }

        const { data, error, count } = await query;
        if (error) throw error;
        return { data: data as Restaurant[], count: count || 0 };
    }

    static async getRestaurant(id: string, options?: { client?: any }) {
        const dbClient = options?.client || supabase;
        const { data, error } = await dbClient.from('restaurants').select('*, payment_details(*)').eq('id', id).single();
        if (error) throw error;
        return data as Restaurant;
    }

    static async saveRestaurant(restaurant: Restaurant, options?: { client?: any }) {
        const dbClient = options?.client || supabase;
        const { payment_details, id, payment_detail_id, ...restaurantData } = restaurant;

        let activePaymentId = payment_detail_id;
        if (payment_details) {
            activePaymentId = await savePaymentDetails(payment_details, dbClient);
        }

        const payload = { ...restaurantData, payment_detail_id: activePaymentId };

        let savedId = id;
        if (id) {
            const { error } = await dbClient.from('restaurants').update(payload).eq('id', id);
            if (error) throw error;
        } else {
            const { data, error } = await dbClient.from('restaurants').insert([payload]).select().single();
            if (error) throw error;
            savedId = data.id;
        }
        return savedId;
    }

    static async deleteRestaurant(id: string, options?: { client?: SupabaseClient }) {
        const dbClient = options?.client || supabase;
        const { error } = await dbClient.from('restaurants').delete().eq('id', id);
        if (error) throw error;
        return true;
    }

    // ==========================================
    // Seamless Concierge Cost Items CRUD
    // ==========================================
    static async getSeamlessConciergeCostItems(options?: {
        searchTerm?: string;
        page?: number;
        pageSize?: number;
        sortBy?: string;
        sortOrder?: 'asc' | 'desc';
        client?: SupabaseClient;
        ids?: string[];
    }) {
        const supabaseClient = options?.client || supabase;
        let query = supabaseClient.from('seamless_concierge_cost_items').select('*', { count: 'exact' });

        if (options?.ids && options.ids.length > 0) {
            query = query.in('id', options.ids);
        }

        if (options?.searchTerm) {
            query = query.or(`title.ilike.%${options.searchTerm}%,cost_code.ilike.%${options.searchTerm}%,category.ilike.%${options.searchTerm}%`);
        }

        if (options?.sortBy) {
            query = query.order(options.sortBy, { ascending: options.sortOrder !== 'desc' });
        } else {
            query = query.order('cost_code');
        }

        if (options?.page !== undefined && options?.pageSize !== undefined) {
            const from = options.page * options.pageSize;
            const to = from + options.pageSize - 1;
            query = query.range(from, to);
        }

        const { data, error, count } = await query;
        if (error) throw error;
        return { data: data as SeamlessConciergeCostItem[], count: count || 0 };
    }

    static async getSeamlessConciergeCostItem(id: string, options?: { client?: SupabaseClient }) {
        const dbClient = options?.client || supabase;
        const { data, error } = await dbClient.from('seamless_concierge_cost_items').select('*').eq('id', id).single();
        if (error) throw error;
        return data as SeamlessConciergeCostItem;
    }

    static async saveSeamlessConciergeCostItem(item: SeamlessConciergeCostItem, options?: { client?: SupabaseClient }) {
        const dbClient = options?.client || supabase;
        const { id, created_at, updated_at, ...itemData } = item;

        const payload = {
            ...itemData,
            updated_at: new Date().toISOString()
        };

        let savedId = id;
        if (id) {
            const { error } = await dbClient.from('seamless_concierge_cost_items').update(payload).eq('id', id);
            if (error) throw error;
        } else {
            const { data, error } = await dbClient.from('seamless_concierge_cost_items').insert([payload]).select().single();
            if (error) throw error;
            savedId = data.id;
        }
        return savedId;
    }

    static async deleteSeamlessConciergeCostItem(id: string, options?: { client?: SupabaseClient }) {
        const dbClient = options?.client || supabase;
        const { error } = await dbClient.from('seamless_concierge_cost_items').delete().eq('id', id);
        if (error) throw error;
        return true;
    }

    /**
     * Approves a partner entity (tour guide, transport provider, transport vehicle, or driver)
     * and records approved_by (user ID) and approved_at (timestamp).
     */
    static async approvePartnerRecord(
        entityType: 'guide' | 'transport' | 'vehicle' | 'driver',
        id: string,
        approverId?: string,
        options?: { client?: SupabaseClient }
    ) {
        const dbClient = options?.client || supabase;
        const now = new Date().toISOString();
        const payload: Record<string, any> = {
            approval_status: 'Approved',
            approved_at: now
        };
        if (approverId) {
            payload.approved_by = approverId;
        }

        const tableName = entityType === 'guide'
            ? 'tour_guides'
            : entityType === 'transport'
            ? 'transport_providers'
            : entityType === 'vehicle'
            ? 'transport_vehicles'
            : 'drivers';

        const { data, error } = await dbClient
            .from(tableName)
            .update(payload)
            .eq('id', id)
            .select()
            .single();

        if (error) throw error;
        return data;
    }

    /**
     * Upload a partner verification image (SLTDA guide ID image or vehicle photo)
     * to the 'partner-documents' bucket and return the public URL.
     */
    static async uploadPartnerDocumentImage(file: File, folder: string = 'documents'): Promise<string> {
        const fileExt = file.name.split('.').pop();
        const fileName = `${folder}/${Math.random().toString(36).substring(2, 12)}_${Date.now()}.${fileExt}`;

        // Attempt upload to 'partner-documents' bucket, fallback to 'payment-proofs' if needed
        let bucketName = 'partner-documents';
        let { error: uploadError } = await supabase.storage
            .from(bucketName)
            .upload(fileName, file, { upsert: true });

        if (uploadError) {
            console.warn(`Failed to upload to ${bucketName}, trying fallback bucket:`, uploadError.message);
            bucketName = 'payment-proofs';
            const res = await supabase.storage.from(bucketName).upload(fileName, file, { upsert: true });
            if (res.error) throw res.error;
        }

        const { data } = supabase.storage
            .from(bucketName)
            .getPublicUrl(fileName);

        return data.publicUrl;
    }
}
