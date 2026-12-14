import { createAdminClient } from '@/utils/supabase/admin';
import { CreateVendorBookingDTO, UpdateBookingStatusDTO } from '../dtos/vendor-booking.dto';
import { VendorBooking } from '../types/vendor-booking.type';
import { FinanceService } from './finance.service';
import { PoNumberService } from './po-number.service';

export class VendorBookingService {
    /**
     * Creates a service booking request directly as a Draft Purchase Order with high-fidelity items.
     */
    static async createBookingRequest(dto: CreateVendorBookingDTO): Promise<VendorBooking> {
        const supabase = createAdminClient();
        const { daily_activity_ids, ...bookingData } = dto;

        // 1. Fetch vendor contact info from master tables to populate PO header
        let vendorAddress = '';
        let vendorPhone = '';
        let vendorEmail = '';

        try {
            if (bookingData.vendor_type === 'hotel') {
                const { data: v } = await supabase.from('hotels').select('location_address, reservation_agent_contact, reservation_email').eq('id', bookingData.vendor_id).single();
                if (v) {
                    vendorAddress = v.location_address || '';
                    vendorPhone = v.reservation_agent_contact || '';
                    vendorEmail = v.reservation_email || '';
                }
            } else if (bookingData.vendor_type === 'vendor') {
                const { data: v } = await supabase.from('vendors').select('address, phone, email').eq('id', bookingData.vendor_id).single();
                if (v) {
                    vendorAddress = v.address || '';
                    vendorPhone = v.phone || '';
                    vendorEmail = v.email || '';
                }
            } else if (bookingData.vendor_type === 'transport_provider') {
                const { data: v } = await supabase.from('transport_providers').select('address, phone, email').eq('id', bookingData.vendor_id).single();
                if (v) {
                    vendorAddress = v.address || '';
                    vendorPhone = v.phone || '';
                    vendorEmail = v.email || '';
                }
            } else if (bookingData.vendor_type === 'tour_guide') {
                const { data: v } = await supabase.from('tour_guides').select('phone').eq('id', bookingData.vendor_id).single();
                if (v) {
                    vendorPhone = v.phone || '';
                }
            } else if (bookingData.vendor_type === 'driver') {
                const { data: v } = await supabase.from('drivers').select('phone').eq('id', bookingData.vendor_id).single();
                if (v) {
                    vendorPhone = v.phone || '';
                }
            } else if (bookingData.vendor_type === 'restaurant') {
                const { data: v } = await supabase.from('restaurants').select('address, contact_number, email').eq('id', bookingData.vendor_id).single();
                if (v) {
                    vendorAddress = v.address || '';
                    vendorPhone = v.contact_number || '';
                    vendorEmail = v.email || '';
                }
            }
        } catch (err) {
            console.error("Failed to load vendor details for PO creation:", err);
        }

        // 2. Retrieve linked daily activities to create PO items
        const poItems: any[] = [];
        let calculatedSubtotal = 0;

        if (daily_activity_ids && daily_activity_ids.length > 0) {
            const isTransport = (bookingData.vendor_type as string) === 'transport_provider' || (bookingData.vendor_type as string) === 'transport';

            let { data: activities, error: actErr } = await supabase
                .from('daily_activities')
                .select('*, tour_itineraries(date, day_number)')
                .in('id', daily_activity_ids);

            if (actErr) throw actErr;

            if (isTransport && (!activities || activities.length === 0)) {
                // If daily_activity_ids were synthesized IDs from poBlocks, fetch tour travel activities
                const { data: tourActs } = await supabase
                    .from('daily_activities')
                    .select('*, tour_itineraries(date, day_number)')
                    .eq('tour_id', bookingData.tour_id)
                    .eq('activity_type', 'travel');
                if (tourActs && tourActs.length > 0) {
                    activities = tourActs;
                }
            }

            if (activities && activities.length > 0) {

                if (isTransport) {
                    // ── TRANSPORT PATH ───────────────────────────────────────────────────
                    // Group all travel legs by their service date → one PO item per day.

                    // Fetch vehicle assignments for this transport provider to accurately get vehicle contracted per day rates
                    const { data: transItin } = await supabase
                        .from('tour_itinerary_transports')
                        .select('*, tour_itineraries(day_number)')
                        .eq('tour_id', bookingData.tour_id)
                        .eq('transport_provider_id', bookingData.vendor_id);
                    const providerVehIds = new Set((transItin || []).map((t: any) => t.vehicle_id).filter(Boolean));
                    const { data: vehItin } = await supabase
                        .from('tour_itinerary_vehicles')
                        .select('*, tour_itineraries(day_number, date)')
                        .eq('tour_id', bookingData.tour_id);

                    // Group legs by service date
                    const dayGroups = new Map<string, typeof activities>();
                    for (const act of activities) {
                        const itin = (act as any).tour_itineraries;
                        const dateKey = act.service_date
                            ? new Date(act.service_date).toISOString().split('T')[0]
                            : itin?.date
                                ? new Date(itin.date).toISOString().split('T')[0]
                                : 'unknown';
                        if (!dayGroups.has(dateKey)) dayGroups.set(dateKey, []);
                        dayGroups.get(dateKey)!.push(act);
                    }

                    // Sort each day group by itinerary day_number for correct description order
                    for (const [, legs] of dayGroups) {
                        legs.sort((a: any, b: any) => {
                            const dA = a.tour_itineraries?.day_number || 0;
                            const dB = b.tour_itineraries?.day_number || 0;
                            return dA - dB;
                        });
                    }

                    for (const [dateKey, legs] of dayGroups) {
                        const firstLeg = legs[0] as any;
                        const itin = firstLeg.tour_itineraries;
                        const dayNum = itin?.day_number || firstLeg.day_number || null;

                        // Parse total distance correctly from distance strings (e.g. "120 km")
                        const totalKmForDay = legs.reduce((sum: number, t: any) => sum + (parseFloat(String(t.distance || '').replace(/[^\d.]/g, '')) || 0), 0);

                        const isStayDay = totalKmForDay === 0 || legs.some((l: any) => 
                            (l.title || '').toLowerCase().includes('driver and vehicle stays') || 
                            (l.title || '').toLowerCase().includes('vehicle and driver stays')
                        );
                        const fromLocation = firstLeg.pickup_location || firstLeg.location_name || firstLeg.title || 'Origin';
                        const lastLeg = legs[legs.length - 1] as any;
                        const toLocation = lastLeg.dropoff_location || lastLeg.destination_location || lastLeg.location_name || lastLeg.title || 'Destination';
                        
                        const routeStr = isStayDay ? 'Vehicle and Driver Stays' : `${fromLocation} → ${toLocation}`;
                        const description = dayNum
                            ? `Day ${dayNum} Transport – ${routeStr}`
                            : `Transport – ${routeStr}`;

                        const dayVehs = (vehItin || []).filter((v: any) => 
                            (v.tour_itineraries?.day_number === dayNum || Number(v.day_number) === Number(dayNum)) && 
                            (providerVehIds.size === 0 || providerVehIds.has(v.vehicle_id))
                        );
                        const vRate = dayVehs.reduce((s: number, v: any) => s + Number(v.contracted_per_day_rate || 0), 0);
                        let dayTotalPrice = vRate || legs.reduce((sum: number, a: any) => sum + (Number(a.contracted_total_price) || 0), 0);

                        const fxRate = legs.find((a: any) => a.contracted_fx_rate != null && Number(a.contracted_fx_rate) > 0)?.contracted_fx_rate ?? null;
                        const effectiveLkr = (fxRate != null && dayTotalPrice > 0)
                            ? Math.round(dayTotalPrice * Number(fxRate) * 100) / 100
                            : null;

                        calculatedSubtotal += dayTotalPrice;

                        const poItemId = crypto.randomUUID();
                        poItems.push({
                            id: poItemId,
                            daily_activity_id: firstLeg.id,
                            description,
                            service_date: dateKey !== 'unknown' ? dateKey : null,
                            quantity: 1,
                            unit_price: dayTotalPrice,
                            day_number: dayNum,
                            fx_rate: fxRate,
                            unit_price_lkr: effectiveLkr,
                            total_price_lkr: effectiveLkr,
                        });
                    }

                    // Include any stay/leisure days that have a contracted vehicle in tour_itinerary_vehicles
                    // even when no daily_activities(activity_type='travel') row exists for that day
                    const coveredDayNums = new Set(
                        poItems.map((it) => Number(it.day_number)).filter((n) => Number.isFinite(n) && n > 0)
                    );
                    const defaultFxRate =
                        poItems.find((it) => it.fx_rate != null && Number(it.fx_rate) > 0)?.fx_rate ?? null;

                    const extraVehByDay = new Map<number, { rate: number; date: string | null }>();
                    for (const v of vehItin || []) {
                        if (providerVehIds.size > 0 && !providerVehIds.has(v.vehicle_id)) continue;
                        const dNum = Number((v as any).tour_itineraries?.day_number || v.day_number || 0);
                        if (!dNum || coveredDayNums.has(dNum)) continue;
                        const r = Number(v.contracted_per_day_rate || 0);
                        if (r <= 0) continue;
                        const dDate = (v as any).tour_itineraries?.date
                            ? new Date((v as any).tour_itineraries.date).toISOString().split('T')[0]
                            : null;
                        const prev = extraVehByDay.get(dNum);
                        extraVehByDay.set(dNum, {
                            rate: (prev?.rate || 0) + r,
                            date: prev?.date || dDate,
                        });
                    }

                    for (const [dNum, info] of Array.from(extraVehByDay.entries()).sort((a, b) => a[0] - b[0])) {
                        const dayTotalPrice = Math.round(info.rate * 100) / 100;
                        const effectiveLkr =
                            defaultFxRate != null && dayTotalPrice > 0
                                ? Math.round(dayTotalPrice * Number(defaultFxRate) * 100) / 100
                                : null;
                        calculatedSubtotal += dayTotalPrice;
                        poItems.push({
                            id: crypto.randomUUID(),
                            daily_activity_id: null,
                            description: `Day ${dNum} Transport – Vehicle and Driver Stays`,
                            service_date: info.date,
                            quantity: 1,
                            unit_price: dayTotalPrice,
                            day_number: dNum,
                            fx_rate: defaultFxRate,
                            unit_price_lkr: effectiveLkr,
                            total_price_lkr: effectiveLkr,
                        });
                    }

                    poItems.sort((a, b) => Number(a.day_number || 0) - Number(b.day_number || 0));

                    // Fallback to agreed_price if daily_activities subtotal evaluated to 0
                    if (calculatedSubtotal === 0 && Number(bookingData.agreed_price) > 0) {
                        calculatedSubtotal = Number(bookingData.agreed_price);
                    }

                } else if (bookingData.vendor_type === 'driver') {
                    // ── DRIVER PATH: Fetch daily driver records from tour_itinerary_drivers ──
                    const { data: driverRows, error: dErr } = await supabase
                        .from('tour_itinerary_drivers')
                        .select('*, tour_itineraries(day_number, date)')
                        .eq('tour_id', bookingData.tour_id)
                        .eq('driver_id', bookingData.vendor_id);

                    if (dErr) {
                        console.error('Error fetching driver rows from tour_itinerary_drivers:', dErr);
                    }

                    const rows = driverRows || [];

                    if (rows.length === 0) {
                        // Fallback if no tour_itinerary_drivers rows exist yet
                        activities.forEach((act) => {
                            const itin = (act as any).tour_itineraries;
                            const dateVal = itin?.date || act.service_date || null;
                            const dayNum = itin?.day_number || act.day_number || null;
                            const unitPrice = Number(act.contracted_price ?? 0);
                            const totalPrice = (act.contracted_total_price !== undefined && act.contracted_total_price !== null)
                                ? Number(act.contracted_total_price)
                                : unitPrice;
                            calculatedSubtotal += totalPrice;
                            poItems.push({
                                id: crypto.randomUUID(),
                                daily_activity_id: act.id,
                                description: `Driver Fee - ${act.title || 'Driver Service'}`,
                                service_date: dateVal,
                                quantity: 1,
                                unit_price: unitPrice,
                                total_price: totalPrice,
                                day_number: dayNum,
                            });
                        });
                    } else {
                        // Sort rows by day_number
                        rows.sort((a: any, b: any) => (a.tour_itineraries?.day_number || 0) - (b.tour_itineraries?.day_number || 0));

                        for (const row of rows) {
                            const itin = row.tour_itineraries;
                            const dayNum = itin?.day_number || 1;
                            const dateVal = itin?.date ? new Date(itin.date).toISOString().split('T')[0] : null;

                            const contractedRate = (row.contracted_per_day_rate !== undefined && row.contracted_per_day_rate !== null)
                                ? Number(row.contracted_per_day_rate)
                                : Number(row.per_day_rate ?? 0);
                            const contractedAcc = Number(row.contracted_accommodation_cost ?? 0);
                            const contractedMeal = Number(row.contracted_meal_cost ?? 0);
                            const contractedOther = Number(row.contracted_other_allowance ?? 0);

                            const dayTotal = contractedRate;
                            calculatedSubtotal += dayTotal;

                            poItems.push({
                                id: crypto.randomUUID(),
                                description: `Day ${dayNum} Driver Services (Rate: $${contractedRate})`,
                                service_date: dateVal,
                                quantity: 1,
                                unit_price: dayTotal,
                                total_price: dayTotal,
                                day_number: dayNum,
                                service_details: {
                                    per_day_rate: contractedRate,
                                    accommodation_cost: contractedAcc,
                                    meal_cost: contractedMeal,
                                    other_allowance: contractedOther
                                }
                            });
                        }
                    }

                    // Fallback to agreed_price if driver subtotal evaluated to 0
                    if (calculatedSubtotal === 0 && Number(bookingData.agreed_price) > 0) {
                        calculatedSubtotal = Number(bookingData.agreed_price);
                    }
                } else {
                    // ── NON-TRANSPORT PATH (hotel / restaurant / vendor / guide) ──
                    activities.forEach((act) => {
                        const itin = (act as any).tour_itineraries;
                        const checkInDate = itin?.date || act.created_at ? new Date(itin?.date || act.created_at).toISOString().split('T')[0] : null;
                        const dayNum = itin?.day_number || act.day_number || act.dayNumber || null;

                        let checkOutDate: string | null = null;
                        if (checkInDate) {
                            const checkIn = new Date(checkInDate);
                            const checkOut = new Date(checkIn);
                            checkOut.setDate(checkOut.getDate() + 1);
                            checkOutDate = checkOut.toISOString().split('T')[0];
                        }

                        // Check if negotiated price/quantity columns are missing or empty
                        if (
                            act.quantity === null || act.quantity === undefined ||
                            act.contracted_price === null || act.contracted_price === undefined ||
                            act.contracted_total_price === null || act.contracted_total_price === undefined
                        ) {
                            throw new Error(`Missing negotiated price/quantity for activity "${act.title || 'Service Booking'}". Every service must have quantity, contracted unit price, and contracted total price set.`);
                        }

                        const qty = Number(act.quantity);
                        const unitPrice = Number(act.contracted_price);
                        const totalPrice = Number(act.contracted_total_price);

                        calculatedSubtotal += totalPrice;

                        const service_details: Record<string, any> = {};
                        if (bookingData.vendor_type === 'hotel') {
                            service_details.check_in_date = checkInDate || undefined;
                            service_details.check_out_date = checkOutDate || undefined;
                            service_details.room_type = act.room_type || 'Accommodation';
                            service_details.meal_plan = act.meal_plan || undefined;
                            service_details.number_of_nights = 1;
                        } else if (bookingData.vendor_type === 'restaurant') {
                            service_details.meal_type = act.meal_plan || undefined;
                            service_details.number_of_guests = act.total_heads || act.adults || undefined;
                            service_details.dining_time_start = act.time_start || undefined;
                            service_details.dining_time_end = act.time_end || undefined;
                        }

                        poItems.push({
                            id: crypto.randomUUID(),
                            daily_activity_id: act.id,
                            description: `${bookingData.vendor_name} - ${act.title || 'Accommodation'}`,
                            service_date: checkInDate,
                            quantity: qty,
                            unit_price: unitPrice,
                            total_price: totalPrice,
                            fx_rate: act.contracted_fx_rate ?? null,
                            unit_price_lkr: act.contracted_unit_price_lkr ?? null,
                            total_price_lkr: act.contracted_total_price_lkr ?? null,
                            day_number: dayNum,
                            special_notes: act.isCustomPO ? 'Custom PO Service item' : undefined,
                            service_details
                        });
                    });
                }
            }
        }

        // If calculatedSubtotal is still 0 (e.g. custom PO items), use agreed_price if set
        if (calculatedSubtotal === 0 && Number(bookingData.agreed_price) > 0) {
            calculatedSubtotal = Number(bookingData.agreed_price);
        }

        const discount = bookingData.discount || 0;
        const tax = bookingData.tax || 0;
        const totalAmount = calculatedSubtotal + tax - discount;

        // 3. Generate and save the PO
        let resolvedPoBlockId = bookingData.po_block_id || null;
        if (resolvedPoBlockId) {
            try {
                const { data: blockExists } = await supabase
                    .from('po_blocks')
                    .select('id')
                    .eq('id', resolvedPoBlockId)
                    .maybeSingle();
                if (!blockExists) {
                    resolvedPoBlockId = null;
                }
            } catch (err) {
                console.error("Error verifying po_block_id existence:", err);
                resolvedPoBlockId = null;
            }
        }
        if (!resolvedPoBlockId) {
            if (bookingData.quotation_request_id) {
                try {
                    const { data: rfq } = await supabase
                        .from('tour_rfq_emails')
                        .select('po_block_id')
                        .eq('id', bookingData.quotation_request_id)
                        .maybeSingle();
                    if (rfq?.po_block_id) {
                        resolvedPoBlockId = rfq.po_block_id;
                    }
                } catch (err) {
                    console.error("Failed to resolve po_block_id from quotation_request_id:", err);
                }
            }
            if (!resolvedPoBlockId && daily_activity_ids && daily_activity_ids.length > 0) {
                try {
                    const { data: mapping } = await supabase
                        .from('po_block_daily_activities')
                        .select('po_block_id')
                        .in('daily_activity_id', daily_activity_ids)
                        .limit(1)
                        .maybeSingle();
                    if (mapping?.po_block_id) {
                        resolvedPoBlockId = mapping.po_block_id;
                    }
                } catch (err) {
                    console.error("Failed to resolve po_block_id from daily_activities:", err);
                }
            }
        }

        let poNumber = bookingData.po_number || await PoNumberService.getNextPoNumber(bookingData.vendor_type);
        let poRecordId = crypto.randomUUID();

        // po_number is unique. A retry (e.g. after a failed email send) reuses the number:
        // re-use the same tour's unsent Draft PO, otherwise issue a fresh unique number.
        const { data: existingPo } = await supabase
            .from('purchase_orders')
            .select('id, tour_id, status')
            .eq('po_number', poNumber)
            .maybeSingle();
        if (existingPo) {
            if (existingPo.tour_id === bookingData.tour_id && existingPo.status === 'Draft') {
                poRecordId = existingPo.id;
            } else {
                poNumber = await PoNumberService.getNextPoNumber(bookingData.vendor_type);
            }
        }

        const poPayload: any = {
            id: poRecordId,
            tour_id: bookingData.tour_id,
            po_number: poNumber,
            po_date: new Date().toISOString().split('T')[0],
            vendor_type: bookingData.vendor_type === 'transport_provider' ? 'transport' : (bookingData.vendor_type === 'tour_guide' ? 'guide' : bookingData.vendor_type),
            vendor_name: bookingData.vendor_name,
            vendor_address: vendorAddress || undefined,
            vendor_phone: vendorPhone || undefined,
            vendor_email: vendorEmail || undefined,
            currency: bookingData.currency || 'USD',
            status: 'Draft',
            subtotal: calculatedSubtotal,
            total_amount: totalAmount,
            discount: discount,
            tax: tax,
            advance_paid: 0,
            balance_payable: totalAmount,
            cancellation_policy: bookingData.cancellation_policy || undefined,
            vendor_notes: bookingData.notes || undefined,
            daily_activity_vendor_id: bookingData.quotation_request_id || null,
            po_block_id: resolvedPoBlockId
        };

        if (bookingData.vendor_type === 'hotel') poPayload.hotel_id = bookingData.vendor_id;
        else if (bookingData.vendor_type === 'vendor') poPayload.activity_vendor_id = bookingData.vendor_id;
        else if (bookingData.vendor_type === 'transport_provider') poPayload.transport_provider_id = bookingData.vendor_id;
        else if (bookingData.vendor_type === 'tour_guide') poPayload.guide_id = bookingData.vendor_id;
        else if (bookingData.vendor_type === 'driver') poPayload.driver_id = bookingData.vendor_id;
        else if (bookingData.vendor_type === 'restaurant') poPayload.restaurant_id = bookingData.vendor_id;

        const savedPOId = await FinanceService.savePurchaseOrder(poPayload, poItems);

        // 4. Update the tour_rfq_emails status if this was initiated from a quote
        if (bookingData.quotation_request_id) {
            await supabase
                .from('tour_rfq_emails')
                .update({ status: 'Selected', selected_vendor: true })
                .eq('id', bookingData.quotation_request_id);
        }

        // 5. Finalize the block in the database so it freezes and is preserved on reload
        if (resolvedPoBlockId) {
            try {
                await supabase
                    .from('po_blocks')
                    .update({ has_finalized: true, updated_at: new Date().toISOString() })
                    .eq('id', resolvedPoBlockId);
            } catch (err) {
                console.error("Failed to finalize PO block on booking creation:", err);
            }
        }

        return {
            id: savedPOId,
            purchase_order_id: savedPOId,
            tour_id: bookingData.tour_id,
            quotation_request_id: bookingData.quotation_request_id || null,
            vendor_type: bookingData.vendor_type,
            vendor_id: bookingData.vendor_id,
            vendor_name: bookingData.vendor_name,
            agreed_price: totalAmount,
            currency: bookingData.currency || 'USD',
            cancellation_policy: bookingData.cancellation_policy || null,
            notes: bookingData.notes || null,
            status: 'Pending',
            daily_activity_ids: daily_activity_ids
        } as any;
    }

