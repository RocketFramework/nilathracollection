import { createClient as createSupabaseClient } from '@/utils/supabase/client';
import { CreateRequestDTO, UpdateRequestDTO } from '../dtos/request.dto';
import { createAdminClient } from '../utils/supabase/admin';

const getSupabase = () => createSupabaseClient();

export class RequestService {
    static async createRequest(dto: CreateRequestDTO, touristId?: string) {
        // Generate ID ahead of time so we don't need .select() (which fails RLS for anonymous users trying to read)
        const requestId = crypto.randomUUID();

        const requestData = {
            id: requestId,
            tourist_id: touristId || null,
            email: dto.email,
            name: dto.name,
            phone_number: dto.phone_number || null,
            note: dto.note,
            request_type: dto.request_type,
            departure_country: dto.departure_country,
            budget: dto.budget || (dto as any).estimated_price,
            start_date: dto.start_date,
            duration_nights: dto.duration_nights || (dto as any).nights,
            adults: dto.adults,
            children: dto.children,
            infants: dto.infants,
        };

        const { error: reqError } = await getSupabase()
            .from('requests')
            .insert(requestData);

        if (reqError) throw reqError;

        return { id: requestId };
    }

    /**
     * Updates request status in the database and triggers email notifications.
     */
    static async updateRequestStatus(requestId: string, dto: UpdateRequestDTO) {
        const supabaseAdmin = createAdminClient();
        const nowIso = new Date().toISOString();

        // 1. Lightweight fetch of only the fields needed for email context & status diff check
        const { data: request } = await supabaseAdmin
            .from('requests')
            .select(`
                status,
                name,
                email,
                request_type,
                tourist:users!requests_tourist_id_fkey(
                    email,
                    tourist_profile:tourist_profiles(first_name, last_name)
                )
            `)
            .eq('id', requestId)
            .single();

        // 2. Update request and linked tour status in parallel
        const [reqUpdateRes, tourUpdateRes] = await Promise.all([
            supabaseAdmin
                .from('requests')
                .update({ status: dto.status })
                .eq('id', requestId)
                .select('id, status')
                .single(),
            dto.status
                ? supabaseAdmin
                    .from('tours')
                    .update({ status: dto.status, updated_at: nowIso })
                    .eq('request_id', requestId)
                : Promise.resolve({ error: null }),
        ]);

        if (reqUpdateRes.error) throw reqUpdateRes.error;
        if (tourUpdateRes.error) {
            console.error('Failed to sync status to linked tour:', tourUpdateRes.error);
        }

        const prevReq: any = request;

        // 3. Dispatch status update email in the background so the status change returns immediately
        if (prevReq && prevReq.status !== dto.status) {
            const tpRaw = prevReq.tourist?.tourist_profile;
            const touristProfile = Array.isArray(tpRaw) ? tpRaw[0] : tpRaw;
            const customerName = touristProfile?.first_name
                ? `${touristProfile.first_name} ${touristProfile.last_name || ''}`.trim()
                : prevReq.name || 'Client';
            const customerEmail = prevReq.email || prevReq.tourist?.email;
            const packageName = prevReq.request_type;

            if (customerEmail) {
                const sendTask = async () => {
                    try {
                        const { emailService } = await import('./email.service');
                        await emailService.sendRequestStatusUpdateEmail({
                            customerEmail,
                            customerName,
                            newStatus: dto.status || '',
                            requestId,
                            packageName: packageName !== 'inquiry' ? packageName : undefined
                        });
                    } catch (emailErr) {
                        console.error('Failed to send status update email:', emailErr);
                    }
                };

                try {
                    const { after } = await import('next/server');
                    after(sendTask);
                } catch {
                    void sendTask();
                }
            }
        }

        return reqUpdateRes.data;
    }

