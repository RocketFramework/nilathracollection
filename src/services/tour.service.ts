
import { CreateTourDTO, AddActivityDTO } from '../dtos/tour.dto';
import { Settings } from '@/types/types';
import { TripData, Traveler, TravelStyle } from '@/app/admin/(authenticated)/planner/types';
import { createClient as createSupabaseClient } from '@/utils/supabase/client';
import { createAdminClient } from '@/utils/supabase/admin';
import { RequestService } from './request.service';
import { CurrencyService } from './currency.service';

const supabase = createSupabaseClient();

const isUuid = (val: any) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

export class TourService {
    /**
     * Checks if a tour already has a locked USD/LKR Bank Buying Rate.
     * If not locked, fetches the current Sri Lanka Bank USD TT Buying Rate and saves it permanently to tours.usd_lkr_buying_rate.
     */
    static async lockTourUsdBuyingRate(tourId: string, rate?: number): Promise<number> {
        const supabaseAdmin = createAdminClient();
        const { data: tour } = await supabaseAdmin
            .from('tours')
            .select('usd_lkr_buying_rate')
            .eq('id', tourId)
            .maybeSingle();

        if (tour && tour.usd_lkr_buying_rate !== null && tour.usd_lkr_buying_rate !== undefined && Number(tour.usd_lkr_buying_rate) > 0) {
            return Number(tour.usd_lkr_buying_rate);
        }

        const finalRate = (typeof rate === 'number' && rate > 0)
            ? rate
            : await CurrencyService.getSriLankaBankBuyingRate();

        await supabaseAdmin
            .from('tours')
            .update({ usd_lkr_buying_rate: finalRate })
            .eq('id', tourId);

        return finalRate;
    }
    static async createTour(dto: CreateTourDTO) {
        const { data, error } = await supabase
            .from('tours')
            .insert({
                request_id: dto.request_id,
                tourist_id: dto.tourist_id,
                agent_id: dto.agent_id,
                title: dto.title,
                start_date: dto.start_date,
                end_date: dto.end_date,
            })
            .select()
            .single();

        if (error) throw error;
        return data;
    }

    static async getToursByStatuses(statuses: string[]) {
        const supabaseAdmin = createAdminClient();
        const { data, error } = await supabaseAdmin
            .from('tours')
            .select(`
                *,
                tourist:users!tours_tourist_id_fkey(
                    email,
                    tourist_profile:tourist_profiles(first_name, last_name, phone)
                ),
                agent:users!tours_agent_id_fkey(
                    email,
                    admin_profile:admin_profiles(first_name, last_name),
                    agent_profile:agent_profiles!agent_profiles_id_fkey(first_name, last_name)
                ),
                request:requests(name, email, budget, duration_nights)
            `)
            .in('status', statuses)
            .order('created_at', { ascending: false });

        if (error) throw error;
        return data;
    }

    static async updateTourStatus(tourId: string, status: string, userId: string) {
        // Logic to update tour and record history
        const { data: tour, error: tourErr } = await supabase
            .from('tours')
            .update({ status })
            .eq('id', tourId)
            .select()
            .single();
        if (tourErr) throw tourErr;

        await supabase.from('tour_status_history').insert({
            tour_id: tourId,
            status,
            changed_by: userId
        });

        return tour;
    }

    static async addActivity(dto: AddActivityDTO) {
        const { data, error } = await supabase
            .from('daily_activities')
            .insert(dto)
            .select()
            .single();

        if (error) throw error;
        return data;
    }

    /**
     * Finds a request and generates a Tour from it if it doesn't already exist.
     * Returns the Tour ID to be used by the Planner.
     */
    static async createTourFromRequest(requestId: string): Promise<string> {
        const supabaseAdmin = createAdminClient();

        // 1. Check if a tour already exists for this request
        const { data: existingTour, error: checkError } = await supabaseAdmin
            .from('tours')
            .select('id')
            .eq('request_id', requestId)
            .maybeSingle();

        if (checkError) throw checkError;
        if (existingTour) return existingTour.id;

        // 2. Fetch the request details
        const { data: requestMsg, error: reqError } = await supabaseAdmin
            .from('requests')
            .select('*')
            .eq('id', requestId)
            .single();

        if (reqError) throw reqError;
        if (!requestMsg) throw new Error("Request not found");

        const details = {
            package_name: requestMsg.name || `Custom Tour - ${requestMsg.email || 'Client'}`,
            start_date: requestMsg.start_date || null,
            end_date: requestMsg.start_date ? new Date(new Date(requestMsg.start_date).setDate(new Date(requestMsg.start_date).getDate() + (requestMsg.duration_nights || 1))).toISOString().split('T')[0] : null,
            nights: requestMsg.duration_nights || 1
        };

        // 3. Create the Tour
        const { data: newTour, error: insertError } = await supabaseAdmin
            .from('tours')
            .insert([{
                request_id: requestId,
                tourist_id: requestMsg.tourist_id || null, // Will need non-null tourist_id in future based on schema, if anonymous request this might fail unless triggered
                agent_id: requestMsg.admin_assigned_to || null,
                title: details.package_name,
                status: 'Draft',
                start_date: details.start_date,
                end_date: details.end_date,
                travel_style: requestMsg.travel_style || 'Luxury',
            }])
            .select('id')
            .single();

        if (insertError) throw insertError;

        // 3.5 Scaffold Tour Itineraries based on requested duration
        const duration = details.nights || 1;
        const currentDate = details.start_date ? new Date(details.start_date) : null;

        for (let i = 1; i <= duration; i++) {
            let dayDate = null;
            if (currentDate) {
                const d = new Date(currentDate);
                d.setDate(d.getDate() + (i - 1));
                dayDate = d.toISOString().split('T')[0];
            }

            const { data: itin, error: itinErr } = await supabaseAdmin
                .from('tour_itineraries')
                .insert([{
                    tour_id: newTour.id,
                    day_number: i,
                    date: dayDate,
                    title: `Day ${i}`
                }])
                .select('id')
                .single();

            if (!itinErr && itin) {
                // Insert an empty daily_activities record to scaffold the planner experience
                await supabaseAdmin.from('daily_activities').insert([{
                    tour_id: newTour.id,
                    itinerary_id: itin.id,
                    service_date: dayDate || null,
                    title: 'New Activity',
                    activity_type: 'activity',
                    time_start: '09:00:00',
                    time_end: '10:00:00',
                    adults: requestMsg.adults || 0,
                    children: requestMsg.children || 0,
                    infants: requestMsg.infants || 0,
                }]);

            } else if (itinErr) {
                console.error(`Failed to scaffold itinerary day ${i}:`, itinErr);
            }
        }

        // 4. Update request status to reflect it's now being planned
        // This will trigger a status update email if the status actually changes
        await RequestService.updateRequestStatus(requestId, { status: 'Assigned' });

        return newTour.id;
    }