    /**
     * Fetches all purchase orders and constructs them as operational bookings for compatibility.
     */
    static async getBookingsForTour(tourId: string) {
        const supabase = createAdminClient();

        const { data, error } = await supabase
            .from('purchase_orders')
            .select(`
                *,
                items:purchase_order_items(
                    id,
                    daily_activity_id
                )
            `)
            .eq('tour_id', tourId)
            .order('created_at', { ascending: false });

        if (error) throw error;

        return (data || []).map((po: any) => {
            let bookingStatus = 'Pending';
            if (po.status === 'Accepted' || po.status === 'Completed') {
                bookingStatus = 'Went Ahead';
            } else if (po.status === 'Sent') {
                bookingStatus = 'Confirmed';
            } else if (po.status === 'Cancelled') {
                bookingStatus = 'Cancelled';
            }

            let vType = po.vendor_type;
            if (vType === 'transport') vType = 'transport_provider';
            else if (vType === 'guide') vType = 'tour_guide';

            const vendorId = po.hotel_id || po.activity_vendor_id || po.transport_provider_id || po.guide_id || po.driver_id || po.restaurant_id || '';

            const itemActivityIds = (po.items || [])
                .map((item: any) => item.daily_activity_id)
                .filter((id: any) => !!id);
            const allActivityIds = [...new Set(itemActivityIds)];


            return {
                id: po.id,
                purchase_order_id: po.id,
                tour_id: po.tour_id,
                quotation_request_id: po.daily_activity_vendor_id || po.quotation_request_id || null,
                vendor_type: vType,
                vendor_id: vendorId,
                vendor_name: po.vendor_name,
                agreed_price: po.total_amount,
                currency: po.currency,
                cancellation_policy: po.cancellation_policy || null,
                notes: po.vendor_notes || po.internal_notes || null,
                status: bookingStatus,
                daily_activity_ids: allActivityIds
            };
        });
    }

