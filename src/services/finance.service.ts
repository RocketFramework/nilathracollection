import { createAdminClient } from "@/utils/supabase/admin";
import { CustomerInvoiceService } from "@/services/customer-invoice.service";
import { PoNumberService } from "@/services/po-number.service";
import { DBPurchaseOrder, DBPurchaseOrderItem, DBSupplierInvoice, DBSupplierPayment } from "@/app/admin/(authenticated)/planner/types";

export class FinanceService {
    /**
     * Fetches all purchase orders for a specific tour, including items and invoices.
     */
    static async getPurchaseOrdersForTour(tourId: string): Promise<DBPurchaseOrder[]> {
        const supabase = createAdminClient();
        const { data, error } = await supabase
            .from('purchase_orders')
            .select(`
                *,
                items:purchase_order_items(*),
                invoices:supplier_invoices(
                    *,
                    items:supplier_invoice_items(*),
                    payments:supplier_payments(*)
                ),
                advance_payments:supplier_payments(*)
            `)

            .eq('tour_id', tourId)
            .order('created_at', { ascending: false });

        if (error) throw error;

        // Restore daily_activity_id from special_notes hack to bypass obsolete FK constraint and auto-tally PO total_amount against items sum
        const processedData = data?.map(po => {
            const processedItems = po.items?.map((item: any) => {
                if (item.special_notes?.includes('BLOCK_REF:')) {
                    const parts = item.special_notes.split('|| BLOCK_REF:');
                    if (parts.length > 1) {
                        item.special_notes = parts[0].trim();
                        item.daily_activity_id = parts[1];
                    } else {
                        item.daily_activity_id = item.special_notes.replace('BLOCK_REF:', '');
                        item.special_notes = undefined;
                    }
                }
                return item;
            }) || [];

            let itemsSum = 0;
            if (processedItems.length > 0) {
                itemsSum = processedItems.reduce((sum: number, item: any) => {
                    const qty = Number(item.quantity || 1);
                    const unitPrice = Number(item.unit_price ?? item.contracted_price ?? 0);
                    return sum + (qty * unitPrice);
                }, 0);
            }

            const calculatedSubtotal = itemsSum > 0 ? itemsSum : (po.subtotal || 0);
            const calculatedTotal = calculatedSubtotal + (po.tax || 0) - (po.discount || 0);

            if (processedItems.length > 0 && Math.abs((po.total_amount || 0) - calculatedTotal) > 0.01) {
                console.log(`Auto-tallying PO ${po.po_number}: stored total ${po.total_amount} -> calculated total ${calculatedTotal}`);
                po.subtotal = calculatedSubtotal;
                po.total_amount = calculatedTotal;
                supabase.from('purchase_orders').update({
                    subtotal: calculatedSubtotal,
                    total_amount: calculatedTotal
                }).eq('id', po.id).then(({ error }) => {
                    if (error) console.error(`Failed auto-updating PO ${po.po_number} total_amount:`, error);
                });
            }

            return {
                ...po,
                items: processedItems,
                advance_payments: (po.advance_payments as any[])?.filter(p => !p.supplier_invoice_id) || []
            };
        });

        return processedData as DBPurchaseOrder[];
    }

