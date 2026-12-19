import { createAdminClient } from '@/utils/supabase/admin';
import { CustomerPaymentDTO, GenerateCustomerInvoiceDTO } from '../dtos/finance.dto';
import { DBCustomerInvoice, DBCustomerInvoiceItem } from '../types/finance';
import { InvoiceCalculationService } from './invoice-calculation.service';
import { TourService } from './tour.service';

export class CustomerInvoiceService {
    private static getCustomerPaymentUSD(p: any, defaultRate: number = 300): number {
        const amt = Number(p.amount) || 0;
        if (amt === 0) return 0;
        if (!p.currency || p.currency === 'USD') return amt;

        const rate = Number(p.exchange_rate);
        const effectiveRate = (rate && rate > 1.0) ? rate : defaultRate;
        return effectiveRate > 0 ? amt / effectiveRate : amt;
    }

    /**
     * Preview consolidated experience category invoice items for a tour
     */
    static async previewInvoiceItems(tourId: string, options: Partial<GenerateCustomerInvoiceDTO> = {}): Promise<{ description: string; amount: number; dailyActivityIds: string[] }[]> {
        const supabaseAdmin = createAdminClient();

        // 1. Fetch tour details
        const { data: tour, error: tourError } = await supabaseAdmin
            .from('tours')
            .select('*')
            .eq('id', tourId)
            .single();

        if (tourError || !tour) throw new Error("Tour not found: " + (tourError?.message || ""));

        // 2. Fetch itinerary days
        const { data: itineraries, error: itinError } = await supabaseAdmin
            .from('tour_itineraries')
            .select('id, day_number, date')
            .eq('tour_id', tourId);

        if (itinError) throw itinError;
        const itinIds = itineraries?.map(i => i.id) || [];

        // 3. Fetch daily activities (handle fallbacks for tour_id being null)
        let query = supabaseAdmin
            .from('daily_activities')
            .select(`
                *,
                tour_itineraries(id, day_number, date),
                hotels(name, location_address)
            `);

        if (itinIds.length > 0) {
            query = query.or(`tour_id.eq.${tourId},itinerary_id.in.(${itinIds.join(',')})`);
        } else {
            query = query.eq('tour_id', tourId);
        }

        const { data: activities, error: actError } = await query;
        if (actError) throw actError;

        // 4. Fetch settings from app_settings
        const { data: rawSettings } = await supabaseAdmin
            .from('app_settings')
            .select('setting_key, setting_value');

        const appSettings: Record<string, number> = {};
        if (rawSettings) {
            rawSettings.forEach(s => {
                appSettings[s.setting_key] = Number(s.setting_value) || 0;
            });
        }

        // 5. Fetch active elements (guideNeeded, chauffeurNeeded) from app_states
        const { data: appState } = await supabaseAdmin
            .from('app_states')
            .select('state_data')
            .eq('state_key', `nilathra_planner_wizard_state_${tourId}`)
            .maybeSingle();

        const elements = appState?.state_data?.elements || tour?.planner_data?.elements || {
            guide: true,
            driver: true,
            transport: true
        };
        const chauffeurNeeded = elements.driver ?? true;
        const guideNeeded = elements.guide ?? true;

        // 6. Resolve pax count and travel style
        const { data: touristProfile } = tour.tourist_id ? await supabaseAdmin
            .from('tourist_profiles')
            .select('*')
            .eq('id', tour.tourist_id)
            .maybeSingle() : { data: null };

        const adults = touristProfile?.adults || tour?.planner_data?.profile?.adults || 2;
        const children = touristProfile?.children || tour?.planner_data?.profile?.children || 0;
        const pax = adults + children;
        const travelStyle = tour?.travel_style || touristProfile?.travel_style || touristProfile?.preferences?.travel_style || tour?.planner_data?.profile?.travelStyle || 'Luxury';

        const plannerItinerary = tour?.planner_data?.itinerary || [];

        // Same rule as the PDF template: max(date span, saved duration, last itinerary day, 1)
        const profileArr = touristProfile?.arrival_date ? new Date(touristProfile.arrival_date) : null;
        const profileDep = touristProfile?.departure_date ? new Date(touristProfile.departure_date) : null;
        const calculatedDateDays = (profileArr && profileDep && !isNaN(profileArr.getTime()) && !isNaN(profileDep.getTime()) && profileDep >= profileArr)
            ? Math.ceil(Math.abs(profileDep.getTime() - profileArr.getTime()) / (1000 * 60 * 60 * 24)) + 1
            : 0;
        const durationDays = Math.max(
            calculatedDateDays,
            touristProfile?.duration_days || 0,
            plannerItinerary.reduce((max: number, b: any) => Math.max(max, b.dayNumber || 0), 0),
            1
        );

        // 6.5 Fetch tour daily drivers, vehicles, and concierges
        const [{ data: driverRows }, { data: vehicleRows }, { data: conciergeRows }] = await Promise.all([
            supabaseAdmin
                .from('tour_itinerary_drivers')
                .select('*, tour_itineraries!inner(day_number)')
                .eq('tour_id', tourId),
            supabaseAdmin
                .from('tour_itinerary_vehicles')
                .select('*, tour_itineraries!inner(day_number)')
                .eq('tour_id', tourId),
            supabaseAdmin
                .from('tour_itinerary_concierges')
                .select('*, cost_item:seamless_concierge_cost_items(*)')
                .eq('tour_id', tourId)
        ]);

        const dailyDriverAssignments: Record<number, any[]> = {};
        (driverRows || []).forEach((d: any) => {
            const dayNum = d.tour_itineraries?.day_number;
            if (dayNum) {
                if (!dailyDriverAssignments[dayNum]) dailyDriverAssignments[dayNum] = [];
                dailyDriverAssignments[dayNum].push(d);
            }
        });

        const dailyVehicleAssignments: Record<number, any[]> = {};
        (vehicleRows || []).forEach((v: any) => {
            const dayNum = v.tour_itineraries?.day_number;
            if (dayNum) {
                if (!dailyVehicleAssignments[dayNum]) dailyVehicleAssignments[dayNum] = [];
                dailyVehicleAssignments[dayNum].push(v);
            }
        });

        // 7. Map daily activities / planner itinerary to InvoiceCalculationService format
        let simplifiedItinerary: any[] = [];
        if (plannerItinerary.length > 0) {
            simplifiedItinerary = plannerItinerary.map((b: any) => ({
                id: b.id,
                type: b.type || '',
                agreedPrice: b.agreedPrice,
                hotelId: b.hotelId,
                quantity: b.quantity || b.headCount || b.transportQuantity || b.restaurantQuantity || pax || 1,
                dayNumber: b.dayNumber
            }));
        } else {
            simplifiedItinerary = (activities || []).map(act => {
                const qty = act.quantity || 1;
                const unitPrice = (act.charged_unit_price !== undefined && act.charged_unit_price !== null)
                    ? Number(act.charged_unit_price)
                    : (act.charged_total_price ? Number(act.charged_total_price) / qty : Number(act.agreedPrice || 0));

                return {
                    id: act.id,
                    type: act.activity_type || '',
                    agreedPrice: unitPrice,
                    hotelId: act.hotel_id || undefined,
                    quantity: qty,
                    dayNumber: act.tour_itineraries?.day_number || 1
                };
            });
        }

        // 7.5 Concierge total: same formula as computeConciergeDisplayTotal (admin-new concierge-config footer / customer PDF)
        const conciergeTourDays = touristProfile?.duration_days || plannerItinerary.length || 5;
        const conciergeTotal = (conciergeRows || []).reduce((sum: number, row: any) => {
            const costItem = Array.isArray(row.cost_item) ? row.cost_item[0] : row.cost_item;
            const cb = (costItem?.costing_basis || '').toLowerCase();
            const isDaily = cb.includes('day') || cb.includes('daily');
            const lineCost = (Number(row.quantity) || 0) * (Number(row.cost) || 0);
            return sum + (isDaily && !row.tour_itinerary_id ? lineCost * conciergeTourDays : lineCost);
        }, 0);

        // 8. Calculate unified invoice items
        const rawItems = InvoiceCalculationService.calculateInvoiceItems({
            itinerary: simplifiedItinerary,
            travelStyle,
            chauffeurNeeded,
            guideNeeded,
            appSettings,
            pax,
            durationDays,
            flightsQuotedSeparately: options.flightsQuotedSeparately,
            flightsQuotedPrice: options.flightsQuotedPrice,
            customServiceFee: options.customServiceFee !== undefined ? Number(options.customServiceFee) : undefined,
            dayCostOverrides: options.dayCostOverrides || tour?.planner_data?.dayCostOverrides || {},
            accommodations: tour?.planner_data?.accommodations || [],
            dailyDriverAssignments: options.dailyDriverAssignments || dailyDriverAssignments,
            dailyVehicleAssignments: options.dailyVehicleAssignments || dailyVehicleAssignments,
            dbActivities: [],
            tourConcierges: conciergeRows || [],
            conciergeTotalOverride: conciergeTotal
        });

        // Map back to expected structure (ensure dailyActivityIds is strictly string[])
        const invoiceItems = rawItems.map(item => ({
            description: item.description,
            amount: item.amount,
            dailyActivityIds: item.dailyActivityIds || []
        }));

        return invoiceItems;
    }