    /**
     * Updates booking (PO) status.
     */
    static async updateBookingStatus(dto: UpdateBookingStatusDTO): Promise<any> {
        const supabase = createAdminClient();
        const { booking_id, status, booking_reference } = dto;

        let poStatus = 'Draft';
        if (status === 'Confirmed') poStatus = 'Sent';
        else if (status === 'Went Ahead') poStatus = 'Accepted';
        else if (status === 'Cancelled') poStatus = 'Cancelled';

        const updateData: any = { status: poStatus, updated_at: new Date().toISOString() };
        if (booking_reference !== undefined) {
            updateData.sent_email = booking_reference;
        }

        const { data, error } = await supabase
            .from('purchase_orders')
            .update(updateData)
            .eq('id', booking_id)
            .select()
            .single();

        if (error) throw error;

        // Sync back to tour_rfq_emails status
        if (data.daily_activity_vendor_id) {
            let unifiedStatus = 'Pending';
            if (status === 'Confirmed') unifiedStatus = 'Sent';
            else if (status === 'Went Ahead') unifiedStatus = 'Confirmed';
            else if (status === 'Cancelled') unifiedStatus = 'Cancelled';

            await supabase
                .from('tour_rfq_emails')
                .update({ status: unifiedStatus, selected_vendor: status === 'Went Ahead' })
                .eq('id', data.daily_activity_vendor_id);
        }
        
        return {
            ...data,
            purchase_order_id: data.id,
            status: status
        };
    }