    /**
     * Creates or updates a purchase order with its items.
     * Uses a transaction-like approach (delete items and re-insert for updates).
     */
    static async savePurchaseOrder(po: Partial<DBPurchaseOrder>, items: Partial<DBPurchaseOrderItem>[]) {
        const supabase = createAdminClient();

        const { id, items: _, invoices: __, ...poData } = po as any;

        // Strip generated columns that PostgreSQL refuses to accept in INSERT/UPDATE
        delete poData.balance_payable;

        let savedPOId: string;

        if (id) {
            // Use upsert to handle both updates and inserts with client-side IDs
            const { error: poError } = await supabase
                .from('purchase_orders')
                .upsert({ id, ...poData }, { onConflict: 'id' });

            if (poError) throw poError;
            savedPOId = id;

            // Delete existing items for a clean rewrite (only if it was an update)
            // Note: If it was a new insert, this delete does nothing.
            const { error: delError } = await supabase
                .from('purchase_order_items')
                .delete()
                .eq('purchase_order_id', id);
            if (delError) throw delError;
        } else {
            // Check if po_number exists to avoid duplicate key violates unique constraint "purchase_orders_po_number_key"
            let existingPO = null;
            if (poData.po_number) {
                const { data } = await supabase
                    .from('purchase_orders')
                    .select('id')
                    .eq('po_number', poData.po_number)
                    .maybeSingle();
                existingPO = data;
            }

            if (existingPO) {
                const { error: poError } = await supabase
                    .from('purchase_orders')
                    .update(poData)
                    .eq('id', existingPO.id);
                if (poError) throw poError;
                savedPOId = existingPO.id;

                // Delete existing items for a clean rewrite
                const { error: delError } = await supabase
                    .from('purchase_order_items')
                    .delete()
                    .eq('purchase_order_id', savedPOId);
                if (delError) throw delError;
            } else {
                // Insert PO header letting DB generate ID
                const { data: newPO, error: poError } = await supabase
                    .from('purchase_orders')
                    .insert([poData])
                    .select()
                    .single();
                if (poError) throw poError;
                savedPOId = newPO.id;
            }
        }
        // Insert items
        if (items && items.length > 0) {
            const itemsToInsert = items.map(item => {
                const { 
                    total_price: _, 
                    daily_activity_id,
                    check_in_date: _1,
                    check_out_date: _2,
                    room_type: _3,
                    meal_plan: _4,
                    number_of_nights: _5,
                    vehicle_type: _6,
                    pick_up_location: _7,
                    drop_off_location: _8,
                    driver_included: _9,
                    fuel_included: _10,
                    number_of_guests: _11,
                    language: _12,
                    ...itemData 
                } = item as any;
                
                if (daily_activity_id) {
                    itemData.daily_activity_id = daily_activity_id;
                }

                return {
                    ...itemData,
                    purchase_order_id: savedPOId
                };
            });
            const { error: itemsError } = await supabase
                .from('purchase_order_items')
                .insert(itemsToInsert);

            if (itemsError) {
                console.error("Failed to insert PO items. Data summary:", {
                    poId: savedPOId,
                    itemCount: itemsToInsert.length,
                    firstItemActivityId: itemsToInsert[0]?.daily_activity_id
                });
                console.error("Supabase Error Details:", itemsError);
                throw itemsError;
            }
        }

        return savedPOId;
    }

    /**
     * Deletes a purchase order. Cascading deletes will handle items and invoices if configured in SQL.
     */
    static async deletePurchaseOrder(id: string) {
        const supabase = createAdminClient();
        const { error } = await supabase
            .from('purchase_orders')
            .delete()
            .eq('id', id);
        if (error) throw error;
        return true;
    }

    /**
     * Deletes all Draft and Pending Confirmation purchase orders for a tour.
     */
    static async deleteDraftPurchaseOrdersForTour(tourId: string) {
        const supabase = createAdminClient();
        const { error } = await supabase
            .from('purchase_orders')
            .delete()
            .eq('tour_id', tourId)
            .in('status', ['Draft', 'Pending Confirmation']);

        if (error) throw error;
        return true;
    }

    /**
     * Saves a supplier invoice.
     */
    static async saveSupplierInvoice(invoice: Partial<DBSupplierInvoice>) {
        const supabase = createAdminClient();
        const { id, payments: _, items, ...invData } = invoice as any;

        let invoiceId = id;
        const formatTypeConstraintError = (err: any, invType?: string) => {
            if (err?.code === '23514' && (invType === 'Signed Voucher' || invType === 'Credit Note' || invType === 'Debit Note')) {
                return new Error(`Database constraint rejected '${invType}'. Please run data/migrations/add_credit_debit_notes_to_supplier_invoices_type.sql in Supabase SQL Editor.`);
            }
            return err;
        };

        if (id) {
            const { error } = await supabase.from('supplier_invoices').update(invData).eq('id', id);
            if (error) {
                throw formatTypeConstraintError(error, invData.invoice_type);
            }
            
            const { error: delError } = await supabase
                .from('supplier_invoice_items')
                .delete()
                .eq('supplier_invoice_id', id);
            if (delError) throw delError;
        } else {
            const { data, error } = await supabase.from('supplier_invoices').insert([invData]).select().single();
            if (error) {
                throw formatTypeConstraintError(error, invData.invoice_type);
            }
            invoiceId = data.id;
        }

        if (items && items.length > 0) {
            const itemsToInsert = items.map((item: any) => {
                const { id: _itemId, total_price: _, ...itemData } = item;
                return {
                    ...itemData,
                    supplier_invoice_id: invoiceId
                };
            });
            const { error: itemsError } = await supabase
                .from('supplier_invoice_items')
                .insert(itemsToInsert);
            if (itemsError) throw itemsError;
        }

        return invoiceId;
    }