    /**
     * Fetches a Tour and reinstates the TripData JSON blob if it exists.
     * If navigating to a fresh tour, it seeds initial data from the request.
     */
    static async getTourData(tourId: string): Promise<{ tripData: Partial<TripData>, tourMsg: Record<string, any> }> {
        const supabaseAdmin = createAdminClient();
        const { data: tourMsg, error } = await supabaseAdmin
            .from('tours')
            .select(`
                *,
                request:requests(
                    email, 
                    name,
                    phone_number,
                    note,
                    budget,
                    start_date,
                    duration_nights,
                    adults,
                    children,
                    infants
                ),
                tourist:users!tours_tourist_id_fkey(
                    email,
                    tourist_profile:tourist_profiles(
                        first_name, last_name, phone, country, passport_number, address,
                        adults, children, infants, arrival_date, departure_date, duration_days,
                        budget_total, budget_per_person, travel_style, departure_country,
                        dietary_requirements, medical_conditions, accessibility_requirements,
                        language_preference, special_notes
                    )
                )
            `)
            .eq('id', tourId)
            .single();

        if (error) throw error;

        // Query the travelers from tourist_team table
        const { data: teamRows } = await supabaseAdmin
            .from('tourist_team')
            .select('*')
            .eq('tour_id', tourId);

        const travelers: Traveler[] = (teamRows || []).map(row => ({
            id: row.id,
            fullName: row.full_name,
            passportNumber: row.passport_number || '',
            nationality: row.nationality || '',
            dateOfBirth: row.date_of_birth || '',
            gender: row.gender || undefined,
            dietaryPreferences: row.dietary_preferences || '',
            mealPreference: row.meal_preference || 'Standard',
            roomPreference: row.room_preference || 'Double',
            sharedWithIds: row.shared_with_ids || [],
            medicalNotes: row.medical_notes || ''
        }));

        const plannerData = tourMsg.planner_data;
        const tourist = tourMsg.tourist;
        const touristProfileRaw = tourist?.tourist_profile;
        const touristProfile = (Array.isArray(touristProfileRaw) ? touristProfileRaw[0] : touristProfileRaw) || {};

        const clientName = touristProfile.first_name 
            ? `${touristProfile.first_name}${touristProfile.last_name ? ' ' + touristProfile.last_name : ''}`
            : (tourMsg.request?.name || tourist?.email || 'New Client Inquiry');

        const mergedProfile = {
            adults: tourMsg.request?.adults ?? (touristProfile.adults !== null && touristProfile.adults !== undefined ? touristProfile.adults : 2),
            children: tourMsg.request?.children ?? (touristProfile.children !== null && touristProfile.children !== undefined ? touristProfile.children : 0),
            infants: tourMsg.request?.infants ?? (touristProfile.infants !== null && touristProfile.infants !== undefined ? touristProfile.infants : 0),
            arrivalDate: touristProfile.arrival_date || tourMsg.start_date || tourMsg.request?.start_date || '',
            departureDate: touristProfile.departure_date || tourMsg.end_date || '',
            durationDays: touristProfile.duration_days || 0,
            budgetTotal: touristProfile.budget_total || 0,
            budgetPerPerson: touristProfile.budget_per_person || 0,
            travelStyle: (tourMsg.travel_style || touristProfile.travel_style || 'Luxury') as TravelStyle,
            departureCountry: touristProfile.departure_country || '',
            specialConditions: {
                dietary: touristProfile.dietary_requirements || '',
                medical: touristProfile.medical_conditions || '',
                accessibility: touristProfile.accessibility_requirements || '',
                language: touristProfile.language_preference || 'English',
                occasion: touristProfile.special_notes || ''
            }
        };

        let tripData: TripData;

        // If the planner data has already been saved before, return it perfectly mapped
        if (plannerData && Object.keys(plannerData).length > 0) {
            tripData = { ...plannerData, id: tourId } as TripData;
            // Overwrite Step 2 and Step 3 details with relational table data
            tripData.clientName = clientName;
            tripData.clientPassport = touristProfile.passport_number || '';
            tripData.clientPhone = touristProfile.phone || '';
            tripData.clientAddress = touristProfile.address || '';
            tripData.profile = { ...tripData.profile, ...mergedProfile };
            tripData.travelers = travelers;
        } else {
            // Otherwise seed it from the requests table
            const reqInfo = tourMsg.request;

            tripData = {
                id: tourId,
                clientName: clientName,
                clientEmail: reqInfo?.email || tourist?.email || '',
                clientPhone: touristProfile.phone || reqInfo?.phone_number?.toString() || '',
                clientPassport: touristProfile.passport_number || '',
                clientAddress: touristProfile.address || '',
                status: tourMsg.status as TripData['status'],
                profile: {
                    adults: reqInfo?.adults ?? (touristProfile.adults !== null && touristProfile.adults !== undefined ? touristProfile.adults : 2),
                    children: reqInfo?.children ?? (touristProfile.children !== null && touristProfile.children !== undefined ? touristProfile.children : 0),
                    infants: reqInfo?.infants ?? (touristProfile.infants !== null && touristProfile.infants !== undefined ? touristProfile.infants : 0),
                    arrivalDate: touristProfile.arrival_date || reqInfo?.start_date || '',
                    departureDate: touristProfile.departure_date || (() => {
                        const start = reqInfo?.start_date;
                        const nights = reqInfo?.duration_nights;
                        if (start && nights) {
                            const d = new Date(start);
                            d.setDate(d.getDate() + nights);
                            return d.toISOString().split('T')[0];
                        }
                        return '';
                    })(),
                    durationDays: touristProfile.duration_days || (reqInfo?.duration_nights || 0) + (reqInfo?.start_date ? 1 : 0),
                    budgetTotal: touristProfile.budget_total || reqInfo?.budget || 0,
                    budgetPerPerson: touristProfile.budget_per_person || (
                        reqInfo?.budget && reqInfo?.adults
                            ? reqInfo.budget / reqInfo.adults
                            : 0
                    ),
                    travelStyle: (tourMsg.travel_style || touristProfile.travel_style || 'Luxury') as TravelStyle,
                    departureCountry: touristProfile.departure_country || '',
                    specialConditions: {
                        dietary: touristProfile.dietary_requirements || '',
                        medical: touristProfile.medical_conditions || '',
                        accessibility: touristProfile.accessibility_requirements || '',
                        language: touristProfile.language_preference || 'English',
                        occasion: touristProfile.special_notes || reqInfo?.note || ''
                    }
                },
                serviceScopes: [],
                flights: [], accommodations: [], transports: [], activities: [], itinerary: [],
                travelers: travelers,
                financials: {
                    costs: { flights: 0, hotels: 0, transport: 0, activities: 0, guide: 0, misc: 0, commission: 0, tax: 0 },
                    purchaseOrders: [],
                    supplierInvoices: [],
                    sellingPrice: reqInfo?.budget || 0
                }
            };
        }

        // Check if there is any draft version in draft_itinerary_versions to pull from
        const { data: latestDraft } = await supabaseAdmin
            .from('draft_itinerary_versions')
            .select('*')
            .eq('tour_id', tourId)
            .order('version_number', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (latestDraft && latestDraft.itinerary_data) {
            const draftTime = latestDraft.created_at ? new Date(latestDraft.created_at).getTime() : 0;
            const tourTime = tourMsg.updated_at ? new Date(tourMsg.updated_at).getTime() : 0;

            if (draftTime >= tourTime) {
                tripData.itinerary = latestDraft.itinerary_data;
                if (latestDraft.adults !== null && latestDraft.adults !== undefined) {
                    if (!tripData.profile) tripData.profile = {} as any;
                    tripData.profile.adults = latestDraft.adults;
                }
                if (latestDraft.children !== null && latestDraft.children !== undefined) {
                    if (!tripData.profile) tripData.profile = {} as any;
                    tripData.profile.children = latestDraft.children;
                }
                if (latestDraft.infants !== null && latestDraft.infants !== undefined) {
                    if (!tripData.profile) tripData.profile = {} as any;
                    tripData.profile.infants = latestDraft.infants;
                }
                tripData.manualSingle = latestDraft.single_rooms ?? 0;
                tripData.manualDouble = latestDraft.double_rooms ?? 1;
                tripData.manualTriple = latestDraft.triple_rooms ?? 0;
                tripData.manualFamily = latestDraft.family_rooms ?? 0;
            } else if (plannerData) {
                // Restore manual rooms if they were saved in tours.planner_data
                tripData.manualSingle = plannerData.manualSingle ?? 0;
                tripData.manualDouble = plannerData.manualDouble ?? 1;
                tripData.manualTriple = plannerData.manualTriple ?? 0;
                tripData.manualFamily = plannerData.manualFamily ?? 0;
            }
        } else if (plannerData) {
            // Restore manual rooms if they were saved in tours.planner_data
            tripData.manualSingle = plannerData.manualSingle ?? 0;
            tripData.manualDouble = plannerData.manualDouble ?? 1;
            tripData.manualTriple = plannerData.manualTriple ?? 0;
            tripData.manualFamily = plannerData.manualFamily ?? 0;
        }

        // Reconcile tripData.itinerary with relational daily_activities & tour_itineraries so daily_activities is the single source of truth
        try {
            const { data: dbActivities } = await supabaseAdmin
                .from('daily_activities')
                .select('id, itinerary_id, service_date, title, activity_type, location_name, distance, description, time_start, time_end, meal_plan, contracted_price, charged_unit_price, charged_total_price, quantity, tour_itineraries(day_number, service_date)')
                .eq('tour_id', tourId);

            if (dbActivities && dbActivities.length > 0) {
                const daMap = new Map<string, any>();
                dbActivities.forEach((da: any) => {
                    daMap.set(da.id, da);
                });

                if (!tripData.itinerary) tripData.itinerary = [];

                // 1. Update dayNumber and properties of existing blocks in tripData.itinerary using daily_activities
                const existingBlockIds = new Set<string>();
                tripData.itinerary.forEach((b: any) => {
                    existingBlockIds.add(b.id);
                    const da = daMap.get(b.id);
                    if (da) {
                        const dayNum = (da.tour_itineraries as any)?.day_number;
                        if (dayNum !== undefined && dayNum !== null) {
                            b.dayNumber = dayNum;
                        }
                        if (da.title) b.name = da.title;
                        if (da.activity_type) b.type = da.activity_type;
                        if (da.location_name) b.locationName = da.location_name;
                        if (da.time_start) b.startTime = da.time_start;
                        if (da.time_end) b.endTime = da.time_end;
                        if (da.meal_plan) b.mealPlan = TourService.normalizeMealPlan(da.meal_plan) || b.mealPlan;
                        if (da.contracted_price !== null && da.contracted_price !== undefined) b.contractedPrice = da.contracted_price;
                        if (da.charged_total_price !== null && da.charged_total_price !== undefined) b.agreedPrice = da.charged_total_price;
                        if (da.quantity !== null && da.quantity !== undefined) b.quantity = da.quantity;
                    }
                });

                // 2. Append any relational daily_activities rows that are missing from tripData.itinerary
                dbActivities.forEach((da: any) => {
                    if (!existingBlockIds.has(da.id)) {
                        const dayNum = (da.tour_itineraries as any)?.day_number || 1;
                        const newBlock: any = {
                            id: da.id,
                            dayNumber: dayNum,
                            type: da.activity_type || 'activity',
                            name: da.title || 'Itinerary Activity',
                            startTime: da.time_start || '09:00',
                            endTime: da.time_end || '11:00',
                            bufferMins: 0,
                            durationHours: 2,
                            hotelName: '',
                            roomName: '',
                            mealPlan: TourService.normalizeMealPlan(da.meal_plan) || 'BB',
                            imageUrl: '',
                            confirmationStatus: 'Pending',
                            paymentStatus: 'Pending',
                            internalNotes: da.description || '',
                            locationName: da.location_name || '',
                            distance: da.distance || '',
                            quantity: da.quantity || 1,
                            contractedPrice: da.contracted_price || 0,
                            agreedPrice: (da.activity_type === 'meal' || da.activity_type === 'activity' || da.activity_type === 'train')
                                 ? (da.charged_unit_price ?? (da.quantity > 0 ? (da.charged_total_price || 0) / da.quantity : (da.charged_total_price || 0)))
                                 : (da.charged_total_price || 0),
                            comments: []
                        };
                        tripData.itinerary.push(newBlock);
                    }
                });
            }
        } catch (syncErr) {
            console.error("Error reconciling daily_activities in getTourData:", syncErr);
        }

        return { tripData, tourMsg };
    }

    private static normalizeMealPlan(mp: string | null | undefined): string | null {
        if (!mp) return null;
        if (mp.trim().toLowerCase() === 'none') return 'RO';
        return mp;
    }

    /**
     * Saves the robust TripData UI state perfectly into a JSONB column to prevent data loss.
     * Also systematically maps `tripData.itinerary` to `tour_itineraries` and `daily_activities` 
     * table rows for reporting / operations!
     */
    static async saveTour(tourId: string, tripData: TripData) {

        // Normalize any legacy 'None' mealPlan entries in itinerary and accommodations to 'RO'
        if (tripData?.itinerary) {
            tripData.itinerary.forEach((b: any) => {
                if (b.mealPlan) b.mealPlan = TourService.normalizeMealPlan(b.mealPlan) || 'BB';
            });
        }
        if (tripData?.accommodations) {
            tripData.accommodations.forEach((acc: any) => {
                if (acc.mealPlan) acc.mealPlan = TourService.normalizeMealPlan(acc.mealPlan) || 'BB';
                if (acc.selectedRooms) {
                    acc.selectedRooms.forEach((r: any) => {
                        if (r.mealPlan) r.mealPlan = TourService.normalizeMealPlan(r.mealPlan) || 'BB';
                    });
                }
            });
        }

        const supabaseAdmin = createAdminClient();

        // Fetch existing quotation mappings before any deletions
        // Fetch existing itineraries for this tour to cover any mapping rows with null tour_id
        const { data: existingItins } = await supabaseAdmin
            .from('tour_itineraries')
            .select('id, day_number')
            .eq('tour_id', tourId);
        
        const itinIds = existingItins?.map(i => i.id) || [];
        
        const existingMappings: any[] = [];

        // Fetch existing PO block mappings before any deletions
        const { data: tourBlocks } = await supabaseAdmin
            .from('po_blocks')
            .select('id')
            .eq('tour_id', tourId);
        
        const tourBlockIds = tourBlocks?.map(b => b.id) || [];
        let existingPOBlockMappings: any[] = [];
        if (tourBlockIds.length > 0) {
            const { data: mappingsData } = await supabaseAdmin
                .from('po_block_daily_activities')
                .select('po_block_id, daily_activity_id')
                .in('po_block_id', tourBlockIds);
            existingPOBlockMappings = mappingsData || [];
        }

        const allInsertedActivities: any[] = [];
        const { data: dbActivities } = await supabaseAdmin.from('activities').select('id, activity_name');

        const { data: rawSettings } = await supabaseAdmin.from('app_settings').select('setting_key, setting_value');
        const settingsMap: Record<string, number> = {};
        if (rawSettings) {
            rawSettings.forEach(s => settingsMap[s.setting_key] = Number(s.setting_value) || 0);
        }
        const roomMarkup = settingsMap[Settings.Room_Markup] || 10;
        const transportMarkup = settingsMap[Settings.Transport_Markup] || 10;
        const restaurantMarkup = settingsMap[Settings.Restaurant_Markup] || 10;
        const activityMarkup = settingsMap[Settings.Vendor_Activity_Markup] || 10;
        
        const travelStyle = tripData.profile?.travelStyle || 'Standard';
        let vehicleKmRate = settingsMap[Settings.Regular_Vehicle_Km_Rate] || 0;
        if (travelStyle === 'Premium') vehicleKmRate = settingsMap[Settings.Premium_Vehicle_Km_Rate] || 0;
        else if (travelStyle === 'Luxury') vehicleKmRate = settingsMap[Settings.Luxury_Vehicle_Km_Rate] || 0;
        else if (travelStyle === 'Ultra VIP') vehicleKmRate = settingsMap[Settings.Ultra_Vip_Vehicle_Km_Rate] || 0;

        // Dynamically recalculate itinerary summary to prevent React state staleness
        const blocks = tripData.itinerary || [];
        const processedDistances = new Set<string>();

        let totalKm = 0;
        let totalCities = new Set<string>();
        let totalActivities = 0;
        const activityMix: Record<string, number> = {};

        // Fetch activity categories for mix computation
        const { data: actData } = await supabaseAdmin.from('activities').select('id, category');
        const catMap = new Map(actData?.map(a => [a.id, a.category]) || []);

        blocks.forEach(b => {
            if (b.distance) {
                const num = parseFloat(b.distance.toString().replace(/[^\d.]/g, ''));
                if (!isNaN(num) && num > 0) {
                    const dedupeKey = `${b.dayNumber}-${b.locationName}-${num}`;
                    if (!processedDistances.has(dedupeKey)) {
                        processedDistances.add(dedupeKey);
                        totalKm += Math.round(num);
                    }
                }
            }
            if (b.locationName) totalCities.add(b.locationName.split(',')[0].trim());
            if (b.type === 'activity') {
                totalActivities++;
                const cat = (b.activityId ? catMap.get(b.activityId) : null) || 'General';
                activityMix[cat] = (activityMix[cat] || 0) + 1;
            }
        });

        // 1. SAVE BASIC RELATIONAL TOUR INFO
        await this.lockTourUsdBuyingRate(tourId);

        const { data: tourData, error: tourErr } = await supabaseAdmin
            .from('tours')
            .update({
                title: tripData.clientName,
                status: tripData.status,
                start_date: tripData.profile?.arrivalDate || null,
                end_date: tripData.profile?.departureDate || null,
                travel_style: tripData.profile?.travelStyle || 'Luxury',
                total_km: totalKm,
                total_cities: totalCities.size,
                total_activities: totalActivities,
                activity_mix: activityMix
            })
            .eq('id', tourId)
            .select('request_id, status, tourist_id')
            .single();

        if (tourErr) throw tourErr;

        const touristId = tourData.tourist_id;
        if (touristId) {
            // Split name into first and last name
            const nameParts = (tripData.clientName || '').trim().split(/\s+/);
            const firstName = nameParts[0] || '';
            const lastName = nameParts.slice(1).join(' ') || '';

            // Upsert tourist_profile to ensure it exists and is updated
            const { error: profileErr } = await supabaseAdmin
                .from('tourist_profiles')
                .upsert({
                    id: touristId,
                    first_name: firstName,
                    last_name: lastName,
                    phone: tripData.clientPhone || null,
                    passport_number: tripData.clientPassport || null,
                    address: tripData.clientAddress || null,
                    adults: tripData.profile?.adults ?? 2,
                    children: tripData.profile?.children ?? 0,
                    infants: tripData.profile?.infants ?? 0,
                    arrival_date: tripData.profile?.arrivalDate || null,
                    departure_date: tripData.profile?.departureDate || null,
                    duration_days: tripData.profile?.durationDays ?? 0,
                    budget_total: tripData.profile?.budgetTotal ?? 0,
                    budget_per_person: tripData.profile?.budgetPerPerson ?? 0,
                    travel_style: tripData.profile?.travelStyle || 'Luxury',
                    departure_country: tripData.profile?.departureCountry || null,
                    dietary_requirements: tripData.profile?.specialConditions?.dietary || null,
                    medical_conditions: tripData.profile?.specialConditions?.medical || null,
                    accessibility_requirements: tripData.profile?.specialConditions?.accessibility || null,
                    language_preference: tripData.profile?.specialConditions?.language || 'English',
                    special_notes: tripData.profile?.specialConditions?.occasion || null,
                    updated_at: new Date().toISOString()
                })
                .eq('id', touristId);

            if (profileErr) {
                console.error("Failed to save tourist profile relational data:", profileErr);
            }

            // Sync tourist_team
            // 1. Delete old team members for this tour
            const { error: deleteTeamErr } = await supabaseAdmin
                .from('tourist_team')
                .delete()
                .eq('tour_id', tourId);

            if (deleteTeamErr) {
                console.error("Failed to clear tourist team rows:", deleteTeamErr);
            }

            // 2. Insert new team members
            if (tripData.travelers && tripData.travelers.length > 0) {
                const teamRows = tripData.travelers.map(t => ({
                    id: isUuid(t.id) ? t.id : crypto.randomUUID(), // Keep existing UUID if valid or assign a new UUID
                    tour_id: tourId,
                    tourist_id: touristId,
                    full_name: t.fullName,
                    passport_number: t.passportNumber || null,
                    nationality: t.nationality || null,
                    date_of_birth: t.dateOfBirth || null,
                    gender: t.gender || null,
                    dietary_preferences: t.dietaryPreferences || null,
                    meal_preference: t.mealPreference || 'Standard',
                    room_preference: t.roomPreference || 'Double',
                    shared_with_ids: t.sharedWithIds || [],
                    medical_notes: t.medicalNotes || null
                }));

                const { error: insertTeamErr } = await supabaseAdmin
                    .from('tourist_team')
                    .insert(teamRows);

                if (insertTeamErr) {
                    console.error("Failed to insert tourist team rows:", insertTeamErr);
                }
            }
        }

        // Sync request status with tour progress
        if (tourData.request_id && tourData.status) {
            let requestStatus: "Active" | "Completed" | "Cancelled" | null = null;
            if (tourData.status === 'Confirmed' || tourData.status === 'Active') requestStatus = 'Active';
            else if (tourData.status === 'Completed') requestStatus = 'Completed';
            else if (tourData.status === 'Cancelled') requestStatus = 'Cancelled';
            
            if (requestStatus) {
                // This triggers the status update email automatically
                await RequestService.updateRequestStatus(tourData.request_id, { status: requestStatus });
            }
        }

        // 2. SYNC ITINERARY TO RELATIONAL TABLES
        // Map TripData.itinerary into days
        if (!tripData.itinerary || tripData.itinerary.length === 0) return;

        // Fetch existing daily_activities from SQL to enforce daily_activities as the SINGLE SOURCE OF TRUTH
        const { data: existingDaRows } = await supabaseAdmin
            .from('daily_activities')
            .select('id, itinerary_id, service_date, title, activity_type, location_name, distance, description, time_start, time_end, meal_plan, contracted_price, charged_unit_price, charged_total_price, quantity, hotel_id, restaurant_id, vendor_id, guide_id, tour_itineraries(id, day_number, service_date)')
            .eq('tour_id', tourId);

        const daMap = new Map<string, any>();
        (existingDaRows || []).forEach((da: any) => {
            if (da.id) daMap.set(da.id, da);
        });

        // Reconcile JSON blocks against SQL daily_activities FIRST
        const existingBlockIds = new Set<string>();
        tripData.itinerary.forEach((b: any) => {
            if (b.id) existingBlockIds.add(b.id);
            const da = daMap.get(b.id);
            if (da) {
                // NOTE: dayNumber intentionally NOT overridden from SQL here; the UI's day
                // numbering is authoritative on save (e.g. after "Delete Day" shifts later days).
                if (da.title) b.name = da.title;
            }
        });

        // Append any SQL daily_activities rows missing from JSON itinerary.
        // Rows belonging to days beyond the tour's current duration were intentionally removed
        // (e.g. via "Delete Day"), so they must not be resurrected here.
        const savedDurationDays = Number(tripData.profile?.durationDays) || 0;
        (existingDaRows || []).forEach((da: any) => {
            if (da.id && !existingBlockIds.has(da.id)) {
                const dayNumFromSql = (da.tour_itineraries as any)?.day_number || 1;
                if (savedDurationDays > 0 && dayNumFromSql > savedDurationDays) return;
                tripData.itinerary.push({
                    id: da.id,
                    dayNumber: dayNumFromSql,
                    type: da.activity_type || 'activity',
                    name: da.title || 'Itinerary Activity',
                    startTime: da.time_start || '09:00',
                    endTime: da.time_end || '11:00',
                    bufferMins: 0,
                    durationHours: 2,
                    hotelName: '',
                    roomName: '',
                    mealPlan: TourService.normalizeMealPlan(da.meal_plan) || 'BB',
                    imageUrl: '',
                    confirmationStatus: 'Pending',
                    paymentStatus: 'Pending',
                    internalNotes: da.description || '',
                    locationName: da.location_name || '',
                    distance: da.distance || '',
                    quantity: da.quantity || 1,
                    contractedPrice: da.contracted_price || 0,
                    agreedPrice: (da.activity_type === 'meal' || da.activity_type === 'activity' || da.activity_type === 'train')
                        ? (da.charged_unit_price ?? (da.quantity > 0 ? (da.charged_total_price || 0) / da.quantity : (da.charged_total_price || 0)))
                        : (da.charged_total_price || 0),
                    comments: []
                });
            }
        });

        // Group the flat itinerary list by valid positive dayNumber (skip meta blocks like AI_RULES_META)
        const blocksByDay: Record<number, typeof tripData.itinerary> = {};
        for (const block of tripData.itinerary) {
            if (!block || block.id === '__ai_rules_snapshot__' || (block.type as string) === 'AI_RULES_META') {
                continue;
            }
            const dayNum = Math.round(Number(block.dayNumber));
            if (!Number.isFinite(dayNum) || dayNum < 1) {
                continue;
            }
            if (!blocksByDay[dayNum]) blocksByDay[dayNum] = [];
            blocksByDay[dayNum].push(block);
        }

        const days = Object.keys(blocksByDay).map(Number).filter(n => Number.isFinite(n) && n >= 1).sort((a, b) => a - b);

        let grandTotalCost = 0;
        const allActivitiesToUpsert: any[] = [];

        for (const day of days) {

            // Generate an approximate date for this itinerary day based on profile arrival
            let dayDate = null;
            if (tripData.profile?.arrivalDate) {
                const dateObj = new Date(tripData.profile.arrivalDate);
                if (!isNaN(dateObj.getTime())) {
                    dateObj.setDate(dateObj.getDate() + (day - 1));
                    dayDate = dateObj.toISOString().split('T')[0];
                }
            }

            // Look up the matching hotel for this day (nightIndex === day)
            const matchingHotel = tripData.accommodations?.find(h => h.nightIndex === day);
            let dbHotelId = (matchingHotel?.hotelId && isUuid(matchingHotel.hotelId)) ? matchingHotel.hotelId : null;

            // If a UUID was provided, double check it actually exists in the 'hotels' table to prevent ghost ID key errors
            if (dbHotelId) {
                const { data: exists } = await supabaseAdmin
                    .from('hotels')
                    .select('id')
                    .eq('id', dbHotelId)
                    .single();

                if (!exists) {
                    console.warn(`Hotel ID ${dbHotelId} not found in 'hotels' table. Falling back to name resolution for ${matchingHotel?.hotelName}`);
                    dbHotelId = null;
                }
            }

            if (!dbHotelId && matchingHotel && matchingHotel.hotelName) {
                // Try to resolve the text-based hotelName to a real UUID in the 'hotels' table as fallback
                const { data: hotelMatches } = await supabaseAdmin
                    .from('hotels')
                    .select('id')
                    .ilike('name', matchingHotel.hotelName)
                    .limit(1);

                if (hotelMatches && hotelMatches.length > 0) {
                    dbHotelId = hotelMatches[0].id;
                }
            }

            // A) Create/Update 'tour_itineraries' header for the day
            const existingItin = existingItins?.find(i => i.day_number === day);
            let dbItin: any = null;
            let itinErr: any = null;

            if (existingItin) {
                const { data, error } = await supabaseAdmin
                    .from('tour_itineraries')
                    .update({
                        date: dayDate,
                        title: `Day ${day}`,
                        hotel_id: dbHotelId
                    })
                    .eq('id', existingItin.id)
                    .select('id')
                    .single();
                dbItin = data;
                itinErr = error;
            } else {
                const { data, error } = await supabaseAdmin
                    .from('tour_itineraries')
                    .insert([{
                        tour_id: tourId,
                        day_number: day,
                        date: dayDate,
                        title: `Day ${day}`,
                        hotel_id: dbHotelId
                    }])
                    .select('id')
                    .single();

                if (error && (error as any).code === '23505') {
                    // Concurrent save already inserted (tour_id, day_number) — fall back to update
                    const { data: updated, error: updErr } = await supabaseAdmin
                        .from('tour_itineraries')
                        .update({
                            date: dayDate,
                            title: `Day ${day}`,
                            hotel_id: dbHotelId
                        })
                        .eq('tour_id', tourId)
                        .eq('day_number', day)
                        .select('id')
                        .single();
                    dbItin = updated;
                    itinErr = updErr;
                } else {
                    dbItin = data;
                    itinErr = error;
                }
            }

            if (!dbItin) {
                const err = itinErr || new Error("Unknown error creating/updating tour_itineraries");
                console.error("Failed to map day", day, err);
                throw new Error(`Failed to save itinerary day ${day}: ${err.message}`);
            }

            // Room markup is now fetched at the beginning of saveTour

            const blocks = blocksByDay[day];

            // B) Insert all blocks for this day into 'daily_activities'
            // Attempt to resolve supplier names to actual vendor UUIDs
            const activitiesToInsert = [];

            for (const b of blocks) {
                // Safeguard: Ensure block ID is a valid UUID
                if (!b.id || !isUuid(b.id)) {
                    b.id = crypto.randomUUID();
                }

                // Prioritize the new vendorId field, fallback to linkedSupplierId for legacy or name-based resolution
                let vendorId = b.vendorId || null;

                // UUID Validation for vendorId
                if (vendorId && !isUuid(vendorId)) {
                    vendorId = null; // Prevent DB error if it's a legacy name string instead of UUID
                }

                if (!vendorId && b.linkedSupplierId && typeof b.linkedSupplierId === 'string') {
                    if (!isUuid(b.linkedSupplierId)) {
                        // Looks like a name, not a UUID, let's try to grab the real UUID
                        const { data: vendorMatches } = await supabaseAdmin
                            .from('vendors')
                            .select('id')
                            .ilike('name', b.linkedSupplierId)
                            .limit(1);

                        if (vendorMatches && vendorMatches.length > 0) {
                            vendorId = vendorMatches[0].id;
                        }
                    } else {
                        vendorId = b.linkedSupplierId; // Trust it's a UUID
                    }
                }

                // Auto-resolve vendor_activity_id and other critical activity identifiers
                let vendorActivityId = (b.vendorActivityId && isUuid(b.vendorActivityId)) ? b.vendorActivityId : null;
                const parsedActivityId = b.activityId !== undefined && b.activityId !== null && String(b.activityId).trim() !== '' ? Number(b.activityId) : null;
                let activityId = (parsedActivityId !== null && Number.isInteger(parsedActivityId) && parsedActivityId > 0) ? parsedActivityId : null;

                if (!activityId && b.name && dbActivities && dbActivities.length > 0) {
                    const cleanWords = (str: string) => {
                        return str.toLowerCase()
                            .replace(/[^\w\s]/g, '')
                            .split(/\s+/)
                            .filter(w => w.length > 2 && !['visit', 'explore', 'climb', 'tour', 'the', 'and', 'for', 'with', 'to', 'in', 'at'].includes(w));
                    };
                    const blockWords = cleanWords(b.name);
                    if (blockWords.length > 0) {
                        let bestMatch: any = null;
                        let maxOverlap = 0;
                        for (const a of dbActivities) {
                            const actWords = cleanWords(a.activity_name);
                            const overlap = blockWords.filter(w => actWords.includes(w)).length;
                            if (overlap > maxOverlap) {
                                maxOverlap = overlap;
                                bestMatch = a;
                            }
                        }
                        if (maxOverlap > 0 && bestMatch) {
                            activityId = Number(bestMatch.id);
                            b.activityId = activityId;
                        }
                    }
                }

                if (vendorActivityId) {
                    const { data: vaMatches } = await supabaseAdmin
                        .from('vendor_activities')
                        .select('vendor_id, activity_id')
                        .eq('id', vendorActivityId)
                        .limit(1);
                    if (vaMatches && vaMatches.length > 0) {
                        if (!vendorId) {
                            vendorId = vaMatches[0].vendor_id;
                            b.vendorId = vendorId ?? undefined;
                        }
                        if (!activityId) {
                            activityId = Number(vaMatches[0].activity_id);
                            b.activityId = activityId;
                        }
                    }
                } else if (vendorId && activityId) {
                    const { data: vaMatches } = await supabaseAdmin
                        .from('vendor_activities')
                        .select('id')
                        .eq('vendor_id', vendorId)
                        .eq('activity_id', activityId)
                        .limit(1);
                    if (vaMatches && vaMatches.length > 0) {
                        vendorActivityId = vaMatches[0].id;
                        b.vendorActivityId = vendorActivityId ?? undefined;
                    }
                }

                // Sync resolved values back to the block reference so it persists to tours.planner_data
                if (vendorId) b.vendorId = vendorId;
                if (activityId) b.activityId = activityId;

                let basePayload: any = {
                    id: b.id, // Bind directly to the JSON block ID to ensure 1:1 mapping with the UI
                    tour_id: tourId,
                    itinerary_id: dbItin.id,
                    service_date: dayDate || null,
                    title: b.name,
                    activity_type: b.type || null,
                    location_name: b.locationName || null,
                    distance: (b.distance !== undefined && b.distance !== null && b.distance !== '') ? (Math.round(parseFloat(String(b.distance).replace(/[^\d.]/g, ''))) || null) : null,
                    description: b.comments && b.comments.length > 0 ? JSON.stringify(b.comments) : (b.internalNotes || ''),
                    time_start: b.startTime || null,
                    time_end: b.endTime || null,
                    vendor_id: vendorId, // Map to the resolved UUID
                    activity_id: activityId,
                    vendor_activity_id: vendorActivityId,
                    contracted_price: b.contractedPrice,
                    charged_unit_price: b.agreedPrice,
                    charged_total_price: b.agreedPrice,
                    guide_id: (b.guideId && isUuid(b.guideId)) ? b.guideId : ((tripData.defaultGuideId && isUuid(tripData.defaultGuideId)) ? tripData.defaultGuideId : null),
                    restaurant_id: (b.restaurantId && isUuid(b.restaurantId)) ? b.restaurantId : null,
                    hotel_id: (b.hotelId && isUuid(b.hotelId)) ? b.hotelId : null,
                    driver_meal_included: b.driverMealIncluded || false,
                    driver_acc_included: b.driverAccIncluded || false,
                    guide_room_discount: b.guideRoomDiscount || null,
                    parking_included: b.parkingIncluded || false,
                    price_finalized: b.priceFinalized || false,
                    // Pax counts — sourced from tripData.profile which is seeded from requests table
                    adults: tripData.profile?.adults ?? 0,
                    children: tripData.profile?.children ?? 0,
                    infants: tripData.profile?.infants ?? 0,
                };


                if (b.isCustomPO) {
                    basePayload.vendor_id = null;
                    basePayload.guide_id = null;
                    basePayload.activity_id = null;
                    basePayload.restaurant_id = null;
                    basePayload.vendor_activity_id = null;
                    basePayload.hotel_room_id = null;
                    basePayload.meal_plan = null;
                    basePayload.single_room_id = null;
                    basePayload.single_room_count = null;
                    basePayload.double_room_id = null;
                    basePayload.double_room_count = null;
                    basePayload.twin_room_id = null;
                    basePayload.twin_room_count = null;
                    basePayload.triple_room_id = null;
                    basePayload.triple_room_count = null;
                    basePayload.family_room_id = null;
                    basePayload.family_room_count = null;
                    
                    basePayload.hotel_id = (b.hotelId && isUuid(b.hotelId)) ? b.hotelId : null;

                    const quantity = b.quantity || 1;
                    const contractedPrice = b.contractedPrice || 0;
                    const agreedUnitPrice = b.agreedPrice !== undefined && b.agreedPrice !== null ? Number(b.agreedPrice) : 0;
                    const agreedTotalPrice = (b.type === 'sleep') ? agreedUnitPrice : (agreedUnitPrice * quantity);

                    b.contractedPrice = contractedPrice;
                    b.agreedPrice = (b.type === 'sleep') ? agreedTotalPrice : agreedUnitPrice;

                    activitiesToInsert.push({
                        ...basePayload,
                        quantity: quantity,
                        contracted_price: contractedPrice,
                        contracted_total_price: contractedPrice * quantity,
                        charged_unit_price: agreedUnitPrice,
                        charged_total_price: agreedTotalPrice,
                        meal_plan: null
                    });
                    continue;
                }

                if (b.type === 'sleep') {
                    const acc = tripData.accommodations?.find(a => a.nightIndex === day);
                    if (acc && acc.selectedRooms && acc.selectedRooms.length > 0) {
                        const activeSelectedRooms = acc.selectedRooms.filter((r: any) => Number(r.quantity || 0) > 0);
                        const roomsToPersist = activeSelectedRooms.length > 0 ? activeSelectedRooms : acc.selectedRooms;
                        const isMultiRoomDay = roomsToPersist.length > 1;

                        let dayTotalCharged = 0;
                        let dayTotalRooms = 0;
                        let firstMealPlan: string | null = null;

                        if (!basePayload.hotel_id && isUuid(acc.hotelId)) {
                            basePayload.hotel_id = acc.hotelId;
                        }

                        roomsToPersist.forEach((room: any, roomIdx: number) => {
                            const rawTypeStr = `${room.reqId || ''} ${room.roomName || ''}`.toLowerCase();
                            const reqTypePrefix = room.reqId?.split('-')[0];
                            const reqType =
                                reqTypePrefix === 'Single' || /\bsingle\b/.test(rawTypeStr)
                                    ? 'Single'
                                    : reqTypePrefix === 'Double' || /\bdou?ble\b|\bdoouble\b/.test(rawTypeStr)
                                      ? 'Double'
                                      : reqTypePrefix === 'Twin' || /\btwin\b/.test(rawTypeStr)
                                        ? 'Twin'
                                        : reqTypePrefix === 'Triple' || /\btriple\b|\btripple\b/.test(rawTypeStr)
                                          ? 'Triple'
                                          : reqTypePrefix === 'Family' || /\bfamily\b/.test(rawTypeStr)
                                            ? 'Family'
                                            : reqTypePrefix;
                            const validRoomId = isUuid(room.roomId) ? room.roomId : null;
                            const roomQty = Number(room.quantity || 1);
                            dayTotalRooms += roomQty;

                            // Stable daily_activities.id per room type so PO blocks, POs, and negotiated rates persist across saves
                            const existingRoomActId = room.dailyActivityId && isUuid(room.dailyActivityId) ? room.dailyActivityId : null;
                            const rowId = existingRoomActId || (roomIdx === 0 ? b.id : crypto.randomUUID());
                            room.dailyActivityId = rowId;

                            const roomPayload: any = {
                                ...basePayload,
                                id: rowId,
                                hotel_room_id: (basePayload.hotel_id && validRoomId) ? validRoomId : null,
                                single_room_id: null,
                                single_room_count: null,
                                double_room_id: null,
                                double_room_count: null,
                                twin_room_id: null,
                                twin_room_count: null,
                                triple_room_id: null,
                                triple_room_count: null,
                                family_room_id: null,
                                family_room_count: null,
                                quantity: roomQty
                            };

                            if (reqType === 'Single') {
                                roomPayload.single_room_id = validRoomId;
                                roomPayload.single_room_count = roomQty;
                            } else if (reqType === 'Double') {
                                roomPayload.double_room_id = validRoomId;
                                roomPayload.double_room_count = roomQty;
                            } else if (reqType === 'Twin') {
                                roomPayload.twin_room_id = validRoomId;
                                roomPayload.twin_room_count = roomQty;
                            } else if (reqType === 'Triple') {
                                roomPayload.triple_room_id = validRoomId;
                                roomPayload.triple_room_count = roomQty;
                            } else if (reqType === 'Family') {
                                roomPayload.family_room_id = validRoomId;
                                roomPayload.family_room_count = roomQty;
                            }

                            // CHARGED (AI Builder): strictly per-room pricePerNight, never derived from contracted
                            const explicitRoomRate = (room.pricePerNight !== undefined && room.pricePerNight !== null)
                                ? Number(room.pricePerNight)
                                : null;
                            const roomChargedUnit = explicitRoomRate !== null
                                ? explicitRoomRate
                                : (room.agreedTotal !== undefined && roomQty > 0
                                    ? Number(room.agreedTotal) / roomQty
                                    : (!isMultiRoomDay && b.agreedPrice !== undefined && b.agreedPrice !== null && roomQty > 0
                                        ? Number(b.agreedPrice) / roomQty
                                        : null));
                            const roomChargedTotal = roomChargedUnit !== null ? roomChargedUnit * roomQty : null;

                            roomPayload.charged_unit_price = roomChargedUnit;
                            roomPayload.charged_total_price = roomChargedTotal;
                            if (roomChargedTotal !== null) {
                                room.agreedTotal = roomChargedTotal;
                                dayTotalCharged += roomChargedTotal;
                            }

                            // CONTRACTED (Final Track): strictly per-room negotiated rate; never fall back to charged
                            if (room.contractedNegotiated === true && room.contractedPrice !== undefined && room.contractedPrice !== null) {
                                const cUnit = Number(room.contractedPrice);
                                roomPayload.contracted_price = cUnit;
                                roomPayload.contracted_total_price = cUnit * roomQty;
                            } else if (!isMultiRoomDay && (acc.customContractedUnitPrice !== undefined || acc.customContractedTotalPrice !== undefined)) {
                                const overriddenUnit = acc.customContractedUnitPrice ?? (acc.customContractedTotalPrice != null ? acc.customContractedTotalPrice / (roomQty || 1) : null);
                                const overriddenTotal = acc.customContractedTotalPrice ?? (acc.customContractedUnitPrice != null ? acc.customContractedUnitPrice * (roomQty || 1) : null);
                                roomPayload.contracted_price = overriddenUnit;
                                roomPayload.contracted_total_price = overriddenTotal;
                            } else {
                                roomPayload.contracted_price = null;
                                roomPayload.contracted_total_price = null;
                            }

                            const effectiveMealPlan = room.mealPlan || b.mealPlan || acc.mealPlan || null;
                            roomPayload.meal_plan = effectiveMealPlan;
                            if (effectiveMealPlan && !firstMealPlan) firstMealPlan = effectiveMealPlan;

                            if (room.roomName && isMultiRoomDay) {
                                roomPayload.title = `${b.name || 'Overnight Stay'} (${reqType || room.roomName})`;
                            }

                            if (!isMultiRoomDay && acc.customRateNote) {
                                roomPayload.description = acc.customRateNote;
                            }

                            activitiesToInsert.push(roomPayload);
                        });

                        if (firstMealPlan) {
                            acc.mealPlan = firstMealPlan;
                            b.mealPlan = firstMealPlan;
                        }

                        const hasExplicitBuilderRate = roomsToPersist.some((r: any) => r.pricePerNight !== undefined && r.pricePerNight !== null);
                        b.agreedPrice = dayTotalCharged > 0 || hasExplicitBuilderRate ? dayTotalCharged : b.agreedPrice;
                        if (hasExplicitBuilderRate && dayTotalRooms > 0) {
                            const avgUnit = dayTotalCharged / dayTotalRooms;
                            b.baseRoomRate = avgUnit;
                            acc.pricePerNight = avgUnit;
                        }
                    } else if (acc) {
                        // Legacy single-room fallback mapping targeting standard double default
                        const assumedRoomId = acc.roomId && isUuid(acc.roomId) ? acc.roomId : null;
                        const assumedQty = acc.numberOfRooms || 1;
                        if (!basePayload.hotel_id && isUuid(acc.hotelId)) {
                            basePayload.hotel_id = acc.hotelId;
                        }
                        if (basePayload.hotel_id && assumedRoomId) {
                            basePayload.hotel_room_id = assumedRoomId;
                        }
                        basePayload.double_room_id = assumedRoomId;
                        basePayload.double_room_count = assumedQty;
                        basePayload.quantity = assumedQty;
                        
                        if (acc.pricePerNight !== undefined && acc.pricePerNight !== null) {
                            basePayload.charged_unit_price = Number(acc.pricePerNight);
                            basePayload.charged_total_price = Number(acc.pricePerNight) * assumedQty;
                        } else if (b.agreedPrice !== undefined && b.agreedPrice !== null) {
                            basePayload.charged_total_price = Number(b.agreedPrice);
                            basePayload.charged_unit_price = assumedQty > 0 ? Number(b.agreedPrice) / assumedQty : Number(b.agreedPrice);
                        } else {
                            basePayload.charged_unit_price = null;
                            basePayload.charged_total_price = null;
                        }
                        
                        // Apply custom contracted overrides if present (e.g. special buying rates)
                        if (acc.customContractedUnitPrice !== undefined || acc.customContractedTotalPrice !== undefined) {
                            const overriddenUnit = acc.customContractedUnitPrice ?? (acc.customContractedTotalPrice ? acc.customContractedTotalPrice / (assumedQty || 1) : null);
                            const overriddenTotal = acc.customContractedTotalPrice ?? (acc.customContractedUnitPrice ? acc.customContractedUnitPrice * (assumedQty || 1) : null);
                            
                            basePayload.contracted_price = overriddenUnit;
                            basePayload.contracted_total_price = overriddenTotal;
                        } else {
                            basePayload.contracted_price = b.contractedPrice || null;
                            basePayload.contracted_total_price = (b.contractedPrice != null && assumedQty != null) ? b.contractedPrice * assumedQty : null;
                        }

                        const effectiveFallbackMealPlan = b.mealPlan || acc.mealPlan || null;
                        basePayload.meal_plan = effectiveFallbackMealPlan;
                        if (b.mealPlan && acc) {
                            acc.mealPlan = b.mealPlan;
                        }

                        if (acc.customRateNote) {
                            basePayload.description = acc.customRateNote;
                        }
                        
                        b.agreedPrice = basePayload.charged_total_price ?? undefined;
                        activitiesToInsert.push(basePayload);
                    } else {
                        basePayload.quantity = b.quantity || 1;
                        basePayload.contracted_price = b.contractedPrice || 0;
                        basePayload.contracted_total_price = b.contractedTotalPrice || ((b.contractedPrice || 0) * basePayload.quantity);
                        if (b.agreedPrice !== undefined && b.agreedPrice !== null && Number(b.agreedPrice) > 0) {
                            basePayload.charged_total_price = Number(b.agreedPrice);
                            basePayload.charged_unit_price = basePayload.quantity > 0 ? Number(b.agreedPrice) / basePayload.quantity : Number(b.agreedPrice);
                        } else {
                            basePayload.charged_unit_price = b.agreedPrice || 0;
                            basePayload.charged_total_price = (b.agreedPrice || 0) * basePayload.quantity;
                        }
                        activitiesToInsert.push(basePayload);
                    }
                } else {
                    let quantity = b.quantity || b.headCount || b.transportQuantity || ((tripData.profile?.adults || 0) + (tripData.profile?.children || 0)) || 1;
                    if (b.type === 'meal' && b.restaurantQuantity) {
                        quantity = b.restaurantQuantity;
                    }
                    
                    let contractedPrice = b.contractedPrice;
                    let agreedTotalPrice: number | null = null;
                    let agreedUnitPrice: number | null = null;

                    if (b.type === 'meal') {
                        // Only charge a meal when a price has been explicitly given; otherwise it is free/included.
                        if (b.agreedPrice !== undefined && b.agreedPrice !== null && Number(b.agreedPrice) > 0) {
                            agreedUnitPrice = Number(b.agreedPrice);
                            agreedTotalPrice = agreedUnitPrice * quantity;
                        } else {
                            agreedUnitPrice = 0;
                            agreedTotalPrice = 0;
                        }
                    } else if (b.agreedPrice !== undefined && b.agreedPrice !== null) {
                        if (b.type === 'activity' || b.type === 'train' || b.type === 'custom') {
                            agreedUnitPrice = Number(b.agreedPrice);
                            agreedTotalPrice = agreedUnitPrice * quantity;
                        } else {
                            agreedTotalPrice = Number(b.agreedPrice);
                            agreedUnitPrice = quantity > 0 ? agreedTotalPrice / quantity : agreedTotalPrice;
                        }
                    } else {
                        if (b.type === 'travel') {
                            let distanceNum = 0;
                            if (b.distance) {
                                const d = parseFloat(b.distance.toString().replace(/[^\d.]/g, ''));
                                if (!isNaN(d)) distanceNum = d;
                            }
                            
                            if (distanceNum > 0) {
                                // No charged price entered: default CHARGED from app_settings (km rate + transport markup).
                                // contractedPrice is left untouched (set only by the final track).
                                quantity = distanceNum > 0 ? distanceNum : 1;
                                agreedUnitPrice = (vehicleKmRate || 0) * (1 + (transportMarkup / 100));
                                agreedTotalPrice = agreedUnitPrice * quantity;
                            }
                        }
                        // Activities: charged must be entered in the AI builder; never derived from contracted here.
                    }

                    b.contractedPrice = contractedPrice;
                    b.agreedPrice = agreedUnitPrice ?? undefined;
                    if (b.type === 'travel') {
                        b.transportQuantity = quantity;
                    } else if (b.type === 'meal') {
                        b.restaurantQuantity = quantity;
                    } else if (b.type === 'activity') {
                        b.quantity = quantity;
                    }

                    activitiesToInsert.push({
                        ...basePayload,
                        quantity: quantity,
                        contracted_price: contractedPrice,
                        contracted_total_price: (contractedPrice != null && quantity != null) ? contractedPrice * quantity : null,
                        charged_unit_price: agreedUnitPrice,
                        charged_total_price: agreedTotalPrice,
                        meal_plan: b.mealType || null
                    });
                }
            }

            // Accumulate active activities
            for (const act of activitiesToInsert) {
                if (act.charged_total_price) {
                    grandTotalCost += act.charged_total_price;
                }
                allActivitiesToUpsert.push(act);
                allInsertedActivities.push(act);
            }
        }

        // C) Delete removed itineraries
        if (days.length > 0) {
            const { error: itinDelErr } = await supabaseAdmin
                .from('tour_itineraries')
                .delete()
                .eq('tour_id', tourId)
                .not('day_number', 'in', `(${days.join(',')})`);
            if (itinDelErr) {
                console.error("Failed to delete removed itineraries:", itinDelErr);
            }
        } else {
            await supabaseAdmin.from('tour_itineraries').delete().eq('tour_id', tourId);
        }

        // Deduplicate IDs before delete/upsert so Postgres never throws 21000 (ON CONFLICT DO UPDATE twice)
        const seenUpsertIds = new Set<string>();
        for (const act of allActivitiesToUpsert) {
            if (!act.id || !isUuid(act.id) || seenUpsertIds.has(act.id)) {
                act.id = crypto.randomUUID();
            }
            seenUpsertIds.add(act.id);
        }

        // D) Delete removed daily activities & upsert active ones
        const activeActivityIds = allActivitiesToUpsert.map(act => act.id).filter(Boolean);
        if (activeActivityIds.length > 0) {
            const { error: actDelErr } = await supabaseAdmin
                .from('daily_activities')
                .delete()
                .eq('tour_id', tourId)
                .not('id', 'in', `(${activeActivityIds.join(',')})`);
            if (actDelErr) {
                console.error("Failed to delete removed daily activities:", actDelErr);
            }
        } else {
            await supabaseAdmin.from('daily_activities').delete().eq('tour_id', tourId);
        }

        if (allActivitiesToUpsert.length > 0) {
            // Batch-verify referenced FK IDs exist to prevent 23503 foreign key violations from stale/deleted records
            const hotelIdSet = Array.from(new Set(allActivitiesToUpsert.map(a => a.hotel_id).filter((v): v is string => Boolean(v && isUuid(v)))));
            const roomCols = ['hotel_room_id', 'single_room_id', 'double_room_id', 'twin_room_id', 'triple_room_id', 'family_room_id'] as const;
            const roomIdSet = Array.from(new Set(allActivitiesToUpsert.flatMap(a => roomCols.map(c => a[c])).filter((v): v is string => Boolean(v && isUuid(v)))));
            const vendorIdSet = Array.from(new Set(allActivitiesToUpsert.map(a => a.vendor_id).filter((v): v is string => Boolean(v && isUuid(v)))));
            const restaurantIdSet = Array.from(new Set(allActivitiesToUpsert.map(a => a.restaurant_id).filter((v): v is string => Boolean(v && isUuid(v)))));
            const guideIdSet = Array.from(new Set(allActivitiesToUpsert.map(a => a.guide_id).filter((v): v is string => Boolean(v && isUuid(v)))));
            const vendorActIdSet = Array.from(new Set(allActivitiesToUpsert.map(a => a.vendor_activity_id).filter((v): v is string => Boolean(v && isUuid(v)))));

            const [validHotels, validRooms, validVendors, validRestaurants, validGuides, validVendorActs] = await Promise.all([
                hotelIdSet.length > 0 ? supabaseAdmin.from('hotels').select('id').in('id', hotelIdSet).then(r => new Set((r.data || []).map((x: any) => x.id))) : Promise.resolve(new Set<string>()),
                roomIdSet.length > 0 ? supabaseAdmin.from('hotel_rooms').select('id').in('id', roomIdSet).then(r => new Set((r.data || []).map((x: any) => x.id))) : Promise.resolve(new Set<string>()),
                vendorIdSet.length > 0 ? supabaseAdmin.from('vendors').select('id').in('id', vendorIdSet).then(r => new Set((r.data || []).map((x: any) => x.id))) : Promise.resolve(new Set<string>()),
                restaurantIdSet.length > 0 ? supabaseAdmin.from('restaurants').select('id').in('id', restaurantIdSet).then(r => new Set((r.data || []).map((x: any) => x.id))) : Promise.resolve(new Set<string>()),
                guideIdSet.length > 0 ? supabaseAdmin.from('tour_guides').select('id').in('id', guideIdSet).then(r => new Set((r.data || []).map((x: any) => x.id))) : Promise.resolve(new Set<string>()),
                vendorActIdSet.length > 0 ? supabaseAdmin.from('vendor_activities').select('id').in('id', vendorActIdSet).then(r => new Set((r.data || []).map((x: any) => x.id))) : Promise.resolve(new Set<string>()),
            ]);

            const sanitizeTime = (val: any): string | null => {
                if (val === undefined || val === null) return null;
                const s = String(val).trim();
                if (!s) return null;
                const m24 = s.match(/^([01]?\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/);
                if (m24) {
                    return `${m24[1].padStart(2, '0')}:${m24[2]}${m24[3] ? `:${m24[3]}` : ''}`;
                }
                const m12 = s.match(/^(\d{1,2}):([0-5]\d)\s*(AM|PM)$/i);
                if (m12) {
                    let h = Number(m12[1]);
                    const isPm = m12[3].toUpperCase() === 'PM';
                    if (h === 12) h = isPm ? 12 : 0;
                    else if (isPm) h += 12;
                    if (h >= 0 && h <= 23) return `${String(h).padStart(2, '0')}:${m12[2]}`;
                }
                return null;
            };

            const sanitizeNumeric = (val: any): number | null => {
                if (val === undefined || val === null || val === '') return null;
                const num = Number(val);
                return Number.isFinite(num) ? num : null;
            };

            const integerFields = [
                'quantity',
                'distance',
                'activity_id',
                'single_room_count',
                'double_room_count',
                'twin_room_count',
                'triple_room_count',
                'family_room_count',
                'adults',
                'children',
                'infants'
            ];
            const numericFields = [
                'contracted_price',
                'contracted_total_price',
                'charged_unit_price',
                'charged_total_price'
            ];

            const sanitizedUpsert = allActivitiesToUpsert.map(act => {
                const copy = { ...act };

                // Non-null title safeguard
                copy.title = (copy.title && String(copy.title).trim()) || copy.activity_type || 'Itinerary Item';

                // Valid time_start / time_end safeguard
                copy.time_start = sanitizeTime(copy.time_start);
                copy.time_end = sanitizeTime(copy.time_end);

                // FK existence safeguards
                if (copy.hotel_id && !validHotels.has(copy.hotel_id)) copy.hotel_id = null;
                for (const rc of roomCols) {
                    if (copy[rc] && !validRooms.has(copy[rc])) copy[rc] = null;
                }
                if (copy.vendor_id && !validVendors.has(copy.vendor_id)) copy.vendor_id = null;
                if (copy.restaurant_id && !validRestaurants.has(copy.restaurant_id)) copy.restaurant_id = null;
                if (copy.guide_id && !validGuides.has(copy.guide_id)) copy.guide_id = null;
                if (copy.vendor_activity_id && !validVendorActs.has(copy.vendor_activity_id)) copy.vendor_activity_id = null;

                for (const field of integerFields) {
                    if (copy[field] !== undefined && copy[field] !== null) {
                        const num = Number(copy[field]);
                        copy[field] = Number.isFinite(num) ? Math.round(num) : null;
                    }
                }
                for (const field of numericFields) {
                    if (copy[field] !== undefined) {
                        copy[field] = sanitizeNumeric(copy[field]);
                    }
                }
                return copy;
            });

            const { error: upsertErr } = await supabaseAdmin
                .from('daily_activities')
                .upsert(sanitizedUpsert);

            if (upsertErr) {
                console.error("Failed to upsert daily activities:", upsertErr);
                throw new Error(`Failed to save daily activities: ${upsertErr.message}`);
            }
        }

        // E) Restore po_block_daily_activities mappings
        const insertedActivityIds = new Set(allInsertedActivities.map(act => act.id).filter(Boolean));
        
        const poMappingsToReinsert = (existingPOBlockMappings || [])
            .filter(m => insertedActivityIds.has(m.daily_activity_id))
            .map(m => ({
                po_block_id: m.po_block_id,
                daily_activity_id: m.daily_activity_id
            }));

        // Auto-link custom hotel items:
        // Any inserted activity that has hotel_id and is not a sleep activity
        // should be linked to the same PO block as the hotel sleep activity.
        const mappedActivityIds = new Set(poMappingsToReinsert.map(m => m.daily_activity_id));
        
        const hotelBlockMap = new Map<string, string>();
        allInsertedActivities.forEach(act => {
            if (act.hotel_id && (act.activity_type === 'sleep' || act.activity_type === 'accommodation')) {
                const mapping = poMappingsToReinsert.find(m => m.daily_activity_id === act.id);
                if (mapping) {
                    hotelBlockMap.set(act.hotel_id, mapping.po_block_id);
                }
            }
        });

        allInsertedActivities.forEach(act => {
            if (act.hotel_id && !mappedActivityIds.has(act.id)) {
                const poBlockId = hotelBlockMap.get(act.hotel_id);
                if (poBlockId) {
                    poMappingsToReinsert.push({
                        po_block_id: poBlockId,
                        daily_activity_id: act.id
                    });
                    mappedActivityIds.add(act.id);
                }
            }
        });

        if (poMappingsToReinsert.length > 0) {
            if (tourBlockIds.length > 0) {
                const { error: clearMappingsErr } = await supabaseAdmin
                    .from('po_block_daily_activities')
                    .delete()
                    .in('po_block_id', tourBlockIds);
                if (clearMappingsErr) {
                    console.error("Failed to clear old po_block_daily_activities mappings:", clearMappingsErr);
                }
            }

            const { error: poReinsertErr } = await supabaseAdmin
                .from('po_block_daily_activities')
                .insert(poMappingsToReinsert);
            
            if (poReinsertErr) {
                console.error("Failed to restore po_block_daily_activities mappings:", poReinsertErr);
            }
        }

        // Builder is the source of truth for hotel meal plan: rewrite the stored
        // copy on existing PO items and flag POs that were already sent.
        try {
            const sleepActs = allInsertedActivities.filter(a => a.hotel_id && a.activity_type === 'sleep' && a.meal_plan);
            if (sleepActs.length > 0) {
                const { data: hotelPos } = await supabaseAdmin
                    .from('purchase_orders')
                    .select('id, status, hotel_id, internal_notes, items:purchase_order_items(id, daily_activity_id, service_date, service_details)')
                    .eq('tour_id', tourId)
                    .not('hotel_id', 'is', null)
                    .neq('status', 'Cancelled');

                const dayKey = (d: any) => (d ? String(d).split('T')[0] : '');
                for (const po of hotelPos || []) {
                    const changedItems: string[] = [];
                    for (const item of (po as any).items || []) {
                        const act = sleepActs.find(a =>
                            a.hotel_id === po.hotel_id &&
                            (a.id === item.daily_activity_id || (dayKey(a.service_date) && dayKey(a.service_date) === dayKey(item.service_date)))
                        );
                        if (!act) continue;
                        const oldPlan = item.service_details?.meal_plan;
                        if (oldPlan === act.meal_plan) continue;
                        await supabaseAdmin
                            .from('purchase_order_items')
                            .update({ service_details: { ...(item.service_details || {}), meal_plan: act.meal_plan } })
                            .eq('id', item.id);
                        changedItems.push(`${dayKey(item.service_date) || 'n/a'}: ${oldPlan || 'none'} -> ${act.meal_plan}`);
                    }
                    if (changedItems.length > 0 && po.status !== 'Draft') {
                        const note = `[MEAL PLAN CHANGED ${new Date().toISOString().split('T')[0]} after PO was ${po.status}] ${changedItems.join('; ')}. Review and re-issue if required.`;
                        await supabaseAdmin
                            .from('purchase_orders')
                            .update({
                                internal_notes: po.internal_notes ? `${po.internal_notes}\n${note}` : note,
                                updated_at: new Date().toISOString()
                            })
                            .eq('id', po.id);
                    }
                }
            }
        } catch (syncErr) {
            console.error("Failed to sync hotel meal plan to POs:", syncErr);
        }

        // Final update for total_cost AND fully enriched planner_data JSON
        await supabaseAdmin.from('tours').update({ 
            total_cost: grandTotalCost,
            planner_data: { ...tripData, id: tourId }
        }).eq('id', tourId);
    }

    static async updateChangedHotel(
        tourId: string,
        stayIds: string[],
        newHotelId: string,
        selectedRooms: any[],
        targetPoBlockId?: string
    ) {
        const supabaseAdmin = createAdminClient();
        const selectedRoomIds = selectedRooms.map(r => r.roomId).filter(Boolean);

        // FIX D: Run all independent initial fetches in parallel (was 5 serial round-trips)
        const [
            newHotelResult,
            ratesResult,
            firstStayResult,
            markupResult,
            staysResult
        ] = await Promise.all([
            supabaseAdmin.from('hotels').select('name, location_address, reservation_agent_contact, reservation_email, hotel_rooms(*)').eq('id', newHotelId).single(),
            selectedRoomIds.length > 0
                ? supabaseAdmin.from('room_rates').select('*').in('hotel_room_id', selectedRoomIds)
                : Promise.resolve({ data: [] as any[], error: null }),
            supabaseAdmin.from('daily_activities').select('hotel_id').in('id', stayIds).limit(1).single(),
            supabaseAdmin.from('app_settings').select('setting_value').eq('setting_key', 'room_markup').single(),
            supabaseAdmin.from('daily_activities').select('id, itinerary_id, hotel_id').in('id', stayIds)
        ]);

        if (newHotelResult.error || !newHotelResult.data) throw new Error("New hotel not found: " + newHotelResult.error?.message);
        const newHotel = newHotelResult.data;
        const ratesData: any[] = (ratesResult as any).data || [];
        const firstStay = firstStayResult.data;
        const markup = markupResult.data ? Number((markupResult.data as any).setting_value) || 10 : 10;
        const stays: any[] = (staysResult as any).data || [];
        if (stays.length === 0) throw new Error("No stays found matching provided IDs");

        // Second parallel round: depends on firstStay.hotel_id and itinIds from first round
        const itinIds = stays.map((s: any) => s.itinerary_id).filter(Boolean);
        const [oldHotelResult, itinerariesResult] = await Promise.all([
            firstStay?.hotel_id
                ? supabaseAdmin.from('hotels').select('name').eq('id', firstStay.hotel_id).single()
                : Promise.resolve({ data: null, error: null }),
            itinIds.length > 0
                ? supabaseAdmin.from('tour_itineraries').select('id, day_number, date').in('id', itinIds)
                : Promise.resolve({ data: [] as any[], error: null })
        ]);

        const oldHotelName: string = (oldHotelResult.data as any)?.name ?? "Originally planned hotel";
        const isSameHotel = Boolean(firstStay?.hotel_id && firstStay.hotel_id === newHotelId);
        const itineraries: any[] = ((itinerariesResult as any).data) || [];

        const dayNumbers: number[] = [];
        let avgContractedPriceAcrossStays = 0;
        let avgChargedPriceAcrossStays = 0;
        let totalRoomsAcrossStays = 0;

        // FIX E: Build all per-stay payloads and fire all DB updates in parallel
        await Promise.all(stays.map(async (stay: any) => {
            const itin = itineraries.find((i: any) => i.id === stay.itinerary_id);
            const stayDate = itin?.date || null;
            if (itin?.day_number) dayNumbers.push(Number(itin.day_number));

            let totalContracted = 0;
            let totalRooms = 0;

            const roomUpdatePayload: any = {
                hotel_id: newHotelId,
                location_name: newHotel.location_address || '',
                ...(isSameHotel ? {} : { description: `${oldHotelName} changed due to ${newHotel.name} due to availability` }),
                single_room_id: null,  single_room_count: null,
                double_room_id: null,  double_room_count: null,
                twin_room_id: null,    twin_room_count: null,
                triple_room_id: null,  triple_room_count: null,
                family_room_id: null,  family_room_count: null,
                meal_plan: selectedRooms[0]?.mealPlan || 'BB'
            };

            for (const room of selectedRooms) {
                const reqType = room.reqId;
                totalRooms += room.quantity;
                if (reqType === 'Single')      { roomUpdatePayload.single_room_id = room.roomId; roomUpdatePayload.single_room_count = room.quantity; }
                else if (reqType === 'Double') { roomUpdatePayload.double_room_id = room.roomId; roomUpdatePayload.double_room_count = room.quantity; }
                else if (reqType === 'Twin')   { roomUpdatePayload.twin_room_id   = room.roomId; roomUpdatePayload.twin_room_count   = room.quantity; }
                else if (reqType === 'Triple') { roomUpdatePayload.triple_room_id = room.roomId; roomUpdatePayload.triple_room_count = room.quantity; }
                else if (reqType === 'Family') { roomUpdatePayload.family_room_id = room.roomId; roomUpdatePayload.family_room_count = room.quantity; }

                const roomRates = ratesData.filter((r: any) => r.hotel_room_id === room.roomId);
                let baseRate = room.contractedPrice || room.pricePerNight || 0;
                const stayDateStr = stayDate ? String(stayDate) : "";

                const applicableRates = roomRates.filter((r: any) => {
                    if (!stayDateStr) return true;
                    if (r.start_date) {
                        if (stayDateStr < r.start_date) return false;
                        if (r.end_date && stayDateStr > r.end_date) return false;
                        return true;
                    }
                    return true;
                }).sort((a: any, b: any) => (b.start_date ? 1 : 0) - (a.start_date ? 1 : 0));

                const ratesToSearch = applicableRates.length > 0 ? applicableRates : roomRates;
                if (ratesToSearch.length > 0) {
                    let prefix = 'dbl';
                    if (reqType === 'Single') prefix = 'sgl';
                    else if (reqType === 'Triple') prefix = 'tpl';
                    else if (reqType === 'Family') prefix = 'qud';
                    const fieldName = `${prefix}_${room.mealPlan.toLowerCase()}_rate`;
                    const matrixRateObj = ratesToSearch.find((r: any) => r[fieldName] !== undefined && r[fieldName] !== null && r[fieldName] > 0);
                    if (matrixRateObj) baseRate = matrixRateObj[fieldName];
                }

                if (baseRate === 0 && newHotel.hotel_rooms) {
                    const hr = newHotel.hotel_rooms.find((r: any) => r.id === room.roomId);
                    if (hr) {
                        baseRate = Number(hr.price_per_night || hr.base_rate || hr.contracted_price || 0);
                    }
                }

                room.contractedPrice = baseRate;
                (room as any).contractedNegotiated = true; // rate-card contract for the replacement hotel
                room.pricePerNight = baseRate * (1 + markup / 100);

                totalContracted += baseRate * room.quantity;
            }

            const avgContracted = totalRooms > 0 ? totalContracted / totalRooms : 0;
            const chargedUnit = avgContracted * (1 + markup / 100);

            roomUpdatePayload.hotel_room_id = selectedRooms[0]?.roomId || null;
            roomUpdatePayload.quantity = totalRooms;
            roomUpdatePayload.contracted_price = avgContracted;
            roomUpdatePayload.contracted_total_price = totalContracted;
            roomUpdatePayload.charged_unit_price = chargedUnit;
            roomUpdatePayload.charged_total_price = chargedUnit * totalRooms;

            avgContractedPriceAcrossStays = avgContracted;
            avgChargedPriceAcrossStays = chargedUnit;
            totalRoomsAcrossStays = totalRooms;

            // Fire daily_activities + tour_itineraries update for this stay in parallel
            await Promise.all([
                supabaseAdmin.from('daily_activities').update(roomUpdatePayload).eq('id', stay.id),
                stay.itinerary_id
                    ? supabaseAdmin.from('tour_itineraries').update({ hotel_id: newHotelId }).eq('id', stay.itinerary_id)
                    : Promise.resolve()
            ]);
        }));

        // Fetch tours.planner_data, latest draft, and po_block junction in parallel
        const [tourRecord, latestDraftResult, junctionResult] = await Promise.all([
            supabaseAdmin.from('tours').select('planner_data').eq('id', tourId).single(),
            supabaseAdmin.from('draft_itinerary_versions').select('id, itinerary_data').eq('tour_id', tourId).order('version_number', { ascending: false }).limit(1).single(),
            supabaseAdmin.from('po_block_daily_activities').select('po_block_id').in('daily_activity_id', stayIds)
        ]);

        // Strictly scope PO block updates to the targetPoBlockId if provided so we never
        // cross-contaminate another hotel's PO block if a stay is temporarily linked to two blocks.
        const poBlockIds = targetPoBlockId
            ? [targetPoBlockId]
            : Array.from(new Set((junctionResult.data || []).map((r: any) => r.po_block_id).filter(Boolean)));

        // Fire all final writes in parallel
        const finalWrites: PromiseLike<any>[] = [];

        // When only editing rooms/meal plan on the SAME hotel, do NOT touch other blocks,
        // do NOT overwrite other stays, and do NOT cancel/mutate existing POs — the user
        // will explicitly click "Amend PO" / "Amend PO (Change Order)" to update the PO.
        if (!isSameHotel) {
            // 1. Fetch all mapped daily activities for these blocks (includes standard stay + custom activities!)
            let mappedActivityIds: string[] = [];
            if (poBlockIds.length > 0) {
                const { data: mappedActs } = await supabaseAdmin
                    .from('po_block_daily_activities')
                    .select('daily_activity_id')
                    .in('po_block_id', poBlockIds);
                mappedActivityIds = (mappedActs || []).map(m => m.daily_activity_id);
            }

            // 2. Update all mapped daily activities
            if (mappedActivityIds.length > 0) {
                const { data: actsToUpdate } = await supabaseAdmin
                    .from('daily_activities')
                    .select('*')
                    .in('id', mappedActivityIds);

                for (const act of actsToUpdate || []) {
                    const actUpdates: any = {
                        location_name: newHotel.location_address || '',
                        updated_at: new Date().toISOString()
                    };

                    // Check if it's a sleep stay or has hotel_id
                    if (act.hotel_id || act.activity_type === 'sleep' || act.activity_type === 'accommodation') {
                        actUpdates.hotel_id = newHotelId;
                    }

                    if (act.title && oldHotelName) {
                        actUpdates.title = act.title.replace(new RegExp(oldHotelName, 'gi'), newHotel.name);
                    }
                    if (act.description && oldHotelName) {
                        actUpdates.description = act.description.replace(new RegExp(oldHotelName, 'gi'), newHotel.name);
                    }
                    
                    finalWrites.push(
                        supabaseAdmin
                            .from('daily_activities')
                            .update(actUpdates)
                            .eq('id', act.id)
                    );
                }
            }

            // 3. Update POs and items using our helper (never auto-cancels paid POs)
            if (poBlockIds.length > 0) {
                await TourService.handlePOChangesForAssignmentUpdate(
                    supabaseAdmin,
                    tourId,
                    poBlockIds,
                    oldHotelName,
                    newHotel.name,
                    newHotelId,
                    {
                        name: newHotel.name,
                        address: newHotel.location_address,
                        phone: newHotel.reservation_agent_contact,
                        email: newHotel.reservation_email
                    },
                    'hotel'
                );
            }
        }

        if (tourRecord.data?.planner_data) {
            const pData = tourRecord.data.planner_data as any;
            if (Array.isArray(pData.itinerary)) {
                pData.itinerary = pData.itinerary.map((b: any) => {
                    if (b.type === 'sleep' && dayNumbers.includes(Number(b.dayNumber))) {
                        return { ...b, hotelId: newHotelId, hotelName: newHotel.name, roomName: selectedRooms[0]?.roomName || '', mealPlan: selectedRooms[0]?.mealPlan || 'BB', agreedPrice: avgChargedPriceAcrossStays * totalRoomsAcrossStays, contractedPrice: avgContractedPriceAcrossStays, description: `${oldHotelName} changed due to ${newHotel.name} due to availability` };
                    }
                    if (b.isCustomPO && b.hotelId === firstStay?.hotel_id) {
                        return { ...b, hotelId: newHotelId, hotelName: newHotel.name, locationName: newHotel.location_address || '' };
                    }
                    return b;
                });
            }
            if (Array.isArray(pData.accommodations)) {
                pData.accommodations = pData.accommodations.map((a: any) => {
                    if (dayNumbers.includes(Number(a.nightIndex))) {
                        const updatedAcc = {
                            ...a,
                            hotelId: newHotelId,
                            hotelName: newHotel.name,
                            selectedRooms,
                            roomId: selectedRooms[0]?.roomId || '',
                            roomName: selectedRooms[0]?.roomName || '',
                            mealPlan: selectedRooms[0]?.mealPlan || 'BB',
                            pricePerNight: avgChargedPriceAcrossStays
                        };
                        delete updatedAcc.customContractedUnitPrice;
                        delete updatedAcc.customContractedTotalPrice;
                        delete updatedAcc.customRateNote;
                        return updatedAcc;
                    }
                    return a;
                });
            }
            finalWrites.push(supabaseAdmin.from('tours').update({ planner_data: pData }).eq('id', tourId).then(r => r));
        }

        if (latestDraftResult.data && Array.isArray((latestDraftResult.data as any).itinerary_data)) {
            const updatedDraft = (latestDraftResult.data as any).itinerary_data.map((b: any) => {
                if (b.type === 'sleep' && dayNumbers.includes(Number(b.dayNumber))) {
                    return { ...b, hotelId: newHotelId, hotelName: newHotel.name, roomName: selectedRooms[0]?.roomName || '', mealPlan: selectedRooms[0]?.mealPlan || 'BB', agreedPrice: avgChargedPriceAcrossStays * totalRoomsAcrossStays, contractedPrice: avgContractedPriceAcrossStays, description: `${oldHotelName} changed due to ${newHotel.name} due to availability` };
                }
                if (b.isCustomPO && b.hotelId === firstStay?.hotel_id) {
                    return { ...b, hotelId: newHotelId, hotelName: newHotel.name, locationName: newHotel.location_address || '' };
                }
                return b;
            });
            finalWrites.push(supabaseAdmin.from('draft_itinerary_versions').update({ itinerary_data: updatedDraft }).eq('id', (latestDraftResult.data as any).id).then(r => r));
        }

        if (!isSameHotel && poBlockIds.length > 0) {
            finalWrites.push(supabaseAdmin.from('po_blocks').update({ name: `${newHotel.name} Block`, updated_at: new Date().toISOString() }).in('id', poBlockIds).then(r => r));
        }

        await Promise.all(finalWrites);

    }

    /**
     * Updates all meal daily_activities in a block to point at a new restaurant,
     * recalculates per-head contracted rates from the restaurant's rate card,
     * and syncs tours.planner_data + draft versions.
     */
    static async updateChangedRestaurant(
        tourId: string,
        mealActivityIds: string[],
        newRestaurantId: string
    ) {
        const supabaseAdmin = createAdminClient();

        // Parallel initial fetches
        const [restaurantResult, activitiesResult] = await Promise.all([
            supabaseAdmin.from('restaurants').select('name, address, city, cuisine_type, breakfast_rate_per_head, lunch_rate_per_head, dinner_rate_per_head, tea_cafe_rate_per_head, coffee_cafe_rate_per_head, juice_bar_rate_per_head').eq('id', newRestaurantId).single(),
            supabaseAdmin.from('daily_activities').select('id, itinerary_id, title, meal_type, quantity').in('id', mealActivityIds)
        ]);

        if (restaurantResult.error || !restaurantResult.data) throw new Error("Restaurant not found: " + restaurantResult.error?.message);
        const restaurant = restaurantResult.data as any;
        const activities: any[] = activitiesResult.data || [];
        if (activities.length === 0) throw new Error("No meal activities found matching provided IDs");

        // Helper: pick rate based on meal type string
        const getRateForMealType = (mealType: string): number => {
            const t = (mealType || '').toLowerCase();
            if (t.includes('breakfast') || t.includes('bb') || t.includes('hb')) return restaurant.breakfast_rate_per_head || 0;
            if (t.includes('dinner') || t.includes('hb')) return restaurant.dinner_rate_per_head || 0;
            if (t.includes('tea')) return restaurant.tea_cafe_rate_per_head || 0;
            if (t.includes('coffee')) return restaurant.coffee_cafe_rate_per_head || 0;
            if (t.includes('juice')) return restaurant.juice_bar_rate_per_head || 0;
            return restaurant.lunch_rate_per_head || 0; // default to lunch
        };

        const itinIds = activities.map((a: any) => a.itinerary_id).filter(Boolean);

        // Parallel: update all meal activities + fetch itineraries for day_number
        const [, itinerariesResult] = await Promise.all([
            Promise.all(activities.map(async (act: any) => {
                const mealType = act.meal_type || act.title || 'Lunch';
                const unitRate = getRateForMealType(mealType);
                const qty = act.quantity || 1;
                return supabaseAdmin.from('daily_activities').update({
                    restaurant_id: newRestaurantId,
                    location_name: restaurant.city || restaurant.address || '',
                    contracted_price: unitRate,
                    contracted_total_price: unitRate * qty,
                    charged_unit_price: unitRate,
                    charged_total_price: unitRate * qty,
                }).eq('id', act.id);
            })),
            itinIds.length > 0
                ? supabaseAdmin.from('tour_itineraries').select('id, day_number').in('id', itinIds)
                : Promise.resolve({ data: [] as any[], error: null })
        ]);

        const itineraries: any[] = (itinerariesResult as any).data || [];
        const dayNumbers = itineraries.map((i: any) => Number(i.day_number)).filter(Boolean);

        // Update tour_itineraries.restaurant_id for matched itinIds
        const itinUpdates: PromiseLike<any>[] = [];
        if (itinIds.length > 0) {
            itinUpdates.push(supabaseAdmin.from('tour_itineraries').update({ restaurant_id: newRestaurantId }).in('id', itinIds));
        }

        // Fetch old restaurant name
        const { data: oldRestaurantAct } = await supabaseAdmin
            .from('daily_activities')
            .select('restaurant_id')
            .in('id', mealActivityIds)
            .limit(1)
            .maybeSingle();
        const oldRestaurantId = oldRestaurantAct?.restaurant_id;
        const oldRestaurantResult = oldRestaurantId
            ? await supabaseAdmin.from('restaurants').select('name').eq('id', oldRestaurantId).maybeSingle()
            : { data: null };
        const oldRestaurantName = oldRestaurantResult.data?.name || "Old Restaurant";

        // Fetch po_block junction + tours planner_data + latest draft in parallel
        const [junctionResult, tourRecord, latestDraftResult] = await Promise.all([
            supabaseAdmin.from('po_block_daily_activities').select('po_block_id').in('daily_activity_id', mealActivityIds),
            supabaseAdmin.from('tours').select('planner_data').eq('id', tourId).single(),
            supabaseAdmin.from('draft_itinerary_versions').select('id, itinerary_data').eq('tour_id', tourId).order('version_number', { ascending: false }).limit(1).single()
        ]);

        const poBlockIds = Array.from(new Set((junctionResult.data || []).map((r: any) => r.po_block_id).filter(Boolean)));

        const finalWrites: PromiseLike<any>[] = [...itinUpdates];

        // 1. Fetch and update all mapped daily activities to replace restaurant names
        let mappedActivityIds: string[] = [];
        if (poBlockIds.length > 0) {
            const { data: mappedActs } = await supabaseAdmin
                .from('po_block_daily_activities')
                .select('daily_activity_id')
                .in('po_block_id', poBlockIds);
            mappedActivityIds = (mappedActs || []).map(m => m.daily_activity_id);
        }

        if (mappedActivityIds.length > 0) {
            const { data: actsToUpdate } = await supabaseAdmin
                .from('daily_activities')
                .select('*')
                .in('id', mappedActivityIds);

            for (const act of actsToUpdate || []) {
                const actUpdates: any = {};
                if (act.title && oldRestaurantName) {
                    actUpdates.title = act.title.replace(new RegExp(oldRestaurantName, 'gi'), restaurant.name);
                }
                if (act.description && oldRestaurantName) {
                    actUpdates.description = act.description.replace(new RegExp(oldRestaurantName, 'gi'), restaurant.name);
                }
                if (Object.keys(actUpdates).length > 0) {
                    finalWrites.push(
                        supabaseAdmin
                            .from('daily_activities')
                            .update(actUpdates)
                            .eq('id', act.id)
                    );
                }
            }
        }

        // 2. Update/Cancel POs
        if (poBlockIds.length > 0) {
            await TourService.handlePOChangesForAssignmentUpdate(
                supabaseAdmin,
                tourId,
                poBlockIds,
                oldRestaurantName,
                restaurant.name,
                newRestaurantId,
                {
                    name: restaurant.name,
                    address: restaurant.address || restaurant.city || '',
                    phone: restaurant.contact_number,
                    email: restaurant.email
                },
                'restaurant'
            );
        }

        // Update po_blocks name
        if (poBlockIds.length > 0) {
            finalWrites.push(supabaseAdmin.from('po_blocks').update({ name: `${restaurant.name} Block`, updated_at: new Date().toISOString() }).in('id', poBlockIds).then(r => r));
        }

        // Update tours.planner_data — update restaurant references in itinerary blocks
        if (tourRecord.data?.planner_data) {
            const pData = tourRecord.data.planner_data as any;
            if (Array.isArray(pData.itinerary)) {
                pData.itinerary = pData.itinerary.map((b: any) => {
                    if (b.type === 'meal' && dayNumbers.includes(Number(b.dayNumber))) {
                        return { ...b, restaurantId: newRestaurantId, restaurantName: restaurant.name, locationName: restaurant.city || restaurant.address || '' };
                    }
                    return b;
                });
            }
            finalWrites.push(supabaseAdmin.from('tours').update({ planner_data: pData }).eq('id', tourId).then(r => r));
        }

        // Update latest draft
        if (latestDraftResult.data && Array.isArray((latestDraftResult.data as any).itinerary_data)) {
            const updatedDraft = (latestDraftResult.data as any).itinerary_data.map((b: any) => {
                if (b.type === 'meal' && dayNumbers.includes(Number(b.dayNumber))) {
                    return { ...b, restaurantId: newRestaurantId, restaurantName: restaurant.name };
                }
                return b;
            });
            finalWrites.push(supabaseAdmin.from('draft_itinerary_versions').update({ itinerary_data: updatedDraft }).eq('id', (latestDraftResult.data as any).id).then(r => r));
        }

        await Promise.all(finalWrites);
    }

    /**
     * Updates all activity daily_activities in a block to point at a new vendor,
     * recalculates contracted rates from vendor_activities pricing,
     * and syncs tours.planner_data + draft versions.
     */
    static async updateChangedVendor(
        tourId: string,
        activityIds: string[],
        newVendorId: string
    ) {
        const supabaseAdmin = createAdminClient();

        // Parallel initial fetches
        const [vendorResult, activitiesResult] = await Promise.all([
            supabaseAdmin.from('vendors').select('id, name, city, email, phone, vendor_activities(id, activity_id, vendor_price)').eq('id', newVendorId).single(),
            supabaseAdmin.from('daily_activities').select('id, itinerary_id, activity_id, quantity').in('id', activityIds)
        ]);

        if (vendorResult.error || !vendorResult.data) throw new Error('Vendor not found: ' + vendorResult.error?.message);
        const vendor = vendorResult.data as any;
        const activities: any[] = activitiesResult.data || [];
        if (activities.length === 0) throw new Error('No activities found matching provided IDs');

        const vendorActivities: any[] = vendor.vendor_activities || [];

        const itinIds = activities.map((a: any) => a.itinerary_id).filter(Boolean);

        // Update all activities + fetch itineraries in parallel
        const [, itinerariesResult] = await Promise.all([
            Promise.all(activities.map(async (act: any) => {
                const va = vendorActivities.find((v: any) => Number(v.activity_id) === Number(act.activity_id));
                const unitRate = va?.vendor_price || 0;
                const qty = act.quantity || 1;
                return supabaseAdmin.from('daily_activities').update({
                    vendor_id: newVendorId,
                    location_name: vendor.city || '',
                    contracted_price: unitRate,
                    contracted_total_price: unitRate * qty,
                    charged_unit_price: unitRate,
                    charged_total_price: unitRate * qty,
                }).eq('id', act.id);
            })),
            itinIds.length > 0
                ? supabaseAdmin.from('tour_itineraries').select('id, day_number').in('id', itinIds)
                : Promise.resolve({ data: [] as any[], error: null })
        ]);

        const itineraries: any[] = (itinerariesResult as any).data || [];
        const dayNumbers = itineraries.map((i: any) => Number(i.day_number)).filter(Boolean);

        // Fetch old vendor name
        const { data: oldVendorAct } = await supabaseAdmin
            .from('daily_activities')
            .select('vendor_id')
            .in('id', activityIds)
            .limit(1)
            .maybeSingle();
        const oldVendorId = oldVendorAct?.vendor_id;
        const oldVendorResult = oldVendorId
            ? await supabaseAdmin.from('vendors').select('name').eq('id', oldVendorId).maybeSingle()
            : { data: null };
        const oldVendorName = oldVendorResult.data?.name || "Old Vendor";

        // Fetch po_block junction + tours planner_data + latest draft in parallel
        const [junctionResult, tourRecord, latestDraftResult] = await Promise.all([
            supabaseAdmin.from('po_block_daily_activities').select('po_block_id').in('daily_activity_id', activityIds),
            supabaseAdmin.from('tours').select('planner_data').eq('id', tourId).single(),
            supabaseAdmin.from('draft_itinerary_versions').select('id, itinerary_data').eq('tour_id', tourId).order('version_number', { ascending: false }).limit(1).single()
        ]);

        const finalWrites: PromiseLike<any>[] = [];

        const poBlockIds = Array.from(new Set((junctionResult.data || []).map((r: any) => r.po_block_id).filter(Boolean)));

        // 1. Fetch and update all mapped daily activities to replace vendor name
        let mappedActivityIds: string[] = [];
        if (poBlockIds.length > 0) {
            const { data: mappedActs } = await supabaseAdmin
                .from('po_block_daily_activities')
                .select('daily_activity_id')
                .in('po_block_id', poBlockIds);
            mappedActivityIds = (mappedActs || []).map(m => m.daily_activity_id);
        }

        if (mappedActivityIds.length > 0) {
            const { data: actsToUpdate } = await supabaseAdmin
                .from('daily_activities')
                .select('*')
                .in('id', mappedActivityIds);

            for (const act of actsToUpdate || []) {
                const actUpdates: any = {};
                if (act.title && oldVendorName) {
                    actUpdates.title = act.title.replace(new RegExp(oldVendorName, 'gi'), vendor.name);
                }
                if (act.description && oldVendorName) {
                    actUpdates.description = act.description.replace(new RegExp(oldVendorName, 'gi'), vendor.name);
                }
                if (Object.keys(actUpdates).length > 0) {
                    finalWrites.push(
                        supabaseAdmin
                            .from('daily_activities')
                            .update(actUpdates)
                            .eq('id', act.id)
                    );
                }
            }
        }

        // 2. Update/Cancel POs
        if (poBlockIds.length > 0) {
            await TourService.handlePOChangesForAssignmentUpdate(
                supabaseAdmin,
                tourId,
                poBlockIds,
                oldVendorName,
                vendor.name,
                newVendorId,
                {
                    name: vendor.name,
                    address: vendor.address || vendor.city || '',
                    phone: vendor.phone,
                    email: vendor.email
                },
                'vendor'
            );
        }

        // Update po_blocks name
        if (poBlockIds.length > 0) {
            finalWrites.push(supabaseAdmin.from('po_blocks').update({ name: `${vendor.name} Block`, updated_at: new Date().toISOString() }).in('id', poBlockIds));
        }

        // Update tours.planner_data
        if (tourRecord.data?.planner_data) {
            const pData = tourRecord.data.planner_data as any;
            if (Array.isArray(pData.itinerary)) {
                pData.itinerary = pData.itinerary.map((b: any) => {
                    if (b.type === 'activity' && dayNumbers.includes(Number(b.dayNumber))) {
                        return { ...b, vendorId: newVendorId, vendorName: vendor.name, locationName: vendor.city || '' };
                    }
                    return b;
                });
            }
            finalWrites.push(supabaseAdmin.from('tours').update({ planner_data: pData }).eq('id', tourId));
        }

        // Update latest draft
        if (latestDraftResult.data && Array.isArray((latestDraftResult.data as any).itinerary_data)) {
            const updatedDraft = (latestDraftResult.data as any).itinerary_data.map((b: any) => {
                if (b.type === 'activity' && dayNumbers.includes(Number(b.dayNumber))) {
                    return { ...b, vendorId: newVendorId, vendorName: vendor.name };
                }
                return b;
            });
            finalWrites.push(supabaseAdmin.from('draft_itinerary_versions').update({ itinerary_data: updatedDraft }).eq('id', (latestDraftResult.data as any).id));
        }

        if (finalWrites.length > 0) await Promise.all(finalWrites);
    }

    /**
     * Updates all travel daily_activities in a block to point at a new transport provider,
     * and syncs tours.planner_data + draft versions.
     * Note: vehicle assignment is tracked via the transport_requirement_vehicles junction table.
     */
    static async updateChangedTransportProvider(
        tourId: string,
        travelActivityIds: string[],
        newProviderId: string
    ) {
        const supabaseAdmin = createAdminClient();

        // Parallel initial fetches
        const [providerResult, activitiesResult] = await Promise.all([
            supabaseAdmin.from('transport_providers').select('id, name, address, phone, email, transport_vehicles(id, vehicle_type, km_rate, day_rate, with_driver)').eq('id', newProviderId).single(),
            supabaseAdmin.from('daily_activities').select('id, itinerary_id').in('id', travelActivityIds)
        ]);

        if (providerResult.error || !providerResult.data) throw new Error('Transport provider not found: ' + providerResult.error?.message);
        const provider = providerResult.data as any;
        const activities: any[] = activitiesResult.data || [];
        if (activities.length === 0) throw new Error('No travel activities found matching provided IDs');

        const itinIds = activities.map((a: any) => a.itinerary_id).filter(Boolean);

        // Update all travel activities + fetch itineraries in parallel
        const [, itinerariesResult] = await Promise.all([
            supabaseAdmin.from('daily_activities').update({
                location_name: provider.address || '',
            }).in('id', travelActivityIds),
            itinIds.length > 0
                ? supabaseAdmin.from('tour_itineraries').select('id, day_number').in('id', itinIds)
                : Promise.resolve({ data: [] as any[], error: null })
        ]);

        const itineraries: any[] = (itinerariesResult as any).data || [];
        const dayNumbers = itineraries.map((i: any) => Number(i.day_number)).filter(Boolean);

        // Fetch old provider name
        // Fetch old provider name from tour_itinerary_transports
        const { data: oldTransportRow } = await supabaseAdmin
            .from('tour_itinerary_transports')
            .select('transport_provider_id')
            .eq('tour_id', tourId)
            .limit(1)
            .maybeSingle();
        const oldProviderId = oldTransportRow?.transport_provider_id;
        const oldProviderResult = oldProviderId
            ? await supabaseAdmin.from('transport_providers').select('name').eq('id', oldProviderId).maybeSingle()
            : { data: null };
        const oldProviderName = oldProviderResult.data?.name || "Old Transport Provider";

        // Fetch po_block junction + tours planner_data + latest draft in parallel
        const [junctionResult, tourRecord, latestDraftResult] = await Promise.all([
            supabaseAdmin.from('po_block_daily_activities').select('po_block_id').in('daily_activity_id', travelActivityIds),
            supabaseAdmin.from('tours').select('planner_data').eq('id', tourId).single(),
            supabaseAdmin.from('draft_itinerary_versions').select('id, itinerary_data').eq('tour_id', tourId).order('version_number', { ascending: false }).limit(1).single()
        ]);

        const finalWrites: PromiseLike<any>[] = [];

        const poBlockIds = Array.from(new Set((junctionResult.data || []).map((r: any) => r.po_block_id).filter(Boolean)));

        // 1. Fetch and update all mapped daily activities to replace provider name
        let mappedActivityIds: string[] = [];
        if (poBlockIds.length > 0) {
            const { data: mappedActs } = await supabaseAdmin
                .from('po_block_daily_activities')
                .select('daily_activity_id')
                .in('po_block_id', poBlockIds);
            mappedActivityIds = (mappedActs || []).map(m => m.daily_activity_id);
        }

        if (mappedActivityIds.length > 0) {
            const { data: actsToUpdate } = await supabaseAdmin
                .from('daily_activities')
                .select('*')
                .in('id', mappedActivityIds);

            for (const act of actsToUpdate || []) {
                const actUpdates: any = {};
                if (act.title && oldProviderName) {
                    actUpdates.title = act.title.replace(new RegExp(oldProviderName, 'gi'), provider.name);
                }
                if (act.description && oldProviderName) {
                    actUpdates.description = act.description.replace(new RegExp(oldProviderName, 'gi'), provider.name);
                }
                if (Object.keys(actUpdates).length > 0) {
                    finalWrites.push(
                        supabaseAdmin
                            .from('daily_activities')
                            .update(actUpdates)
                            .eq('id', act.id)
                    );
                }
            }
        }

        // 2. Update/Cancel POs
        if (poBlockIds.length > 0) {
            await TourService.handlePOChangesForAssignmentUpdate(
                supabaseAdmin,
                tourId,
                poBlockIds,
                oldProviderName,
                provider.name,
                newProviderId,
                {
                    name: provider.name,
                    address: provider.address || '',
                    phone: provider.phone,
                    email: provider.email
                },
                'transport_provider'
            );
        }

        // Update po_blocks name
        if (poBlockIds.length > 0) {
            finalWrites.push(supabaseAdmin.from('po_blocks').update({ name: `${provider.name} Block`, updated_at: new Date().toISOString() }).in('id', poBlockIds));
        }

        // Update tours.planner_data
        if (tourRecord.data?.planner_data) {
            const pData = tourRecord.data.planner_data as any;
            if (Array.isArray(pData.itinerary)) {
                pData.itinerary = pData.itinerary.map((b: any) => {
                    if (b.type === 'travel' && dayNumbers.includes(Number(b.dayNumber))) {
                        return { ...b, transportId: newProviderId, transportName: provider.name };
                    }
                    return b;
                });
            }
            finalWrites.push(supabaseAdmin.from('tours').update({ planner_data: pData }).eq('id', tourId));
        }

        // Update latest draft
        if (latestDraftResult.data && Array.isArray((latestDraftResult.data as any).itinerary_data)) {
            const updatedDraft = (latestDraftResult.data as any).itinerary_data.map((b: any) => {
                if (b.type === 'travel' && dayNumbers.includes(Number(b.dayNumber))) {
                    return { ...b, transportId: newProviderId, transportName: provider.name };
                }
                return b;
            });
            finalWrites.push(supabaseAdmin.from('draft_itinerary_versions').update({ itinerary_data: updatedDraft }).eq('id', (latestDraftResult.data as any).id));
        }

        if (finalWrites.length > 0) await Promise.all(finalWrites);
    }

    static async updateChangedGuide(
        tourId: string,
        oldGuideId: string,
        newGuideId: string
    ) {
        const supabaseAdmin = createAdminClient();

        // 1. Fetch new guide details
        const { data: newGuide, error: guideErr } = await supabaseAdmin
            .from('tour_guides')
            .select('id, first_name, last_name, phone, email')
            .eq('id', newGuideId)
            .single();
        if (guideErr || !newGuide) throw new Error("New guide not found: " + guideErr?.message);
        
        const newGuideName = `${newGuide.first_name || ''} ${newGuide.last_name || ''}`.trim();

        // 2. Fetch old guide name (if any)
        const { data: oldGuide } = await supabaseAdmin
            .from('tour_guides')
            .select('first_name, last_name')
            .eq('id', oldGuideId)
            .single();
        const oldGuideName = oldGuide ? `${oldGuide.first_name || ''} ${oldGuide.last_name || ''}`.trim() : 'Unassigned Guide';

        // 3. Update guide_id in daily_activities for this tour
        await supabaseAdmin
            .from('daily_activities')
            .update({ guide_id: newGuideId })
            .eq('tour_id', tourId)
            .eq('guide_id', oldGuideId);

        // 4. Update the po_blocks table name
        const oldBlockNamePattern = `% | ID: ${oldGuideId}`;
        const newBlockName = `Guide: ${newGuideName} | ID: ${newGuideId}`;
        
        const { data: guideBlocks } = await supabaseAdmin
            .from('po_blocks')
            .select('id')
            .eq('tour_id', tourId)
            .eq('block_type', 'guide')
            .like('name', oldBlockNamePattern);
        
        const poBlockIds = (guideBlocks || []).map(b => b.id);

        if (poBlockIds.length > 0) {
            await supabaseAdmin
                .from('po_blocks')
                .update({ name: newBlockName, updated_at: new Date().toISOString() })
                .in('id', poBlockIds);
        }

        const finalWrites: PromiseLike<any>[] = [];

        // 5. Fetch and update mapped activities
        let mappedActivityIds: string[] = [];
        if (poBlockIds.length > 0) {
            const { data: mappedActs } = await supabaseAdmin
                .from('po_block_daily_activities')
                .select('daily_activity_id')
                .in('po_block_id', poBlockIds);
            mappedActivityIds = (mappedActs || []).map(m => m.daily_activity_id);
        }

        // Also include any daily activities that reference the oldGuideId directly
        const { data: directActs } = await supabaseAdmin
            .from('daily_activities')
            .select('id')
            .eq('tour_id', tourId)
            .eq('guide_id', newGuideId); // guide_id has already been updated to newGuideId above!
        
        const allGuideActIds = Array.from(new Set([
            ...mappedActivityIds,
            ...(directActs || []).map(d => d.id)
        ]));

        if (allGuideActIds.length > 0) {
            const { data: actsToUpdate } = await supabaseAdmin
                .from('daily_activities')
                .select('*')
                .in('id', allGuideActIds);

            for (const act of actsToUpdate || []) {
                const actUpdates: any = {};
                if (act.title && oldGuideName) {
                    actUpdates.title = act.title.replace(new RegExp(oldGuideName, 'gi'), newGuideName);
                }
                if (act.description && oldGuideName) {
                    actUpdates.description = act.description.replace(new RegExp(oldGuideName, 'gi'), newGuideName);
                }
                if (Object.keys(actUpdates).length > 0) {
                    finalWrites.push(
                        supabaseAdmin
                            .from('daily_activities')
                            .update(actUpdates)
                            .eq('id', act.id)
                    );
                }
            }
        }

        // 6. Update/Cancel POs
        if (poBlockIds.length > 0) {
            await TourService.handlePOChangesForAssignmentUpdate(
                supabaseAdmin,
                tourId,
                poBlockIds,
                oldGuideName,
                newGuideName,
                newGuideId,
                {
                    name: newGuideName,
                    phone: newGuide.phone || ''
                },
                'tour_guide'
            );
        }

        // 7. Update tours planner_data
        const { data: tourRecord } = await supabaseAdmin
            .from('tours')
            .select('planner_data')
            .eq('id', tourId)
            .single();

        if (tourRecord?.planner_data) {
            const pData = tourRecord.planner_data as any;
            let changed = false;
            if (pData.defaultGuideId === oldGuideId) {
                pData.defaultGuideId = newGuideId;
                pData.defaultGuideName = newGuideName;
                changed = true;
            }
            if (Array.isArray(pData.itinerary)) {
                pData.itinerary = pData.itinerary.map((b: any) => {
                    if (b.guideId === oldGuideId) {
                        changed = true;
                        return { ...b, guideId: newGuideId, guideName: newGuideName };
                    }
                    return b;
                });
            }
            if (changed) {
                finalWrites.push(supabaseAdmin.from('tours').update({ planner_data: pData }).eq('id', tourId));
            }
        }

        // 8. Update latest draft
        const { data: latestDraft } = await supabaseAdmin
            .from('draft_itinerary_versions')
            .select('id, itinerary_data')
            .eq('tour_id', tourId)
            .order('version_number', { ascending: false })
            .limit(1)
            .single();

        if (latestDraft && Array.isArray((latestDraft as any).itinerary_data)) {
            let changed = false;
            const updatedDraft = (latestDraft as any).itinerary_data.map((b: any) => {
                if (b.guideId === oldGuideId) {
                    changed = true;
                    return { ...b, guideId: newGuideId, guideName: newGuideName };
                }
                return b;
            });
            if (changed) {
                finalWrites.push(supabaseAdmin.from('draft_itinerary_versions').update({ itinerary_data: updatedDraft }).eq('id', (latestDraft as any).id));
            }
        }

        if (finalWrites.length > 0) await Promise.all(finalWrites);
    }

    static async updateChangedDriver(
        tourId: string,
        oldDriverId: string,
        newDriverId: string
    ) {
        const supabaseAdmin = createAdminClient();

        // 1. Fetch new driver details
        const { data: newDriver, error: driverErr } = await supabaseAdmin
            .from('drivers')
            .select('id, first_name, last_name, phone')
            .eq('id', newDriverId)
            .single();
        if (driverErr || !newDriver) throw new Error("New driver not found: " + driverErr?.message);
        
        const newDriverName = `${newDriver.first_name || ''} ${newDriver.last_name || ''}`.trim();

        // 2. Fetch old driver name (if any)
        const { data: oldDriver } = await supabaseAdmin
            .from('drivers')
            .select('first_name, last_name')
            .eq('id', oldDriverId)
            .single();
        const oldDriverName = oldDriver ? `${oldDriver.first_name || ''} ${oldDriver.last_name || ''}`.trim() : 'Unassigned Driver';

        // 4. Update the po_blocks table name
        const oldBlockNamePattern = `% | ID: ${oldDriverId}`;
        const newBlockName = `Driver: ${newDriverName} | ID: ${newDriverId}`;
        
        const { data: driverBlocks } = await supabaseAdmin
            .from('po_blocks')
            .select('id')
            .eq('tour_id', tourId)
            .eq('block_type', 'driver')
            .like('name', oldBlockNamePattern);
        
        const poBlockIds = (driverBlocks || []).map(b => b.id);

        if (poBlockIds.length > 0) {
            await supabaseAdmin
                .from('po_blocks')
                .update({ name: newBlockName, updated_at: new Date().toISOString() })
                .in('id', poBlockIds);
        }

        const finalWrites: PromiseLike<any>[] = [];

        // 5. Fetch and update mapped activities
        let mappedActivityIds: string[] = [];
        if (poBlockIds.length > 0) {
            const { data: mappedActs } = await supabaseAdmin
                .from('po_block_daily_activities')
                .select('daily_activity_id')
                .in('po_block_id', poBlockIds);
            mappedActivityIds = (mappedActs || []).map(m => m.daily_activity_id);
        }

        const allDriverActIds = Array.from(new Set(mappedActivityIds));

        if (allDriverActIds.length > 0) {
            const { data: actsToUpdate } = await supabaseAdmin
                .from('daily_activities')
                .select('*')
                .in('id', allDriverActIds);

            for (const act of actsToUpdate || []) {
                const actUpdates: any = {};
                if (act.title && oldDriverName) {
                    actUpdates.title = act.title.replace(new RegExp(oldDriverName, 'gi'), newDriverName);
                }
                if (act.description && oldDriverName) {
                    actUpdates.description = act.description.replace(new RegExp(oldDriverName, 'gi'), newDriverName);
                }
                if (Object.keys(actUpdates).length > 0) {
                    finalWrites.push(
                        supabaseAdmin
                            .from('daily_activities')
                            .update(actUpdates)
                            .eq('id', act.id)
                    );
                }
            }
        }

        // 6. Update/Cancel POs
        if (poBlockIds.length > 0) {
            await TourService.handlePOChangesForAssignmentUpdate(
                supabaseAdmin,
                tourId,
                poBlockIds,
                oldDriverName,
                newDriverName,
                newDriverId,
                {
                    name: newDriverName,
                    phone: newDriver.phone || ''
                },
                'driver'
            );
        }

        // 7. Update tours planner_data
        const { data: tourRecord } = await supabaseAdmin
            .from('tours')
            .select('planner_data')
            .eq('id', tourId)
            .single();

        if (tourRecord?.planner_data) {
            const pData = tourRecord.planner_data as any;
            let changed = false;
            if (pData.defaultDriverId === oldDriverId) {
                pData.defaultDriverId = newDriverId;
                pData.defaultDriverName = newDriverName;
                changed = true;
            }
            if (Array.isArray(pData.itinerary)) {
                pData.itinerary = pData.itinerary.map((b: any) => {
                    if (b.driverId === oldDriverId) {
                        changed = true;
                        return { ...b, driverId: newDriverId, driverName: newDriverName };
                    }
                    return b;
                });
            }
            if (changed) {
                finalWrites.push(supabaseAdmin.from('tours').update({ planner_data: pData }).eq('id', tourId));
            }
        }

        // 8. Update latest draft
        const { data: latestDraft } = await supabaseAdmin
            .from('draft_itinerary_versions')
            .select('id, itinerary_data')
            .eq('tour_id', tourId)
            .order('version_number', { ascending: false })
            .limit(1)
            .single();

        if (latestDraft && Array.isArray((latestDraft as any).itinerary_data)) {
            let changed = false;
            const updatedDraft = (latestDraft as any).itinerary_data.map((b: any) => {
                if (b.driverId === oldDriverId) {
                    changed = true;
                    return { ...b, driverId: newDriverId, driverName: newDriverName };
                }
                return b;
            });
            if (changed) {
                finalWrites.push(supabaseAdmin.from('draft_itinerary_versions').update({ itinerary_data: updatedDraft }).eq('id', (latestDraft as any).id));
            }
        }

        if (finalWrites.length > 0) await Promise.all(finalWrites);
    }

    static async saveCustomHotelItem(
        tourId: string,
        poBlockId: string,
        customItem: {
            id?: string;
            title: string;
            description?: string;
            locationName?: string;
            distance?: string;
            quantity: number;
            contractedPrice: number;
            chargedUnitPrice: number;
            activityType?: string;
            timeStart?: string;
            timeEnd?: string;
            dayNumber: number;
        }
    ) {
        const supabaseAdmin = createAdminClient();

        // 1. Find all po_block_daily_activities records associate with poBlockId
        const { data: mappings, error: mapErr } = await supabaseAdmin
            .from('po_block_daily_activities')
            .select('daily_activity_id')
            .eq('po_block_id', poBlockId);
        if (mapErr) throw mapErr;

        const activityIds = (mappings || []).map((m: any) => m.daily_activity_id).filter(Boolean);
        
        // 2. Go to daily_activities and find the sleep record
        let sleepActivity: any = null;
        if (activityIds.length > 0) {
            const { data: acts, error: actsErr } = await supabaseAdmin
                .from('daily_activities')
                .select('*')
                .in('id', activityIds)
                .eq('activity_type', 'sleep')
                .limit(1);
            if (actsErr) throw actsErr;
            if (acts && acts.length > 0) {
                sleepActivity = acts[0];
            }
        }

        const hotelId = sleepActivity ? sleepActivity.hotel_id : null;
        const itineraryId = sleepActivity ? sleepActivity.itinerary_id : null;
        const serviceDate = sleepActivity ? sleepActivity.service_date : null;

        const isEditing = !!customItem.id;
        const activityId = customItem.id || crypto.randomUUID();

        const actPayload: any = {
            id: activityId,
            tour_id: tourId,
            itinerary_id: itineraryId,
            service_date: serviceDate,
            title: customItem.title,
            activity_type: customItem.activityType || 'activity',
            location_name: customItem.locationName || null,
            distance: (customItem.distance !== undefined && customItem.distance !== null && customItem.distance !== '') ? (Math.round(parseFloat(String(customItem.distance).replace(/[^\d.]/g, ''))) || null) : null,
            description: customItem.description || '',
            time_start: customItem.timeStart || null,
            time_end: customItem.timeEnd || null,
            hotel_id: hotelId,
            quantity: customItem.quantity || 1,
            contracted_price: customItem.contractedPrice || 0,
            contracted_total_price: (customItem.contractedPrice || 0) * (customItem.quantity || 1),
            charged_unit_price: customItem.chargedUnitPrice || 0,
            charged_total_price: (customItem.chargedUnitPrice || 0) * (customItem.quantity || 1),
            updated_at: new Date().toISOString()
        };

        if (isEditing) {
            const { error: updateErr } = await supabaseAdmin
                .from('daily_activities')
                .update(actPayload)
                .eq('id', activityId);
            if (updateErr) throw updateErr;
        } else {
            const { error: insertErr } = await supabaseAdmin
                .from('daily_activities')
                .insert(actPayload);
            if (insertErr) throw insertErr;

            // Link to po_block_daily_activities
            const { error: linkErr } = await supabaseAdmin
                .from('po_block_daily_activities')
                .insert({
                    po_block_id: poBlockId,
                    daily_activity_id: activityId
                });
            if (linkErr) throw linkErr;
        }

        // 3. Update tours planner_data and draft versions
        const finalWrites: PromiseLike<any>[] = [];
        
        const plannerBlock = {
            id: activityId,
            dayNumber: customItem.dayNumber,
            type: customItem.activityType || 'activity',
            name: customItem.title,
            hotelId: hotelId,
            startTime: customItem.timeStart || '00:00',
            endTime: customItem.timeEnd || '00:00',
            bufferMins: 0,
            durationHours: 2,
            internalNotes: customItem.description || '',
            confirmationStatus: 'Pending',
            paymentStatus: 'Pending',
            contractedPrice: customItem.contractedPrice,
            agreedPrice: customItem.chargedUnitPrice,
            quantity: customItem.quantity,
            contractedTotalPrice: (customItem.contractedPrice || 0) * (customItem.quantity || 1),
            locationName: customItem.locationName || '',
            distance: customItem.distance || '',
            isCustomPO: true
        };

        const { data: tourRecord } = await supabaseAdmin
            .from('tours')
            .select('planner_data')
            .eq('id', tourId)
            .single();

        if (tourRecord?.planner_data) {
            const pData = tourRecord.planner_data as any;
            let changed = false;
            if (Array.isArray(pData.itinerary)) {
                if (isEditing) {
                    pData.itinerary = pData.itinerary.map((b: any) => b.id === activityId ? { ...b, ...plannerBlock } : b);
                } else {
                    pData.itinerary.push(plannerBlock);
                }
                changed = true;
            }
            if (changed) {
                finalWrites.push(supabaseAdmin.from('tours').update({ planner_data: pData }).eq('id', tourId));
            }
        }

        const { data: latestDraft } = await supabaseAdmin
            .from('draft_itinerary_versions')
            .select('id, itinerary_data')
            .eq('tour_id', tourId)
            .order('version_number', { ascending: false })
            .limit(1)
            .single();

        if (latestDraft && Array.isArray((latestDraft as any).itinerary_data)) {
            let updatedDraft = [...(latestDraft as any).itinerary_data];
            if (isEditing) {
                updatedDraft = updatedDraft.map((b: any) => b.id === activityId ? { ...b, ...plannerBlock } : b);
            } else {
                updatedDraft.push(plannerBlock);
            }
            finalWrites.push(supabaseAdmin.from('draft_itinerary_versions').update({ itinerary_data: updatedDraft }).eq('id', (latestDraft as any).id));
        }

        if (finalWrites.length > 0) await Promise.all(finalWrites);
        
        return { id: activityId };
    }

    static async deleteDailyActivity(tourId: string, activityId: string) {
        const supabaseAdmin = createAdminClient();

        // 1. Find any purchase_order_items for this activity to see their purchase_order_ids
        const { data: poItems, error: poItemsErr } = await supabaseAdmin
            .from('purchase_order_items')
            .select('purchase_order_id')
            .eq('daily_activity_id', activityId);
        
        if (poItemsErr) {
            console.error("Error fetching purchase order items to delete:", poItemsErr);
        }

        const poIdsToInspect = Array.from(new Set((poItems || []).map(item => item.purchase_order_id)));

        // 2. Delete purchase_order_items
        if (poIdsToInspect.length > 0) {
            const { error: delPoItemsErr } = await supabaseAdmin
                .from('purchase_order_items')
                .delete()
                .eq('daily_activity_id', activityId);
            if (delPoItemsErr) throw delPoItemsErr;

            // Inspect POs to see if they have any items left. If not, delete them.
            for (const poId of poIdsToInspect) {
                const { data: remainingItems } = await supabaseAdmin
                    .from('purchase_order_items')
                    .select('id')
                    .eq('purchase_order_id', poId);
                if (!remainingItems || remainingItems.length === 0) {
                    // Check if there are advance payments against this PO
                    const { data: payments } = await supabaseAdmin
                        .from('supplier_payments')
                        .select('id')
                        .eq('purchase_order_id', poId);
                    if (!payments || payments.length === 0) {
                        await supabaseAdmin.from('purchase_orders').delete().eq('id', poId);
                    } else {
                        // If it has payments, cancel it instead of deleting
                        await supabaseAdmin.from('purchase_orders').update({ status: 'Cancelled', internal_notes: 'All items deleted.' }).eq('id', poId);
                    }
                }
            }
        }

        // 3. Delete from po_block_daily_activities
        await supabaseAdmin.from('po_block_daily_activities').delete().eq('daily_activity_id', activityId);

        // 4. Delete from daily_activities
        const { error: deleteActErr } = await supabaseAdmin
            .from('daily_activities')
            .delete()
            .eq('id', activityId);
        if (deleteActErr) throw deleteActErr;

        // 5. Update tours planner_data
        const { data: tourRecord } = await supabaseAdmin
            .from('tours')
            .select('planner_data')
            .eq('id', tourId)
            .single();

        const finalWrites: PromiseLike<any>[] = [];

        if (tourRecord?.planner_data) {
            const pData = tourRecord.planner_data as any;
            let changed = false;
            if (Array.isArray(pData.itinerary)) {
                const prevLength = pData.itinerary.length;
                pData.itinerary = pData.itinerary.filter((b: any) => b.id !== activityId);
                if (pData.itinerary.length !== prevLength) changed = true;
            }
            if (Array.isArray(pData.activities)) {
                const prevLength = pData.activities.length;
                pData.activities = pData.activities.filter((act: any) => act.id !== activityId);
                if (pData.activities.length !== prevLength) changed = true;
            }
            if (changed) {
                finalWrites.push(supabaseAdmin.from('tours').update({ planner_data: pData }).eq('id', tourId));
            }
        }

        // 6. Update latest draft
        const { data: latestDraft } = await supabaseAdmin
            .from('draft_itinerary_versions')
            .select('id, itinerary_data')
            .eq('tour_id', tourId)
            .order('version_number', { ascending: false })
            .limit(1)
            .single();

        if (latestDraft && Array.isArray((latestDraft as any).itinerary_data)) {
            const prevLength = (latestDraft as any).itinerary_data.length;
            const updatedDraft = (latestDraft as any).itinerary_data.filter((b: any) => b.id !== activityId);
            if (updatedDraft.length !== prevLength) {
                finalWrites.push(supabaseAdmin.from('draft_itinerary_versions').update({ itinerary_data: updatedDraft }).eq('id', (latestDraft as any).id));
            }
        }

        if (finalWrites.length > 0) await Promise.all(finalWrites);
    }

    static async handlePOChangesForAssignmentUpdate(
        supabaseAdmin: any,
        tourId: string,
        poBlockIds: string[],
        oldName: string,
        newName: string,
        newVendorId: string,
        newVendorDetails: {
            name: string;
            address?: string;
            phone?: string;
            email?: string;
        },
        vendorType: 'hotel' | 'restaurant' | 'vendor' | 'transport_provider' | 'tour_guide' | 'driver'
    ) {
        const { data: purchaseOrders } = await supabaseAdmin
            .from('purchase_orders')
            .select(`
                *,
                items:purchase_order_items(*),
                advance_payments:supplier_payments(*)
            `)
            .eq('tour_id', tourId)
            .in('po_block_id', poBlockIds)
            .neq('status', 'Cancelled');

        const finalWrites: PromiseLike<any>[] = [];

        for (const po of purchaseOrders || []) {
            // Skip if the vendor on this PO is already the target vendor (e.g. room-only edit)
            const currentVendorId =
                vendorType === 'hotel' ? po.hotel_id :
                vendorType === 'restaurant' ? po.restaurant_id :
                vendorType === 'vendor' ? po.activity_vendor_id :
                vendorType === 'transport_provider' ? po.transport_provider_id :
                vendorType === 'tour_guide' ? po.guide_id :
                vendorType === 'driver' ? po.driver_id : null;
            if (currentVendorId && currentVendorId === newVendorId) {
                continue;
            }

            const hasPayments = (po.advance_paid && po.advance_paid > 0) || 
                                (po.advance_payments && po.advance_payments.length > 0);

            if (hasPayments) {
                // ACCOUNTING GUARD: Never silently auto-cancel a paid PO or unfinalize its block.
                // A paid PO must remain Accepted and be handled via Amend PO (Change Order) or
                // explicit cancellation with refund/credit note tracking in Finance Controlling.
                throw new Error(
                    `Cannot replace ${vendorType} on paid PO ${po.po_number} (${po.vendor_name}). ` +
                    `Payments are already recorded against this PO. Leave this PO active and use ` +
                    `"Amend PO (Change Order)" or process a refund/credit note in Finance Controlling.`
                );
            } else {
                // Update the PO directly
                const poUpdates: any = {
                    vendor_name: newName,
                    vendor_address: newVendorDetails.address || po.vendor_address || '',
                    vendor_phone: newVendorDetails.phone || po.vendor_phone || '',
                    vendor_email: newVendorDetails.email || po.vendor_email || '',
                    updated_at: new Date().toISOString()
                };

                if (vendorType === 'hotel') poUpdates.hotel_id = newVendorId;
                else if (vendorType === 'restaurant') poUpdates.restaurant_id = newVendorId;
                else if (vendorType === 'vendor') poUpdates.activity_vendor_id = newVendorId;
                else if (vendorType === 'transport_provider') poUpdates.transport_provider_id = newVendorId;
                else if (vendorType === 'tour_guide') poUpdates.guide_id = newVendorId;
                else if (vendorType === 'driver') poUpdates.driver_id = newVendorId;

                // Replace old name references in notes
                if (po.vendor_notes && oldName) {
                    poUpdates.vendor_notes = po.vendor_notes.replace(new RegExp(oldName, 'gi'), newName);
                }
                if (po.internal_notes) {
                    if (oldName) {
                        poUpdates.internal_notes = po.internal_notes.replace(new RegExp(oldName, 'gi'), newName);
                    }
                } else {
                    poUpdates.internal_notes = `Changed ${vendorType} from ${oldName} to ${newName}.`;
                }

                // Update PO items
                const poItems = po.items || [];
                let newSubtotal = 0;
                for (const item of poItems) {
                    let updatedDesc = item.description || '';
                    if (oldName) {
                        updatedDesc = updatedDesc.replace(new RegExp(oldName, 'gi'), newName);
                    }
                    
                    let itemUpdates: any = {
                        description: updatedDesc
                    };

                    if (item.daily_activity_id) {
                        const { data: updatedAct } = await supabaseAdmin
                            .from('daily_activities')
                            .select('contracted_price, contracted_total_price, quantity')
                            .eq('id', item.daily_activity_id)
                            .single();

                        if (updatedAct) {
                            itemUpdates.unit_price = updatedAct.contracted_price || 0;
                            itemUpdates.total_price = updatedAct.contracted_total_price || 0;
                            itemUpdates.quantity = updatedAct.quantity || 1;
                            newSubtotal += itemUpdates.total_price;
                        } else {
                            newSubtotal += item.total_price || 0;
                        }
                    } else {
                        newSubtotal += item.total_price || 0;
                    }

                    finalWrites.push(
                        supabaseAdmin
                            .from('purchase_order_items')
                            .update(itemUpdates)
                            .eq('id', item.id)
                    );
                }

                poUpdates.subtotal = newSubtotal;
                poUpdates.total_amount = newSubtotal + (po.tax || 0) - (po.discount || 0);
                poUpdates.balance_payable = poUpdates.total_amount;

                finalWrites.push(
                    supabaseAdmin
                        .from('purchase_orders')
                        .update(poUpdates)
                        .eq('id', po.id)
                );
            }
        }

        if (finalWrites.length > 0) {
            await Promise.all(finalWrites);
        }
    }

    /**
     * Splits a legacy combined hotel `daily_activities` row (containing multiple room types
     * such as 1 Single + 1 Double on the same day) into separate `daily_activities` rows —
     * one per room type — linked to the same PO block(s) so each room type can have its own
     * negotiated contracted rate and appear as a separate PO line item.
     */
    static async splitCombinedHotelStay(
        tourId: string,
        stayId: string
    ): Promise<{ split: boolean; createdIds: string[] }> {
        const supabaseAdmin = createAdminClient();

        const [stayRes, mappingsRes, tourRes] = await Promise.all([
            supabaseAdmin
                .from('daily_activities')
                .select('*, tour_itineraries(day_number, date)')
                .eq('id', stayId)
                .single(),
            supabaseAdmin
                .from('po_block_daily_activities')
                .select('po_block_id')
                .eq('daily_activity_id', stayId),
            supabaseAdmin
                .from('tours')
                .select('planner_data')
                .eq('id', tourId)
                .single()
        ]);

        if (stayRes.error || !stayRes.data) {
            throw new Error(`Hotel stay record not found: ${stayRes.error?.message || stayId}`);
        }

        const stay: any = stayRes.data;
        const dayNum = Number(stay.tour_itineraries?.day_number || 0);
        const poBlockIds = (mappingsRes.data || []).map((m: any) => m.po_block_id).filter(Boolean);

        const roomSpecs: Array<{
            key: 'single_room' | 'double_room' | 'twin_room' | 'triple_room' | 'family_room';
            label: 'Single' | 'Double' | 'Twin' | 'Triple' | 'Family';
            count: number;
            roomId: string | null;
        }> = (
            [
                { key: 'single_room', label: 'Single' },
                { key: 'double_room', label: 'Double' },
                { key: 'twin_room', label: 'Twin' },
                { key: 'triple_room', label: 'Triple' },
                { key: 'family_room', label: 'Family' }
            ] as const
        )
            .map((spec) => ({
                ...spec,
                count: Number(stay[`${spec.key}_count`] || 0),
                roomId: stay[`${spec.key}_id`] || stay.hotel_room_id || null
            }))
            .filter((spec) => spec.count > 0);

        if (roomSpecs.length <= 1) {
            return { split: false, createdIds: [] };
        }

        const pData: any = tourRes.data?.planner_data ? JSON.parse(JSON.stringify(tourRes.data.planner_data)) : null;
        const acc = pData?.accommodations?.find((a: any) => Number(a.nightIndex) === dayNum);
        const selectedRooms: any[] = Array.isArray(acc?.selectedRooms) ? acc.selectedRooms : [];

        // Strip joined relation field before cloning for insert
        const { tour_itineraries: _omitItin, ...baseColumns } = stay;
        const baseTitle = String(stay.title || 'Overnight Stay').replace(/\s*\((Single|Double|Twin|Triple|Family)\)\s*$/i, '');

        const newRowsToInsert: any[] = [];
        const newMappingsToInsert: Array<{ po_block_id: string; daily_activity_id: string }> = [];
        const createdIds: string[] = [];

        for (let idx = 0; idx < roomSpecs.length; idx++) {
            const spec = roomSpecs[idx];
            const matchedSelRoom = selectedRooms.find((r: any) =>
                String(r.reqId || '').split('-')[0].toLowerCase() === spec.label.toLowerCase()
            );

            const roomQty = spec.count;
            const roomId = matchedSelRoom?.roomId || spec.roomId || null;

            // Charged rate: strictly from AI Builder selectedRooms[].pricePerNight or existing charged_unit_price
            const chargedUnit =
                matchedSelRoom && matchedSelRoom.pricePerNight !== undefined && matchedSelRoom.pricePerNight !== null
                    ? Number(matchedSelRoom.pricePerNight)
                    : (stay.charged_unit_price !== undefined && stay.charged_unit_price !== null
                        ? Number(stay.charged_unit_price)
                        : null);
            const chargedTotal = chargedUnit !== null ? chargedUnit * roomQty : null;

            // Contracted rate: strictly from explicitly negotiated per-room rate; never derived from charged
            const hasNegotiatedRoomRate =
                matchedSelRoom?.contractedNegotiated === true &&
                matchedSelRoom?.contractedPrice !== undefined &&
                matchedSelRoom?.contractedPrice !== null;
            const contractedUnit = hasNegotiatedRoomRate ? Number(matchedSelRoom.contractedPrice) : null;
            const contractedTotal = contractedUnit !== null ? contractedUnit * roomQty : null;

            const roomCols: any = {
                title: `${baseTitle} (${spec.label})`,
                hotel_room_id: roomId,
                quantity: roomQty,
                meal_plan: matchedSelRoom?.mealPlan || stay.meal_plan || null,
                single_room_id: spec.key === 'single_room' ? roomId : null,
                single_room_count: spec.key === 'single_room' ? roomQty : null,
                double_room_id: spec.key === 'double_room' ? roomId : null,
                double_room_count: spec.key === 'double_room' ? roomQty : null,
                twin_room_id: spec.key === 'twin_room' ? roomId : null,
                twin_room_count: spec.key === 'twin_room' ? roomQty : null,
                triple_room_id: spec.key === 'triple_room' ? roomId : null,
                triple_room_count: spec.key === 'triple_room' ? roomQty : null,
                family_room_id: spec.key === 'family_room' ? roomId : null,
                family_room_count: spec.key === 'family_room' ? roomQty : null,
                charged_unit_price: chargedUnit,
                charged_total_price: chargedTotal,
                contracted_price: contractedUnit,
                contracted_total_price: contractedTotal,
                contracted_fx_rate: null,
                contracted_unit_price_lkr: null,
                contracted_total_price_lkr: null
            };

            if (idx === 0) {
                const { error: updErr } = await supabaseAdmin
                    .from('daily_activities')
                    .update(roomCols)
                    .eq('id', stayId);
                if (updErr) throw new Error(`Failed updating primary split room row: ${updErr.message}`);
                if (matchedSelRoom) matchedSelRoom.dailyActivityId = stayId;
            } else {
                const newId = crypto.randomUUID();
                createdIds.push(newId);
                newRowsToInsert.push({
                    ...baseColumns,
                    ...roomCols,
                    id: newId,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString()
                });
                poBlockIds.forEach((poBlockId: string) => {
                    newMappingsToInsert.push({
                        po_block_id: poBlockId,
                        daily_activity_id: newId
                    });
                });
                if (matchedSelRoom) matchedSelRoom.dailyActivityId = newId;
            }
        }

        if (newRowsToInsert.length > 0) {
            const { error: insErr } = await supabaseAdmin
                .from('daily_activities')
                .insert(newRowsToInsert);
            if (insErr) throw new Error(`Failed inserting split room rows: ${insErr.message}`);
        }

        if (newMappingsToInsert.length > 0) {
            const { error: mapErr } = await supabaseAdmin
                .from('po_block_daily_activities')
                .insert(newMappingsToInsert);
            if (mapErr) throw new Error(`Failed linking split room rows to PO block: ${mapErr.message}`);
        }

        if (pData && acc) {
            // Clear day-level custom contracted overrides since rooms are now negotiated individually
            delete acc.customContractedUnitPrice;
            delete acc.customContractedTotalPrice;
            await supabaseAdmin
                .from('tours')
                .update({ planner_data: pData })
                .eq('id', tourId);
        }

        return { split: true, createdIds };
    }
}