    /**
     * Cancels a booking (PO).
     */
    static async cancelBooking(bookingId: string, reason?: string): Promise<boolean> {
        const supabase = createAdminClient();

        const { data: po, error: fetchErr } = await supabase
            .from('purchase_orders')
            .select('daily_activity_vendor_id')
            .eq('id', bookingId)
            .single();

        const { error } = await supabase
            .from('purchase_orders')
            .update({ 
                status: 'Cancelled', 
                internal_notes: `Cancelled booking. Reason: ${reason || 'Backup vendor deselected.'}`,
                updated_at: new Date().toISOString() 
            })
            .eq('id', bookingId);

        if (error) throw error;

        if (po && po.daily_activity_vendor_id) {
            await supabase
                .from('tour_rfq_emails')
                .update({ status: 'Cancelled', selected_vendor: false })
                .eq('id', po.daily_activity_vendor_id);
        }

        return true;
    }

    /**
     * Finalizes one vendor booking:
     * - Marks the PO as 'Accepted' (Went Ahead)
     * - Cancels parallel backup POs for the same activities
     * - Updates all linked daily_activities records with this vendor's details
     */
    static async confirmFinalVendor(bookingId: string): Promise<boolean> {
        const supabase = createAdminClient();

        const { data: targetPO, error: poErr } = await supabase
            .from('purchase_orders')
            .select(`
                *,
                items:purchase_order_items(
                    daily_activity_id,
                    unit_price,
                    total_price
                )
            `)
            .eq('id', bookingId)
            .single();

        if (poErr) throw poErr;

        const { id: targetPOId, vendor_type } = targetPO;
        const vendor_id = targetPO.hotel_id || targetPO.activity_vendor_id || targetPO.transport_provider_id || targetPO.guide_id || targetPO.driver_id || targetPO.restaurant_id;

        const activityIds = (targetPO.items || [])
            .map((item: any) => item.daily_activity_id)
            .filter((id: any) => !!id);



        if (activityIds.length === 0) {
            throw new Error("No daily activities linked to this Purchase Order.");
        }

        const { data: otherItems, error: itemsErr } = await supabase
            .from('purchase_order_items')
            .select('purchase_order_id')
            .in('daily_activity_id', activityIds)
            .neq('purchase_order_id', targetPOId);

        if (itemsErr) throw itemsErr;

        const otherPOIds = Array.from(new Set(otherItems.map((item: any) => item.purchase_order_id)));

        if (otherPOIds.length > 0) {
            await supabase
                .from('purchase_orders')
                .update({ 
                    status: 'Cancelled', 
                    internal_notes: 'Automatically cancelled - backup vendor deselected.',
                    updated_at: new Date().toISOString()
                })
                .in('id', otherPOIds)
                .neq('status', 'Cancelled');

            // Fetch daily_activity_vendor_id for other POs and cancel them
            const { data: otherPOs } = await supabase
                .from('purchase_orders')
                .select('daily_activity_vendor_id')
                .in('id', otherPOIds);
            const otherVendorIds = otherPOs ? otherPOs.map(p => p.daily_activity_vendor_id).filter(Boolean) : [];
            if (otherVendorIds.length > 0) {
                await supabase
                    .from('tour_rfq_emails')
                    .update({ selected_vendor: false, status: 'Declined' })
                    .in('id', otherVendorIds);
            }
        }

        await supabase
            .from('purchase_orders')
            .update({ 
                status: 'Accepted', 
                updated_at: new Date().toISOString() 
            })
            .eq('id', targetPOId);

        if (targetPO.daily_activity_vendor_id) {
            await supabase
                .from('tour_rfq_emails')
                .update({ selected_vendor: true, status: 'Selected' })
                .eq('id', targetPO.daily_activity_vendor_id);
        }

        let vType = vendor_type;
        if (vType === 'transport') vType = 'transport_provider';
        else if (vType === 'guide') vType = 'tour_guide';

        // Contracted prices are written per activity from that activity's own PO item
        // (never the whole-PO total). Transport/driver PO items aggregate several legs
        // into one line, so their contracted prices are left untouched here.
        const dailyActivityUpdates: any = {};
        const itemLevelPricing = vType !== 'transport_provider' && vType !== 'driver';

        if (vType === 'hotel') dailyActivityUpdates.hotel_id = vendor_id;
        else if (vType === 'vendor') dailyActivityUpdates.vendor_id = vendor_id;
        else if (vType === 'tour_guide') dailyActivityUpdates.guide_id = vendor_id;
        else if (vType === 'restaurant') dailyActivityUpdates.restaurant_id = vendor_id;

        if (Object.keys(dailyActivityUpdates).length > 0) {
            const { error: daError } = await supabase
                .from('daily_activities')
                .update(dailyActivityUpdates)
                .in('id', activityIds);

            if (daError) throw daError;
        }

        if (itemLevelPricing) {
            for (const item of (targetPO.items || [])) {
                if (!item.daily_activity_id) continue;
                if (item.unit_price === null || item.unit_price === undefined ||
                    item.total_price === null || item.total_price === undefined) continue;
                const { error: priceErr } = await supabase
                    .from('daily_activities')
                    .update({
                        contracted_price: Number(item.unit_price),
                        contracted_total_price: Number(item.total_price)
                    })
                    .eq('id', item.daily_activity_id);
                if (priceErr) throw priceErr;
            }
        }

        return true;
    }
}