    /**
     * Saves a supplier payment.
     */
    static async saveSupplierPayment(payment: Partial<DBSupplierPayment>) {
        const supabase = createAdminClient();
        const { id, ...payData } = payment as any;

        if (id) {
            const { error } = await supabase.from('supplier_payments').update(payData).eq('id', id);
            if (error) throw error;
            return id;
        } else {
            const { data, error } = await supabase.from('supplier_payments').insert([payData]).select().single();
            if (error) throw error;
            return data.id;
        }
    }

    /**
     * Deletes/reverses a supplier payment.
     */
    static async deleteSupplierPayment(id: string): Promise<boolean> {
        const supabase = createAdminClient();
        const { error } = await supabase
            .from('supplier_payments')
            .delete()
            .eq('id', id);
        if (error) throw error;
        return true;
    }

    /**
     * Updates the invoice_type of a supplier invoice (e.g. promoting a Pro Forma invoice to Final)
     * without modifying its line items or payments.
     */
    static async updateSupplierInvoiceType(id: string, invoiceType: 'Pro Forma' | 'Final' | 'Signed Voucher' | 'Credit Note' | 'Debit Note'): Promise<boolean> {
        const supabase = createAdminClient();
        const { error } = await supabase
            .from('supplier_invoices')
            .update({ invoice_type: invoiceType })
            .eq('id', id);
        if (error) {
            if (error.code === '23514' && (invoiceType === 'Signed Voucher' || invoiceType === 'Credit Note' || invoiceType === 'Debit Note')) {
                throw new Error(`Database constraint rejected '${invoiceType}'. Please run data/migrations/add_credit_debit_notes_to_supplier_invoices_type.sql in Supabase SQL Editor.`);
            }
            throw error;
        }
        return true;
    }

    /**
     * Marks a supplier invoice as 'Superseded' (preserving PDF & payment audit trail while
     * excluding its amount from Total Invoiced) or restores it to 'Confirmed'.
     * Optionally records (or clears on restore) a superseded_reason audit note.
     */
    static async updateSupplierInvoiceStatus(
        id: string,
        status: 'Superseded' | 'Confirmed',
        supersededReason?: string | null
    ): Promise<boolean> {
        const supabase = createAdminClient();
        const payload: Record<string, any> = {
            status,
            updated_at: new Date().toISOString(),
        };
        if (status === 'Superseded' && supersededReason !== undefined) {
            payload.superseded_reason = supersededReason && supersededReason.trim() ? supersededReason.trim() : null;
        } else if (status === 'Confirmed') {
            payload.superseded_reason = null;
        }

        let { error } = await supabase
            .from('supplier_invoices')
            .update(payload)
            .eq('id', id);

        if (error && (error.code === '42703' || error.code === 'PGRST204') && String(error.message || '').includes('superseded_reason')) {
            if (status === 'Superseded' && supersededReason && supersededReason.trim()) {
                throw new Error("Column 'superseded_reason' is missing. Please run data/migrations/add_superseded_reason_to_supplier_invoices.sql in Supabase SQL Editor.");
            }
            // Retry without superseded_reason if no reason was provided
            const retry = await supabase
                .from('supplier_invoices')
                .update({ status, updated_at: payload.updated_at })
                .eq('id', id);
            error = retry.error;
        }

        if (error) {
            if (error.code === '23514' && status === 'Superseded') {
                throw new Error("Database constraint rejected 'Superseded'. Please run data/migrations/add_superseded_to_supplier_invoices_status.sql in Supabase SQL Editor.");
            }
            throw error;
        }
        return true;
    }

    /**
     * Deletes a supplier invoice, its items, and associated payments.
     */
    static async deleteSupplierInvoice(id: string): Promise<boolean> {
        const supabase = createAdminClient();

        // 1. Delete associated payments disabursed against this invoice
        const { error: payError } = await supabase
            .from('supplier_payments')
            .delete()
            .eq('supplier_invoice_id', id);
        if (payError) throw payError;

        // 2. Delete associated invoice items
        const { error: itemsError } = await supabase
            .from('supplier_invoice_items')
            .delete()
            .eq('supplier_invoice_id', id);
        if (itemsError) throw itemsError;

        // 3. Delete the invoice itself
        const { error: invError } = await supabase
            .from('supplier_invoices')
            .delete()
            .eq('id', id);
        if (invError) throw invError;

        return true;
    }