    /**
     * Generate sequential customer invoice with items and save to DB
     */
    static async generateCustomerInvoice(dto: GenerateCustomerInvoiceDTO) {
        const supabaseAdmin = createAdminClient();

        // 1. Fetch tour details
        const { data: tour, error: tourError } = await supabaseAdmin
            .from('tours')
            .select('*')
            .eq('id', dto.tour_id)
            .single();

        if (tourError || !tour) throw new Error("Tour not found: " + (tourError?.message || ""));

        // 2. Generate consolidated items
        const items = await this.previewInvoiceItems(dto.tour_id, dto);

        // 3. Compute final amounts
        const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
        const discount = Number(dto.discountAmount) || 0;
        const tax = Number(dto.taxAmount) || 0;
        const finalAmount = subtotal - discount + tax;

        // 4. Generate sequential invoice number (e.g. INV-2026-0001)
        const currentYear = new Date().getFullYear();
        const prefix = `INV-${currentYear}-`;

        const { count, error: countErr } = await supabaseAdmin
            .from('customer_invoices')
            .select('*', { count: 'exact', head: true })
            .ilike('invoice_number', `${prefix}%`);

        if (countErr) throw countErr;
        const seq = (count || 0) + 1;
        const invoiceNumber = `${prefix}${String(seq).padStart(4, '0')}`;

        // 4.5 Fetch settings and resolve service fee percentage
        const { data: rawSettings } = await supabaseAdmin
            .from('app_settings')
            .select('setting_key, setting_value');

        const appSettings: Record<string, number> = {};
        if (rawSettings) {
            rawSettings.forEach(s => {
                appSettings[s.setting_key] = Number(s.setting_value) || 0;
            });
        }

        const { data: touristProfile } = tour.tourist_id ? await supabaseAdmin
            .from('tourist_profiles')
            .select('*')
            .eq('id', tour.tourist_id)
            .maybeSingle() : { data: null };

        const travelStyle = tour?.travel_style || touristProfile?.travel_style || tour?.planner_data?.profile?.travelStyle || 'Luxury';
        const styleKey = travelStyle.toLowerCase().replace(' ', '_').replace('-', '_');
        const serviceFeeKey = `${styleKey}_service_fee`;
        const serviceFeePercent = appSettings && appSettings[serviceFeeKey] !== undefined
            ? Number(appSettings[serviceFeeKey])
            : 10;

        // 4.6 Fetch unassigned advance payments for this tour to credit against invoice
        const { data: advancePayments } = await supabaseAdmin
            .from('customer_payments')
            .select('*')
            .eq('tour_id', dto.tour_id)
            .is('invoice_id', null);

        const tourBuyingRate = Number(tour?.usd_lkr_buying_rate) || 300;
        const totalAdvancePaidUSD = (advancePayments || []).reduce((sum: number, p: any) => {
            return sum + this.getCustomerPaymentUSD(p, tourBuyingRate);
        }, 0);

        const initialStatus = totalAdvancePaidUSD >= finalAmount ? 'Paid' : 'Pending';

        // Check tour start date from tours table and cap due date if necessary
        let finalDueDate = dto.dueDate || null;
        if (tour.start_date && finalDueDate) {
            const tourStartStr = typeof tour.start_date === 'string'
                ? tour.start_date.split('T')[0]
                : new Date(tour.start_date).toISOString().split('T')[0];
            if (finalDueDate > tourStartStr) {
                finalDueDate = tourStartStr;
            }
        }

        // 5. Insert invoice
        const invoicePayload = {
            tour_id: dto.tour_id,
            tourist_id: tour.tourist_id,
            amount: finalAmount,
            currency: tour.planner_data?.profile?.currency || 'USD',
            status: initialStatus,
            due_date: finalDueDate,
            invoice_number: invoiceNumber,
            billing_details: dto.billingDetails,
            agency_note: dto.agencyNote || null,
            discount_amount: discount,
            tax_amount: tax,
            service_fee_percentage: serviceFeePercent
        };

        const { data: invoice, error: invError } = await supabaseAdmin
            .from('customer_invoices')
            .insert(invoicePayload)
            .select()
            .single();

        if (invError) throw invError;

        // 5.1 Link unassigned advance payments to this generated invoice
        if (advancePayments && advancePayments.length > 0) {
            const advanceIds = advancePayments.map(p => p.id);
            await supabaseAdmin
                .from('customer_payments')
                .update({ invoice_id: invoice.id })
                .in('id', advanceIds);
        }

        // 6. Insert items and create links to daily activities
        if (items.length > 0) {
            const itemsToInsert = items.map(item => ({
                invoice_id: invoice.id,
                description: item.description,
                amount: item.amount
            }));

            const { data: insertedItems, error: itemsError } = await supabaseAdmin
                .from('customer_invoice_items')
                .insert(itemsToInsert)
                .select();

            if (itemsError) throw itemsError;

            // Link items with daily activities in the database
            const linksToInsert: { invoice_item_id: string; daily_activity_id: string }[] = [];
            insertedItems?.forEach((insertedItem, index) => {
                const sourceItem = items[index];
                if (sourceItem.dailyActivityIds && sourceItem.dailyActivityIds.length > 0) {
                    sourceItem.dailyActivityIds.forEach((daId: string) => {
                        linksToInsert.push({
                            invoice_item_id: insertedItem.id,
                            daily_activity_id: daId
                        });
                    });
                }
            });

            if (linksToInsert.length > 0) {
                const { error: linksError } = await supabaseAdmin
                    .from('daily_activity_customer_invoice_items')
                    .insert(linksToInsert);
                if (linksError) throw linksError;
            }
        }

        return {
            ...invoice,
            items
        };
    }