    static async getAllRequests(page: number = 1, pageSize: number = 10, customClient?: any) {
        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;
        const client = customClient || getSupabase();

                const { data, count, error } = await client
            .from('requests')
            .select(`
                id,
                email,
                name,
                phone_number,
                departure_country,
                budget,
                start_date,
                duration_nights,
                adults,
                children,
                infants,
                request_type,
                status,
                created_at,
                admin_assigned_to,
                tourist:users!requests_tourist_id_fkey(
                    email,
                    tourist_profile:tourist_profiles(first_name, last_name)
                )
            `, { count: 'exact' })
            .order('created_at', { ascending: false })
            .range(from, to);

        if (error) throw error;
        return { data, count };
    }

    static async getRequestsWithFilters(filters: {
        status?: string;
        dateFrom?: string;
        dateTo?: string;
        email?: string;
        adminAssignedTo?: string;
        adminAssignedToIds?: string[];
        nightsOperator?: 'Higher than' | 'Lower than';
        nightsValue?: number;
    }, page: number = 1, pageSize: number = 10, customClient?: any) {
        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;
        const client = customClient || getSupabase();

        let query = client
            .from('requests')
            .select(`
                id,
                email,
                name,
                phone_number,
                departure_country,
                budget,
                start_date,
                duration_nights,
                adults,
                children,
                infants,
                request_type,
                status,
                created_at,
                admin_assigned_to,
                tourist:users!requests_tourist_id_fkey(
                    email,
                    tourist_profile:tourist_profiles(first_name, last_name)
                )
            `, { count: 'exact' })
            .order('created_at', { ascending: false });

        if (filters.status) {
            query = query.eq('status', filters.status);
        }

        if (filters.dateFrom) {
            query = query.gte('created_at', filters.dateFrom);
        }

        if (filters.dateTo) {
            // Add 1 day to include the whole day
            const nextDay = new Date(filters.dateTo);
            nextDay.setDate(nextDay.getDate() + 1);
            query = query.lt('created_at', nextDay.toISOString().split('T')[0]);
        }

        if (filters.email) {
            query = query.ilike('email', `%${filters.email}%`);
        }

        if (filters.adminAssignedToIds && filters.adminAssignedToIds.length > 0) {
            if (filters.adminAssignedTo && filters.adminAssignedTo !== 'unassigned' && filters.adminAssignedToIds.includes(filters.adminAssignedTo)) {
                query = query.eq('admin_assigned_to', filters.adminAssignedTo);
            } else {
                query = query.in('admin_assigned_to', filters.adminAssignedToIds);
            }
        } else if (filters.adminAssignedTo) {
            if (filters.adminAssignedTo === 'unassigned') {
                query = query.is('admin_assigned_to', null);
            } else {
                query = query.eq('admin_assigned_to', filters.adminAssignedTo);
            }
        }

        if (filters.nightsValue !== undefined) {
            if (filters.nightsOperator === 'Higher than') {
                query = query.gte('duration_nights', filters.nightsValue);
            } else if (filters.nightsOperator === 'Lower than') {
                query = query.lte('duration_nights', filters.nightsValue);
            }
        }

        query = query.range(from, to);

        const { data, count, error } = await query;
        if (error) throw error;

        // Attach existing tour_id in a single batched lookup so /admin/requests can link directly to /admin-new?tourId=...
        const rows = (data || []) as any[];
        if (rows.length > 0) {
            const reqIds = rows.map((r) => r.id).filter(Boolean);
            const { data: linkedTours } = await client
                .from('tours')
                .select('id, request_id')
                .in('request_id', reqIds);
            const tourByReqId = new Map<string, string>();
            (linkedTours || []).forEach((t: any) => {
                if (t.request_id && t.id && !tourByReqId.has(t.request_id)) {
                    tourByReqId.set(t.request_id, t.id);
                }
            });
            rows.forEach((r) => {
                r.tour_id = tourByReqId.get(r.id) || null;
            });
        }

        return { data: rows, count };
    }
}