    /**
     * Aggregates itinerary data and creates Draft POs in the database.
     */
    static async syncItineraryToRelationalPOs(tourId: string, itinerary: any[]) {
        // This function will be called from a server action.
        // It should identify unique vendors and create draft POs if they don't exist.
        // For simplicity in this first pass, we will let the UI handle the "mapping" 
        // and send the PO objects to savePurchaseOrder.
    }

    /**
     * Updates the purchase order status and sent tracking fields.
     */
    static async updatePOEmailSentStatus(poId: string, email: string, name: string | null, date: string): Promise<boolean> {
        const supabase = createAdminClient();
        const { error } = await supabase
            .from('purchase_orders')
            .update({
                status: 'Sent',
                sent_email: email,
                sent_to_name: name,
                sent_date: date
            })
            .eq('id', poId);

        if (error) throw error;
        return true;
    }

    /**
     * Cancels a purchase order and appends the cancellation reason to internal_notes.
     */
    static async cancelPurchaseOrder(poId: string, reason: string): Promise<boolean> {
        const supabase = createAdminClient();
        const { data: existing } = await supabase
            .from('purchase_orders')
            .select('internal_notes, daily_activity_vendor_id')
            .eq('id', poId)
            .maybeSingle();

        const stamp = new Date().toISOString().slice(0, 10);
        const noteLine = `[Cancelled ${stamp}]: ${reason?.trim() || 'Cancelled by operations'}`;
        const combinedNotes = existing?.internal_notes
            ? `${existing.internal_notes}\n${noteLine}`
            : noteLine;

        const { error } = await supabase
            .from('purchase_orders')
            .update({
                status: 'Cancelled',
                internal_notes: combinedNotes,
                updated_at: new Date().toISOString(),
            })
            .eq('id', poId);

        if (error) throw error;

        if (existing?.daily_activity_vendor_id) {
            await supabase
                .from('tour_rfq_emails')
                .update({ status: 'Cancelled', selected_vendor: false })
                .eq('id', existing.daily_activity_vendor_id);
        }

        return true;
    }

    /**
     * Updates specific details (status, notes, discounts, tax, and acceptance details) of an existing PO.
     */
    static async updatePurchaseOrderDetails(poId: string, updates: any): Promise<boolean> {
        const supabase = createAdminClient();
        
        // Strip out generated or immutable fields
        delete updates.balance_payable;
        delete updates.id;
        delete updates.created_at;
        delete updates.updated_at;
        
        const { error } = await supabase
            .from('purchase_orders')
            .update(updates)
            .eq('id', poId);
            
        if (error) throw error;
        return true;
    }