    /**
     * Retrieve all customer invoices generated for a specific tour
     */
    static async getCustomerInvoices(tourId: string) {
        const supabaseAdmin = createAdminClient();

        // 0. Auto-link unassigned payments for this tour if an invoice exists
        const { data: latestInvoice } = await supabaseAdmin
            .from('customer_invoices')
            .select('id')
            .eq('tour_id', tourId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        if (latestInvoice) {
            await supabaseAdmin
                .from('customer_payments')
                .update({ invoice_id: latestInvoice.id })
                .eq('tour_id', tourId)
                .is('invoice_id', null);
        }

        const { data: invoices, error } = await supabaseAdmin
            .from('customer_invoices')
            .select(`
                *,
                items:customer_invoice_items(*),
                payments:customer_payments(*)
            `)
            .eq('tour_id', tourId)
            .order('created_at', { ascending: false });

        if (error) throw error;

        // Auto-update invoice status if total payments >= invoice amount
        if (invoices && invoices.length > 0) {
            for (const inv of invoices as any[]) {
                const totalPaidUSD = (inv.payments || []).reduce((sum: number, p: any) => {
                    return sum + this.getCustomerPaymentUSD(p, 300);
                }, 0);

                const invAmt = Number(inv.amount || 0);
                const isSettled = invAmt < 0
                    ? totalPaidUSD <= invAmt + 0.01
                    : (invAmt > 0 && totalPaidUSD >= invAmt - 0.01);
                if (isSettled && inv.status !== 'Paid') {
                    inv.status = 'Paid';
                    await supabaseAdmin
                        .from('customer_invoices')
                        .update({ status: 'Paid' })
                        .eq('id', inv.id);
                }
            }
        }

        // Fetch linked daily activities for each invoice item
        if (invoices && invoices.length > 0) {
            const itemIds = (invoices as any[]).flatMap(inv => ((inv.items as any[]) || []).map((item: any) => item.id));
            if (itemIds.length > 0) {
                const { data: links, error: linksError } = await supabaseAdmin
                    .from('daily_activity_customer_invoice_items')
                    .select('invoice_item_id, daily_activity_id')
                    .in('invoice_item_id', itemIds);

                if (!linksError && links) {
                    const linksMap = new Map<string, string[]>();
                    links.forEach((l: any) => {
                        if (!linksMap.has(l.invoice_item_id)) {
                            linksMap.set(l.invoice_item_id, []);
                        }
                        linksMap.get(l.invoice_item_id)!.push(l.daily_activity_id);
                    });

                    invoices.forEach(inv => {
                        (((inv as any).items as any[]) || []).forEach((item: any) => {
                            item.daily_activity_ids = linksMap.get(item.id) || [];
                        });
                    });
                }
            }
        }

        return invoices as DBCustomerInvoice[];
    }

    /**
     * Register a payment against a customer invoice
     */
    static async registerCustomerPayment(dto: CustomerPaymentDTO) {
        const supabaseAdmin = createAdminClient();

        // Accounting compliance guard: Cash refunds to customers MUST have a signed Cash Refund Voucher attached
        if (Number(dto.amount) < 0 && dto.payment_method === 'Cash' && !dto.attachment_url) {
            throw new Error('A customer-signed Cash Refund Voucher upload is mandatory when recording a Cash refund.');
        }

        // If invoice_id is not set, try to find the latest invoice for this tour
        if (!dto.invoice_id && dto.tour_id) {
            const { data: latestInvoice } = await supabaseAdmin
                .from('customer_invoices')
                .select('id')
                .eq('tour_id', dto.tour_id)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            if (latestInvoice) {
                dto.invoice_id = latestInvoice.id;
            }
        }

        const { data: payment, error: payError } = await supabaseAdmin
            .from('customer_payments')
            .insert(dto)
            .select()
            .single();

        if (payError) throw payError;

        // Automatically lock Sri Lanka Bank USD Buying rate on the tour at first payment
        const targetTourId = dto.tour_id || (dto.invoice_id ? (await supabaseAdmin.from('customer_invoices').select('tour_id').eq('id', dto.invoice_id).single()).data?.tour_id : null);
        if (targetTourId) {
            const payRate = (dto.currency === 'LKR' && dto.exchange_rate && Number(dto.exchange_rate) > 0) ? Number(dto.exchange_rate) : undefined;
            await TourService.lockTourUsdBuyingRate(targetTourId, payRate);
        }

        // Fetch invoice and all related payments to tally totals if it's tied to an invoice
        if (dto.invoice_id) {
            const { data: invoice } = await supabaseAdmin.from('customer_invoices').select('amount').eq('id', dto.invoice_id).single();
            const { data: payments } = await supabaseAdmin.from('customer_payments').select('amount, currency, exchange_rate').eq('invoice_id', dto.invoice_id);
            const totalPaidUSD = (payments || []).reduce((sum: number, p: any) => {
                return sum + this.getCustomerPaymentUSD(p, 300);
            }, 0);

            if (invoice) {
                const invAmt = Number(invoice.amount || 0);
                const isSettled = invAmt < 0
                    ? totalPaidUSD <= invAmt + 0.01
                    : totalPaidUSD >= invAmt - 0.01;
                if (isSettled) {
                    await supabaseAdmin.from('customer_invoices').update({ status: 'Paid' }).eq('id', dto.invoice_id);
                }
            }
        }

        return payment;
    }

    /**
     * Retrieve all advance customer payments (not tied to any invoice) for a specific tour
     */
    static async getCustomerAdvancePayments(tourId: string) {
        const supabaseAdmin = createAdminClient();
        const { data, error } = await supabaseAdmin
            .from('customer_payments')
            .select('*')
            .eq('tour_id', tourId)
            .is('invoice_id', null)
            .order('created_at', { ascending: false });

        if (error) throw error;
        return data;
    }

    /**
     * Update discount amount on an existing customer invoice and recalculate total
     */
    static async updateCustomerInvoiceDiscount(invoiceId: string, discountAmount: number) {
        const supabaseAdmin = createAdminClient();

        // 1. Fetch invoice and its items & payments
        const { data: invoice, error: invErr } = await supabaseAdmin
            .from('customer_invoices')
            .select('*, items:customer_invoice_items(*), payments:customer_payments(*)')
            .eq('id', invoiceId)
            .single();

        if (invErr || !invoice) throw new Error("Invoice not found: " + (invErr?.message || ""));

        const itemsSubtotal = (invoice.items || []).reduce((sum: number, item: any) => sum + (Number(item.amount) || 0), 0);
        const tax = Number(invoice.tax_amount) || 0;
        const discount = Math.max(0, Number(discountAmount) || 0);
        const newFinalAmount = Math.max(0, itemsSubtotal - discount + tax);

        const totalPaidUSD = (invoice.payments || []).reduce((sum: number, p: any) => {
            const amt = Number(p.amount) || 0;
            const rate = Number(p.exchange_rate) || 1.0;
            const usd = (!p.currency || p.currency === 'USD') ? amt : (rate > 0 ? amt / rate : amt);
            return sum + usd;
        }, 0);

        const newStatus = totalPaidUSD >= newFinalAmount ? 'Paid' : (invoice.status === 'Paid' ? 'Pending' : invoice.status);

        const { data: updated, error: updateErr } = await supabaseAdmin
            .from('customer_invoices')
            .update({
                discount_amount: discount,
                amount: newFinalAmount,
                status: newStatus
            })
            .eq('id', invoiceId)
            .select()
            .single();

        if (updateErr) throw updateErr;
        return updated;
    }

    /**
     * Delete a customer invoice (un-links advance payments & deletes invoice)
     */
    /**
     * Delete a customer invoice (un-links advance payments & deletes invoice)
     */
    static async deleteCustomerInvoice(invoiceId: string) {
        const supabaseAdmin = createAdminClient();

        // 1. Un-link payments from this invoice so they revert to unassigned advance payments
        await supabaseAdmin
            .from('customer_payments')
            .update({ invoice_id: null })
            .eq('invoice_id', invoiceId);

        // 2. Delete invoice
        const { error } = await supabaseAdmin
            .from('customer_invoices')
            .delete()
            .eq('id', invoiceId);

        if (error) throw error;
        return true;
    }

    /**
     * Update an existing customer payment record
     */
    static async updateCustomerPayment(paymentId: string, updates: Record<string, any>) {
        const supabaseAdmin = createAdminClient();

        // 1. Fetch current payment record
        const { data: currentPayment, error: fetchErr } = await supabaseAdmin
            .from('customer_payments')
            .select('*')
            .eq('id', paymentId)
            .single();

        if (fetchErr || !currentPayment) throw new Error("Payment record not found: " + (fetchErr?.message || ""));

        // 2. Update payment record
        const { data: updatedPayment, error: updateErr } = await supabaseAdmin
            .from('customer_payments')
            .update(updates)
            .eq('id', paymentId)
            .select()
            .single();

        if (updateErr) throw updateErr;

        // 3. Recalculate linked invoice status if tied to an invoice
        const invoiceId = currentPayment.invoice_id;
        if (invoiceId) {
            const { data: invoice } = await supabaseAdmin.from('customer_invoices').select('amount').eq('id', invoiceId).single();
            const { data: payments } = await supabaseAdmin.from('customer_payments').select('amount, currency, exchange_rate').eq('invoice_id', invoiceId);

            const totalPaidUSD = (payments || []).reduce((sum: number, p: any) => {
                const amt = Number(p.amount) || 0;
                const rate = Number(p.exchange_rate) || 1.0;
                const usd = (!p.currency || p.currency === 'USD') ? amt : (rate > 0 ? amt / rate : amt);
                return sum + usd;
            }, 0);

            if (invoice) {
                const newStatus = totalPaidUSD >= invoice.amount ? 'Paid' : 'Pending';
                await supabaseAdmin.from('customer_invoices').update({ status: newStatus }).eq('id', invoiceId);
            }
        }

        return updatedPayment;
    }

    /**
     * Delete an existing customer payment record
     */
    static async deleteCustomerPayment(paymentId: string) {
        const supabaseAdmin = createAdminClient();

        const { data: currentPayment } = await supabaseAdmin
            .from('customer_payments')
            .select('*')
            .eq('id', paymentId)
            .single();

        const { error } = await supabaseAdmin
            .from('customer_payments')
            .delete()
            .eq('id', paymentId);

        if (error) throw error;

        if (currentPayment?.invoice_id) {
            const invoiceId = currentPayment.invoice_id;
            const { data: invoice } = await supabaseAdmin.from('customer_invoices').select('amount').eq('id', invoiceId).single();
            const { data: payments } = await supabaseAdmin.from('customer_payments').select('amount, currency, exchange_rate').eq('invoice_id', invoiceId);

            const totalPaidUSD = (payments || []).reduce((sum: number, p: any) => {
                const amt = Number(p.amount) || 0;
                const rate = Number(p.exchange_rate) || 1.0;
                const usd = (!p.currency || p.currency === 'USD') ? amt : (rate > 0 ? amt / rate : amt);
                return sum + usd;
            }, 0);

            if (invoice) {
                const newStatus = totalPaidUSD >= invoice.amount ? 'Paid' : 'Pending';
                await supabaseAdmin.from('customer_invoices').update({ status: newStatus }).eq('id', invoiceId);
            }
        }

        return true;
    }

    /**
     * Creates a separate Supplementary / Post-Tour Extra Customer Invoice on the same tour
     * without mutating any already-issued or paid original tour invoice.
     * The charged amount is explicitly entered by the user (never derived from contracted supplier cost).
     */
    static async createSupplementaryInvoice(params: {
        tourId: string;
        description: string;
        chargedAmountUsd: number;
        poNumber?: string;
        vendorName?: string;
        notes?: string;
    }): Promise<any> {
        const supabaseAdmin = createAdminClient();
        const amount = Number(params.chargedAmountUsd);
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new Error('Customer charged amount must be greater than 0.');
        }

        const { data: tour, error: tourErr } = await supabaseAdmin
            .from('tours')
            .select('id, tourist_id, planner_data')
            .eq('id', params.tourId)
            .single();

        if (tourErr || !tour) {
            throw new Error('Tour not found for supplementary invoice.');
        }

        // Inherit billing details from the tour's latest existing customer invoice if available
        const { data: latestInv } = await supabaseAdmin
            .from('customer_invoices')
            .select('billing_details, currency')
            .eq('tour_id', params.tourId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        const currentYear = new Date().getFullYear();
        const prefix = `INV-${currentYear}-`;
        const { count } = await supabaseAdmin
            .from('customer_invoices')
            .select('*', { count: 'exact', head: true })
            .ilike('invoice_number', `${prefix}%`);

        const seq = (count || 0) + 1;
        const invoiceNumber = `${prefix}${String(seq).padStart(4, '0')}-SUP`;

        const refParts = [
            params.poNumber ? `PO ${params.poNumber}` : null,
            params.vendorName ? params.vendorName : null,
        ].filter(Boolean);
        const agencyNote = [
            `Supplementary / Post-Tour Extra Charge${refParts.length ? ` (${refParts.join(' · ')})` : ''}`,
            params.notes?.trim() || null,
        ]
            .filter(Boolean)
            .join(' — ');

        const { data: invoice, error: invErr } = await supabaseAdmin
            .from('customer_invoices')
            .insert({
                tour_id: params.tourId,
                tourist_id: tour.tourist_id,
                amount,
                currency: latestInv?.currency || tour.planner_data?.profile?.currency || 'USD',
                status: 'Pending',
                due_date: new Date().toISOString().split('T')[0],
                invoice_number: invoiceNumber,
                billing_details: latestInv?.billing_details || null,
                agency_note: agencyNote,
                discount_amount: 0,
                tax_amount: 0,
                service_fee_percentage: 0,
            })
            .select('*')
            .single();

        if (invErr || !invoice) {
            throw new Error(invErr?.message || 'Failed to create supplementary customer invoice.');
        }

        const { error: itemErr } = await supabaseAdmin
            .from('customer_invoice_items')
            .insert({
                invoice_id: invoice.id,
                description: params.description.trim(),
                amount,
            });

        if (itemErr) {
            throw new Error(itemErr.message);
        }

        return invoice;
    }

    /**
     * Creates an itemized Customer Adjustment / Settlement Statement (INV-YYYY-XXXX-ADJ)
     * supporting both positive charges (extra nights, upgrades, agreed rate-loss shares) and
     * negative credits (early checkout credits, courtesy rounding), each optionally linked to a PO number.
     * Original paid invoices are never modified. Optionally voids/deletes an unpaid superseded supplementary invoice.
     */
    static async createAdjustmentSettlementInvoice(params: {
        tourId: string;
        lines: Array<{
            description: string;
            amount: number;
            poNumber?: string;
        }>;
        notes?: string;
        replaceUnpaidInvoiceId?: string;
    }): Promise<any> {
        const supabaseAdmin = createAdminClient();
        const cleanedLines = (params.lines || [])
            .map(l => ({
                description: String(l.description || '').trim(),
                amount: Number(l.amount),
                poNumber: l.poNumber ? String(l.poNumber).trim() : '',
            }))
            .filter(l => l.description.length > 0 && Number.isFinite(l.amount) && Math.abs(l.amount) >= 0.005);

        if (cleanedLines.length === 0) {
            throw new Error('At least one adjustment line item with a description and non-zero amount is required.');
        }

        const netAmount = Number(cleanedLines.reduce((sum, l) => sum + l.amount, 0).toFixed(2));
        const isZeroSettled = Math.abs(netAmount) < 0.01;

        const { data: tour, error: tourErr } = await supabaseAdmin
            .from('tours')
            .select('id, tourist_id, planner_data')
            .eq('id', params.tourId)
            .single();

        if (tourErr || !tour) {
            throw new Error('Tour not found for adjustment statement.');
        }

        if (params.replaceUnpaidInvoiceId) {
            const { data: oldInv } = await supabaseAdmin
                .from('customer_invoices')
                .select('id, status, invoice_number')
                .eq('id', params.replaceUnpaidInvoiceId)
                .eq('tour_id', params.tourId)
                .maybeSingle();

            if (oldInv) {
                if (oldInv.status === 'Paid') {
                    throw new Error(`Cannot replace paid invoice ${oldInv.invoice_number}. Paid invoices must remain immutable.`);
                }
                await supabaseAdmin.from('customer_invoice_items').delete().eq('invoice_id', oldInv.id);
                await supabaseAdmin.from('customer_invoices').delete().eq('id', oldInv.id);
            }
        }

        const { data: latestInv } = await supabaseAdmin
            .from('customer_invoices')
            .select('billing_details, currency')
            .eq('tour_id', params.tourId)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

        const currentYear = new Date().getFullYear();
        const prefix = `INV-${currentYear}-`;
        const { count } = await supabaseAdmin
            .from('customer_invoices')
            .select('*', { count: 'exact', head: true })
            .ilike('invoice_number', `${prefix}%`);

        const seq = (count || 0) + 1;
        const invoiceNumber = `${prefix}${String(seq).padStart(4, '0')}-ADJ`;

        const headerLabel = isZeroSettled
            ? 'Final Settlement & Adjustment Statement (Zero Balance Due)'
            : netAmount < 0
                ? 'Customer Credit / Refund Adjustment Statement'
                : 'Supplementary Adjustment & Settlement Invoice';

        const agencyNote = [
            headerLabel,
            params.notes?.trim() || null,
        ]
            .filter(Boolean)
            .join(' — ');

        const { data: invoice, error: invErr } = await supabaseAdmin
            .from('customer_invoices')
            .insert({
                tour_id: params.tourId,
                tourist_id: tour.tourist_id,
                amount: isZeroSettled ? 0 : netAmount,
                currency: latestInv?.currency || tour.planner_data?.profile?.currency || 'USD',
                status: isZeroSettled ? 'Paid' : 'Pending',
                due_date: new Date().toISOString().split('T')[0],
                invoice_number: invoiceNumber,
                billing_details: latestInv?.billing_details || null,
                agency_note: agencyNote,
                discount_amount: 0,
                tax_amount: 0,
                service_fee_percentage: 0,
            })
            .select('*')
            .single();

        if (invErr || !invoice) {
            throw new Error(invErr?.message || 'Failed to create customer adjustment statement.');
        }

        const itemRows = cleanedLines.map(l => ({
            invoice_id: invoice.id,
            description: l.description,
            amount: l.amount,
        }));

        const { error: itemsErr } = await supabaseAdmin
            .from('customer_invoice_items')
            .insert(itemRows);

        if (itemsErr) {
            throw new Error(itemsErr.message);
        }

        return {
            id: invoice.id,
            invoiceNumber: invoice.invoice_number,
            amount: isZeroSettled ? 0 : netAmount,
            currency: invoice.currency,
            status: invoice.status,
            lineCount: itemRows.length,
        };
    }
}