    /**
     * Adds a post-tour extra / variation line item directly onto an existing Accepted PO
     * (preserving the original PO number and all recorded advance payments).
     * Optionally creates a separate Supplementary Customer Invoice when charged to the guest.
     */
    static async addPoVariationLine(params: {
        poId: string;
        description: string;
        supplierAmount: number;
        supplierCurrency: 'USD' | 'LKR';
        fxRate?: number;
        chargeMode: 'absorb' | 'charge_customer';
        customerChargedUsd?: number;
        notes?: string;
    }): Promise<{
        poId: string;
        poNumber: string;
        newTotalAmount: number;
        supplementaryInvoice: any | null;
    }> {
        const supabase = createAdminClient();
        const desc = String(params.description || '').trim();
        const supplierAmt = Number(params.supplierAmount);
        if (!desc) throw new Error('Variation description is required.');
        if (!Number.isFinite(supplierAmt) || supplierAmt <= 0) {
            throw new Error('Supplier contracted extra amount must be greater than 0.');
        }
        if (params.chargeMode === 'charge_customer') {
            const custAmt = Number(params.customerChargedUsd);
            if (!Number.isFinite(custAmt) || custAmt <= 0) {
                throw new Error('Customer charged amount (USD) must be greater than 0 when billing the customer.');
            }
        }

        const { data: po, error: poErr } = await supabase
            .from('purchase_orders')
            .select('id, tour_id, po_number, vendor_name, currency, subtotal, total_amount, discount, tax, status, internal_notes')
            .eq('id', params.poId)
            .single();

        if (poErr || !po) throw new Error('Purchase order not found.');
        if (po.status === 'Cancelled') {
            throw new Error('Cannot add a variation to a Cancelled PO.');
        }

        const poCurrency = (po.currency || 'USD').toUpperCase();
        const fx = Number(params.fxRate) > 0 ? Number(params.fxRate) : 300;

        let deltaInPoCurrency = supplierAmt;
        let amountLkr = supplierAmt;
        if (params.supplierCurrency === 'LKR') {
            amountLkr = supplierAmt;
            deltaInPoCurrency = poCurrency === 'LKR' ? supplierAmt : Number((supplierAmt / fx).toFixed(2));
        } else {
            amountLkr = Number((supplierAmt * fx).toFixed(2));
            deltaInPoCurrency = poCurrency === 'LKR' ? amountLkr : supplierAmt;
        }

        const stamp = new Date().toISOString().slice(0, 10);
        const billingTag =
            params.chargeMode === 'charge_customer'
                ? `Billed to Customer (USD ${Number(params.customerChargedUsd).toFixed(2)})`
                : 'Absorbed by Nilathra';

        const { error: itemErr } = await supabase
            .from('purchase_order_items')
            .insert({
                purchase_order_id: po.id,
                description: `[Post-Tour Extra] ${desc}`,
                service_date: stamp,
                quantity: 1,
                unit_price: deltaInPoCurrency,
                fx_rate: fx,
                unit_price_lkr: amountLkr,
                total_price_lkr: amountLkr,
                special_notes: [billingTag, params.notes?.trim() || null].filter(Boolean).join(' · '),
            });

        if (itemErr) throw new Error(itemErr.message);

        const newSubtotal = Number((Number(po.subtotal || 0) + deltaInPoCurrency).toFixed(2));
        const newTotal = Number((Number(po.total_amount || 0) + deltaInPoCurrency).toFixed(2));
        const auditNote = `[Variation ${stamp}]: ${desc} (+${poCurrency} ${deltaInPoCurrency.toFixed(2)} | ${billingTag})${params.notes?.trim() ? ` — ${params.notes.trim()}` : ''}`;
        const combinedNotes = po.internal_notes ? `${po.internal_notes}\n${auditNote}` : auditNote;

        const { error: updErr } = await supabase
            .from('purchase_orders')
            .update({
                subtotal: newSubtotal,
                total_amount: newTotal,
                internal_notes: combinedNotes,
                updated_at: new Date().toISOString(),
            })
            .eq('id', po.id);

        if (updErr) throw new Error(updErr.message);

        let supplementaryInvoice: any = null;
        if (params.chargeMode === 'charge_customer' && po.tour_id) {
            supplementaryInvoice = await CustomerInvoiceService.createSupplementaryInvoice({
                tourId: po.tour_id,
                description: desc,
                chargedAmountUsd: Number(params.customerChargedUsd),
                poNumber: po.po_number,
                vendorName: po.vendor_name,
                notes: params.notes,
            });
        }

        return {
            poId: po.id,
            poNumber: po.po_number,
            newTotalAmount: newTotal,
            supplementaryInvoice,
        };
    }

    /**
     * Global AP Control: returns active (non-Superseded) supplier invoice numbers linked to a PO item.
     */
    private static async getActiveInvoiceNumbersForPoItem(poItemId: string): Promise<string[]> {
        const supabase = createAdminClient();
        const { data: links, error } = await supabase
            .from('supplier_invoice_items')
            .select('supplier_invoice_id')
            .eq('purchase_order_item_id', poItemId);
        if (error || !links || links.length === 0) return [];

        const invIds = Array.from(new Set(links.map((l: any) => l.supplier_invoice_id).filter(Boolean)));
        if (invIds.length === 0) return [];

        const { data: invs } = await supabase
            .from('supplier_invoices')
            .select('invoice_number, status')
            .in('id', invIds);

        return (invs || [])
            .filter((i: any) => i.status !== 'Superseded')
            .map((i: any) => i.invoice_number || 'Active Invoice');
    }

    /**
     * Edits an uninvoiced PO Variation line item (only allowed while not matched to any active supplier invoice).
     * Automatically updates PO subtotal/total_amount and appends an audit trail entry to internal_notes.
     */
    static async updatePoVariationLine(params: {
        poId: string;
        itemId: string;
        description: string;
        supplierAmount: number;
        supplierCurrency: 'USD' | 'LKR';
        fxRate?: number;
        notes?: string;
    }): Promise<{ poId: string; newTotalAmount: number }> {
        const supabase = createAdminClient();
        const desc = (params.description || '').trim();
        if (!desc) throw new Error('Description is required.');
        const supplierAmt = Number(params.supplierAmount);
        if (!Number.isFinite(supplierAmt) || supplierAmt === 0) {
            throw new Error('Amount must be a non-zero number.');
        }

        const activeInvNums = await this.getActiveInvoiceNumbersForPoItem(params.itemId);
        if (activeInvNums.length > 0) {
            throw new Error(
                `Cannot edit: this variation is already matched to active invoice ${activeInvNums.join(', ')}. Under AP controls, mark that invoice Superseded first or add an offsetting Credit/Debit variation.`
            );
        }

        const [{ data: po, error: poErr }, { data: item, error: itemErr }] = await Promise.all([
            supabase
                .from('purchase_orders')
                .select('id, currency, subtotal, total_amount, status, internal_notes')
                .eq('id', params.poId)
                .single(),
            supabase
                .from('purchase_order_items')
                .select('id, purchase_order_id, description, quantity, unit_price, fx_rate, unit_price_lkr, total_price_lkr, special_notes')
                .eq('id', params.itemId)
                .single(),
        ]);

        if (poErr || !po) throw new Error('Purchase order not found.');
        if (itemErr || !item || item.purchase_order_id !== po.id) {
            throw new Error('Variation line item not found on this PO.');
        }
        if (po.status === 'Cancelled' || po.status === 'Completed') {
            throw new Error(`Cannot edit a variation on a ${po.status} PO.`);
        }

        const poCurrency = (po.currency || 'USD').toUpperCase();
        const fx = Number(params.fxRate) > 0 ? Number(params.fxRate) : (Number(item.fx_rate) || 300);

        let newInPoCurrency = supplierAmt;
        let newLkr = supplierAmt;
        if (params.supplierCurrency === 'LKR') {
            newLkr = supplierAmt;
            newInPoCurrency = poCurrency === 'LKR' ? supplierAmt : Number((supplierAmt / fx).toFixed(2));
        } else {
            newLkr = Number((supplierAmt * fx).toFixed(2));
            newInPoCurrency = poCurrency === 'LKR' ? newLkr : supplierAmt;
        }

        const oldInPoCurrency = Number(item.unit_price || 0) * Number(item.quantity || 1);
        const delta = Number((newInPoCurrency - oldInPoCurrency).toFixed(2));
        const formattedDesc = desc.startsWith('[Post-Tour Extra]') ? desc : `[Post-Tour Extra] ${desc}`;

        const { error: updItemErr } = await supabase
            .from('purchase_order_items')
            .update({
                description: formattedDesc,
                quantity: 1,
                unit_price: newInPoCurrency,
                fx_rate: fx,
                unit_price_lkr: newLkr,
                total_price_lkr: newLkr,
                special_notes: params.notes !== undefined ? (params.notes.trim() || null) : item.special_notes,
            })
            .eq('id', item.id);

        if (updItemErr) throw new Error(updItemErr.message);

        const newSubtotal = Number((Number(po.subtotal || 0) + delta).toFixed(2));
        const newTotal = Number((Number(po.total_amount || 0) + delta).toFixed(2));
        const stamp = new Date().toISOString().slice(0, 10);
        const auditNote = `[Variation Edited ${stamp}]: ${desc} (${poCurrency} ${oldInPoCurrency.toFixed(2)} -> ${newInPoCurrency.toFixed(2)})`;
        const combinedNotes = po.internal_notes ? `${po.internal_notes}\n${auditNote}` : auditNote;

        const { error: updPoErr } = await supabase
            .from('purchase_orders')
            .update({
                subtotal: newSubtotal,
                total_amount: newTotal,
                internal_notes: combinedNotes,
                updated_at: new Date().toISOString(),
            })
            .eq('id', po.id);

        if (updPoErr) throw new Error(updPoErr.message);

        return { poId: po.id, newTotalAmount: newTotal };
    }

    /**
     * Deletes an uninvoiced PO Variation line item (only allowed while not matched to any active supplier invoice).
     * Automatically reverses its amount from PO subtotal/total_amount and records an audit note.
     */
    static async deletePoVariationLine(poId: string, itemId: string): Promise<{ poId: string; newTotalAmount: number }> {
        const supabase = createAdminClient();
        const activeInvNums = await this.getActiveInvoiceNumbersForPoItem(itemId);
        if (activeInvNums.length > 0) {
            throw new Error(
                `Cannot delete: this variation is already matched to active invoice ${activeInvNums.join(', ')}. Under AP controls, mark that invoice Superseded first or add an offsetting Credit variation.`
            );
        }

        const [{ data: po, error: poErr }, { data: item, error: itemErr }] = await Promise.all([
            supabase
                .from('purchase_orders')
                .select('id, currency, subtotal, total_amount, status, internal_notes')
                .eq('id', poId)
                .single(),
            supabase
                .from('purchase_order_items')
                .select('id, purchase_order_id, description, quantity, unit_price')
                .eq('id', itemId)
                .single(),
        ]);

        if (poErr || !po) throw new Error('Purchase order not found.');
        if (itemErr || !item || item.purchase_order_id !== po.id) {
            throw new Error('Variation line item not found on this PO.');
        }
        if (po.status === 'Cancelled' || po.status === 'Completed') {
            throw new Error(`Cannot delete a variation on a ${po.status} PO.`);
        }

        const oldInPoCurrency = Number(item.unit_price || 0) * Number(item.quantity || 1);
        const { error: delErr } = await supabase
            .from('purchase_order_items')
            .delete()
            .eq('id', item.id);
        if (delErr) throw new Error(delErr.message);

        const newSubtotal = Number((Number(po.subtotal || 0) - oldInPoCurrency).toFixed(2));
        const newTotal = Number((Number(po.total_amount || 0) - oldInPoCurrency).toFixed(2));
        const stamp = new Date().toISOString().slice(0, 10);
        const poCurrency = (po.currency || 'USD').toUpperCase();
        const auditNote = `[Variation Removed ${stamp}]: ${item.description} (-${poCurrency} ${oldInPoCurrency.toFixed(2)})`;
        const combinedNotes = po.internal_notes ? `${po.internal_notes}\n${auditNote}` : auditNote;

        const { error: updPoErr } = await supabase
            .from('purchase_orders')
            .update({
                subtotal: newSubtotal,
                total_amount: newTotal,
                internal_notes: combinedNotes,
                updated_at: new Date().toISOString(),
            })
            .eq('id', po.id);

        if (updPoErr) throw new Error(updPoErr.message);

        return { poId: po.id, newTotalAmount: newTotal };
    }

    /**
     * Raises a brand-new standalone Hotel PO (e.g., guest adds an extra night at a new hotel)
     * marked Accepted immediately for Finance Controlling, and optionally creates a separate
     * Supplementary Customer Invoice (-SUP) in Collect Tourist Payment without touching
     * any existing PO or original paid tour invoice.
     */
    static async createSupplementaryHotelPo(params: {
        tourId: string;
        hotelId?: string | null;
        hotelName: string;
        checkInDate: string;
        nights: number;
        rooms: number;
        roomAndMealDetails?: string;
        contractedRatePerRoomNight: number;
        supplierCurrency: 'USD' | 'LKR';
        fxRate?: number;
        chargeMode: 'absorb' | 'charge_customer';
        customerChargedUsd?: number;
        notes?: string;
    }): Promise<{
        poId: string;
        poNumber: string;
        totalAmount: number;
        currency: 'USD' | 'LKR';
        supplementaryInvoice: any | null;
    }> {
        const supabase = createAdminClient();
        const hotelName = String(params.hotelName || '').trim();
        const nights = Math.max(1, Math.floor(Number(params.nights) || 1));
        const rooms = Math.max(1, Math.floor(Number(params.rooms) || 1));
        const unitRate = Number(params.contractedRatePerRoomNight);

        if (!params.tourId) throw new Error('Tour ID is required.');
        if (!hotelName) throw new Error('Hotel name is required.');
        if (!params.checkInDate) throw new Error('Check-in date is required.');
        if (!Number.isFinite(unitRate) || unitRate <= 0) {
            throw new Error('Contracted rate per room per night must be greater than 0.');
        }
        if (params.chargeMode === 'charge_customer') {
            const custAmt = Number(params.customerChargedUsd);
            if (!Number.isFinite(custAmt) || custAmt <= 0) {
                throw new Error('Customer charged amount (USD) must be greater than 0 when billing the guest.');
            }
        }

        let vendorAddress = '';
        let vendorPhone = '';
        let vendorEmail = '';
        if (params.hotelId) {
            const { data: h } = await supabase
                .from('hotels')
                .select('address, phone, reservation_email, email')
                .eq('id', params.hotelId)
                .maybeSingle();
            if (h) {
                vendorAddress = h.address || '';
                vendorPhone = h.phone || '';
                vendorEmail = h.reservation_email || h.email || '';
            }
        }

        const poNumber = await PoNumberService.getNextPoNumber('hotel');
        const qty = rooms * nights;
        const totalInCurrency = Number((qty * unitRate).toFixed(2));
        const fx = Number(params.fxRate) > 0 ? Number(params.fxRate) : 300;
        const unitLkr = params.supplierCurrency === 'LKR' ? unitRate : Number((unitRate * fx).toFixed(2));
        const totalLkr = Number((qty * unitLkr).toFixed(2));
        const nowIso = new Date().toISOString();
        const stamp = nowIso.slice(0, 10);

        const billingTag =
            params.chargeMode === 'charge_customer'
                ? `Billed to Customer (USD ${Number(params.customerChargedUsd).toFixed(2)})`
                : 'Absorbed by Nilathra';

        const staySummary = [
            `${hotelName}`,
            `${nights} Night${nights > 1 ? 's' : ''}, ${rooms} Room${rooms > 1 ? 's' : ''}`,
            params.roomAndMealDetails?.trim() || null,
            `Check-in ${params.checkInDate}`,
        ]
            .filter(Boolean)
            .join(' · ');

        const internalNotes = `[Supplementary Extra Hotel PO ${stamp}]: ${staySummary} | ${billingTag}${params.notes?.trim() ? ` — ${params.notes.trim()}` : ''}`;

        const { data: createdPo, error: poErr } = await supabase
            .from('purchase_orders')
            .insert({
                tour_id: params.tourId,
                po_number: poNumber,
                po_date: stamp,
                hotel_id: params.hotelId || null,
                vendor_type: 'hotel',
                vendor_name: hotelName,
                vendor_address: vendorAddress || null,
                vendor_phone: vendorPhone || null,
                vendor_email: vendorEmail || null,
                currency: params.supplierCurrency,
                status: 'Accepted',
                subtotal: totalInCurrency,
                discount: 0,
                tax: 0,
                total_amount: totalInCurrency,
                advance_paid: 0,
                internal_notes: internalNotes,
                vendor_notes: params.notes?.trim() || null,
                informed_by_name: 'Supplementary Extra Hotel Stay',
                informed_date: nowIso,
            })
            .select('id, po_number')
            .single();

        if (poErr || !createdPo) {
            throw new Error(poErr?.message || 'Failed to create supplementary hotel PO.');
        }

        // Insert unit-based line item (omit generated total_price so Postgres computes quantity * unit_price)
        const { error: itemErr } = await supabase
            .from('purchase_order_items')
            .insert({
                purchase_order_id: createdPo.id,
                description: `[Extra Hotel Stay] ${staySummary}`,
                service_date: params.checkInDate,
                quantity: qty,
                unit_price: unitRate,
                fx_rate: fx,
                unit_price_lkr: unitLkr,
                total_price_lkr: totalLkr,
                special_notes: [billingTag, params.notes?.trim() || null].filter(Boolean).join(' · '),
            });

        if (itemErr) {
            throw new Error(itemErr.message);
        }

        let supplementaryInvoice: any = null;
        if (params.chargeMode === 'charge_customer') {
            supplementaryInvoice = await CustomerInvoiceService.createSupplementaryInvoice({
                tourId: params.tourId,
                description: `Extra Hotel Stay: ${staySummary}`,
                chargedAmountUsd: Number(params.customerChargedUsd),
                poNumber: createdPo.po_number,
                vendorName: hotelName,
                notes: params.notes,
            });
        }

        return {
            poId: createdPo.id,
            poNumber: createdPo.po_number,
            totalAmount: totalInCurrency,
            currency: params.supplierCurrency,
            supplementaryInvoice,
        };
    }
}
