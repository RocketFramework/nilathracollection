import type {
    WorkflowAlertEvalContext,
    WorkflowAlertResultDTO,
    WorkflowAlertRuleDefinition,
    WorkflowAlertSeverity,
} from '@/dtos/workflow-alert.dto';

function computeCustomerNetBalance(ctx: WorkflowAlertEvalContext) {
    const activeInvs = (ctx.customerInvoices || []).filter((i: any) => i.status !== 'Cancelled');
    if (activeInvs.length === 0) return { hasInvoices: false, rawBalance: 0, unpaidSupplementaryCount: 0 };

    const combinedBilled = Number(
        activeInvs.reduce((s: number, i: any) => s + Number(i.amount || 0), 0).toFixed(2)
    );
    const invoicePaid = activeInvs.reduce(
        (s: number, i: any) =>
            s + (i.payments || []).reduce((ps: number, pay: any) => ps + ctx.getPaymentAmountInUSD(pay), 0),
        0
    );
    const advancePaid = (ctx.customerAdvancePayments || []).reduce(
        (s: number, pay: any) => s + ctx.getPaymentAmountInUSD(pay),
        0
    );
    const rawBalance = Number((combinedBilled - invoicePaid - advancePaid).toFixed(2));

    const unpaidSupplementaryCount = activeInvs.filter((inv: any) => {
        const isSup =
            String(inv.invoice_number || '').endsWith('-SUP') ||
            String(inv.agency_note || '').toLowerCase().includes('supplementary');
        if (!isSup) return false;
        const paid = (inv.payments || []).reduce((ps: number, pay: any) => ps + ctx.getPaymentAmountInUSD(pay), 0);
        return Number(inv.amount || 0) - paid > 0.01;
    }).length;

    return { hasInvoices: true, rawBalance, unpaidSupplementaryCount };
}

function findOverdueHotelPoInvoices(ctx: WorkflowAlertEvalContext, minDays: number) {
    const nowMs = Date.now();
    const hotelPos = (ctx.purchaseOrders || []).filter(
        (po: any) => po.vendor_type === 'hotel' && po.status === 'Accepted'
    );
    const overdue: Array<{ poNumber: string; hotelName: string; days: number }> = [];

    for (const po of hotelPos) {
        const activeInvs = (po.invoices || []).filter((inv: any) => inv.status !== 'Superseded');
        const hasTalliedUploaded = activeInvs.some(
            (inv: any) => Boolean(inv.attachment_url) && Boolean(inv.is_tallied)
        );
        if (hasTalliedUploaded) continue;

        const matchingRfp = (ctx.rfpEmails || []).find(
            (e: any) =>
                (e.purchase_order_id === po.id || (po.po_block_id && e.po_block_id === po.po_block_id)) &&
                (e.status === 'Selected' || e.selected_vendor)
        );
        const rawDate = po.informed_date || matchingRfp?.sent_at || po.sent_date || po.created_at;
        if (!rawDate) continue;
        const ts = new Date(rawDate).getTime();
        if (Number.isNaN(ts)) continue;
        const days = Math.floor((nowMs - ts) / (1000 * 60 * 60 * 24));
        if (days >= minDays) {
            overdue.push({
                poNumber: po.po_number,
                hotelName: po.vendor_name || 'Hotel',
                days,
            });
        }
    }
    return overdue;
}

export function evaluateCompanionsStatus(touristData: any): {
    totalPax: number;
    expectedCompanions: number;
    filledCompanions: number;
    leadComplete: boolean;
    isComplete: boolean;
    missingSummary: string;
} {
    const adults = Number(touristData?.preferences?.adults ?? 1);
    const children = Number(touristData?.preferences?.children ?? 0);
    const infants = Number(touristData?.preferences?.infants ?? 0);
    const totalPax = Math.max(1, adults + children + infants);
    const expectedCompanions = Math.max(0, totalPax - 1);

    const leadName = `${touristData?.profile?.first_name || ''} ${touristData?.profile?.last_name || ''}`.trim();
    const leadPassport = String(touristData?.profile?.passport_number || '').trim();
    const leadComplete = Boolean(leadName && leadPassport);

    const team: any[] = Array.isArray(touristData?.team) ? touristData.team : [];
    const filledCompanions = team.filter((m: any) => {
        const hasName = Boolean(String(m?.full_name || '').trim());
        const hasPassport = Boolean(String(m?.passport_number || '').trim());
        return hasName && hasPassport;
    }).length;

    const isComplete = leadComplete && (expectedCompanions === 0 || filledCompanions >= expectedCompanions);
    const missingParts: string[] = [];
    if (!leadComplete) {
        missingParts.push(!leadName ? 'Primary guest name' : 'Primary guest passport');
    }
    if (expectedCompanions > 0 && filledCompanions < expectedCompanions) {
        missingParts.push(`${expectedCompanions - filledCompanions} of ${expectedCompanions} companion(s) missing name/passport`);
    }

    return {
        totalPax,
        expectedCompanions,
        filledCompanions,
        leadComplete,
        isComplete,
        missingSummary: missingParts.join('; '),
    };
}

export function hasSharedGuestDetailsForHotel(
    po: { po_block_id?: string | null; hotel_id?: string | null; vendor_id?: string | null; vendor_name?: string | null },
    rfqEmails: any[]
): boolean {
    const targetHotelId = po.hotel_id || po.vendor_id || null;
    const targetBlockId = po.po_block_id || null;
    return (rfqEmails || []).some((e: any) => {
        const subj = String(e.subject || '').toLowerCase();
        const hasXlsx = Array.isArray(e.attachments) && e.attachments.some((a: any) => String(a?.filename || '').toLowerCase().endsWith('.xlsx'));
        const isGuestDetailsEmail = subj.includes('guest details') || subj.includes('rooming list') || hasXlsx;
        if (!isGuestDetailsEmail) return false;
        if (targetBlockId && e.po_block_id === targetBlockId) return true;
        if (targetHotelId && e.vendor_id === targetHotelId) return true;
        return false;
    });
}

/**
 * Central registry of all tour workflow step notifications.
 * To add a new notification, append a rule definition here — it will automatically appear
 * in the Admin Settings toggle screen (/admin/settings/workflow-notifications) and on its
 * target step in the tour sidebar.
 */
export const WORKFLOW_ALERT_RULES: WorkflowAlertRuleDefinition[] = [
    // ── Collect Tourist Payment ──────────────────────────────────────────────
    {
        ruleKey: 'payment.guest_due_before_start',
        stepId: 'payment-receive',
        stepLabel: 'Collect Tourist Payment',
        name: 'Guest Payment Due Before Tour Start',
        description: 'Alerts when a customer invoice has an unpaid balance before the tour start date.',
        defaultEnabled: true,
        hasThresholdDays: false,
        defaultThresholdDays: null,
        severityLabel: 'Warning (Amber)',
        evaluate: (ctx) => {
            const { hasInvoices, rawBalance, unpaidSupplementaryCount } = computeCustomerNetBalance(ctx);
            if (!hasInvoices || rawBalance <= 0.01) return null;
            if (ctx.startDateStr && ctx.todayStr >= ctx.startDateStr) return null; // Handled by overdue rule

            const formatted = rawBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            const extraSuffix = unpaidSupplementaryCount > 0
                ? ` (includes ${unpaidSupplementaryCount} extra/supplementary invoice${unpaidSupplementaryCount > 1 ? 's' : ''})`
                : '';

            return {
                ruleKey: 'payment.guest_due_before_start',
                stepId: 'payment-receive',
                severity: 'warning',
                title: 'Guest Payment Due Before Tour Start',
                message: `Guest payment of USD ${formatted} must be collected before the tour starts${ctx.startDateStr ? ` (${ctx.startDateStr})` : ''}${extraSuffix}.`,
            };
        },
    },
    {
        ruleKey: 'payment.guest_overdue_after_start',
        stepId: 'payment-receive',
        stepLabel: 'Collect Tourist Payment',
        name: 'Overdue Guest Payment After Tour Start',
        description: 'Urgent red alert when the tour has already started and the customer still has an unpaid balance (including post-tour extra invoices).',
        defaultEnabled: true,
        hasThresholdDays: false,
        defaultThresholdDays: null,
        severityLabel: 'Urgent (Red)',
        evaluate: (ctx) => {
            const { hasInvoices, rawBalance, unpaidSupplementaryCount } = computeCustomerNetBalance(ctx);
            if (!hasInvoices || rawBalance <= 0.01) return null;
            if (!ctx.startDateStr || ctx.todayStr < ctx.startDateStr) return null;

            const formatted = rawBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            const extraSuffix = unpaidSupplementaryCount > 0
                ? ` (includes ${unpaidSupplementaryCount} extra/supplementary invoice${unpaidSupplementaryCount > 1 ? 's' : ''})`
                : '';

            return {
                ruleKey: 'payment.guest_overdue_after_start',
                stepId: 'payment-receive',
                severity: 'urgent',
                title: 'Overdue Guest Payment',
                message: `Unpaid balance after tour start (${ctx.startDateStr}): USD ${formatted} still pending collection${extraSuffix}.`,
            };
        },
    },
    {
        ruleKey: 'payment.guest_refund_before_end',
        stepId: 'payment-receive',
        stepLabel: 'Collect Tourist Payment',
        name: 'Guest Refund Due Before Tour End',
        description: 'Alerts when a negative Credit / Adjustment Statement leaves a refund owed to the guest before the final date of the tour.',
        defaultEnabled: true,
        hasThresholdDays: false,
        defaultThresholdDays: null,
        severityLabel: 'Refund (Indigo)',
        evaluate: (ctx) => {
            const { hasInvoices, rawBalance } = computeCustomerNetBalance(ctx);
            if (!hasInvoices || rawBalance >= -0.01) return null;
            if (ctx.endDateStr && ctx.todayStr > ctx.endDateStr) return null; // Handled by overdue refund rule

            const formatted = Math.abs(rawBalance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            return {
                ruleKey: 'payment.guest_refund_before_end',
                stepId: 'payment-receive',
                severity: 'refund',
                title: 'Guest Refund Due Before Tour End',
                message: `Customer refund of USD ${formatted} must be disbursed & shared with the guest before the final date of the tour${ctx.endDateStr ? ` (${ctx.endDateStr})` : ''}.`,
            };
        },
    },
    {
        ruleKey: 'payment.guest_refund_overdue',
        stepId: 'payment-receive',
        stepLabel: 'Collect Tourist Payment',
        name: 'Overdue Guest Refund After Tour End',
        description: 'Urgent red alert when a customer refund was not disbursed before the final date of the tour.',
        defaultEnabled: true,
        hasThresholdDays: false,
        defaultThresholdDays: null,
        severityLabel: 'Urgent (Red)',
        evaluate: (ctx) => {
            const { hasInvoices, rawBalance } = computeCustomerNetBalance(ctx);
            if (!hasInvoices || rawBalance >= -0.01) return null;
            if (!ctx.endDateStr || ctx.todayStr <= ctx.endDateStr) return null;

            const formatted = Math.abs(rawBalance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            return {
                ruleKey: 'payment.guest_refund_overdue',
                stepId: 'payment-receive',
                severity: 'urgent',
                title: 'Overdue Guest Refund',
                message: `OVERDUE REFUND: USD ${formatted} was due to the guest before the tour ended on ${ctx.endDateStr}. Refund and share signed voucher immediately.`,
            };
        },
    },

    // ── Finance Controlling ──────────────────────────────────────────────────
    {
        ruleKey: 'finance.hotel_unpaid_before_checkin',
        stepId: 'finance-controlling',
        stepLabel: 'Finance Controlling',
        name: 'Hotel Payment Not Fully Done Before Check-in',
        description: 'Alerts on Finance Controlling when any Accepted hotel PO still has a balance payable before (or past) its check-in date.',
        defaultEnabled: true,
        hasThresholdDays: false,
        defaultThresholdDays: null,
        severityLabel: 'Amber / Red on Check-in',
        evaluate: (ctx) => {
            const hotelPos = (ctx.purchaseOrders || []).filter(
                (po: any) => po.vendor_type === 'hotel' && po.status === 'Accepted'
            );
            if (hotelPos.length === 0) return null;

            const unpaid: Array<{ poNumber: string; hotelName: string; checkIn: string; balanceLkr: number; isOverdue: boolean }> = [];

            for (const po of hotelPos) {
                const poItems: any[] = po.items || [];
                const agreedLkr =
                    poItems.length > 0 && poItems.every((i: any) => i.total_price_lkr != null)
                        ? poItems.reduce((sum: number, i: any) => sum + Number(i.total_price_lkr || 0), 0)
                        : null;
                const poValLkr =
                    po.currency === 'LKR'
                        ? Number(po.total_amount || 0)
                        : agreedLkr !== null
                            ? agreedLkr
                            : Number(po.total_amount || 0) * ctx.activeUsdLkrRate;

                const advPays = po.advance_payments || [];
                const invPays = (po.invoices || []).flatMap((inv: any) => inv.payments || []);
                const totalPaidLkr = [...advPays, ...invPays].reduce(
                    (sum: number, pay: any) => sum + Number(pay.amount || 0) * Number(pay.exchange_rate || 1.0),
                    0
                );
                const balanceLkr = Number((poValLkr - totalPaidLkr).toFixed(2));
                if (balanceLkr <= 50) continue;

                const matchedBlock = (ctx.poBlocks || []).find((b: any) => b.id === po.po_block_id);
                const blockDates = (matchedBlock?.daily_activities || [])
                    .filter((a: any) => a.activity_type === 'sleep')
                    .map((a: any) => String(a.service_date || a.tour_itineraries?.date || '').slice(0, 10))
                    .filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d))
                    .sort();
                const fallbackDates = (ctx.dbActivities || [])
                    .filter((a: any) => a.activity_type === 'sleep' && po.hotel_id && a.hotel_id === po.hotel_id)
                    .map((a: any) => String(a.service_date || a.tour_itineraries?.date || '').slice(0, 10))
                    .filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d))
                    .sort();
                const checkIn = blockDates[0] || fallbackDates[0] || '';
                const isOverdue = Boolean(checkIn && ctx.todayStr >= checkIn);

                unpaid.push({
                    poNumber: po.po_number,
                    hotelName: po.vendor_name || 'Hotel',
                    checkIn,
                    balanceLkr,
                    isOverdue,
                });
            }

            if (unpaid.length === 0) return null;
            const hasOverdue = unpaid.some((h) => h.isOverdue);

            return {
                ruleKey: 'finance.hotel_unpaid_before_checkin',
                stepId: 'finance-controlling',
                severity: hasOverdue ? 'urgent' : 'warning',
                title: hasOverdue ? 'Hotel Payment Overdue (Check-in Reached)' : 'Hotel Payment Pending Before Check-in',
                message: `${unpaid.length} hotel${unpaid.length > 1 ? 's' : ''} not fully paid before check-in.`,
                count: unpaid.length,
                details: unpaid.map((h) => ({
                    label: `${h.hotelName} (${h.poNumber})`,
                    subtext: `${h.checkIn ? `Check-in ${h.checkIn} · ` : ''}LKR ${h.balanceLkr.toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} due`,
                })),
            };
        },
    },
    {
        ruleKey: 'finance.hotel_invoice_overdue',
        stepId: 'finance-controlling',
        stepLabel: 'Finance Controlling',
        name: 'Hotel PO Missing Tallied Invoice',
        description: 'Alerts when an Accepted hotel PO has gone past the configured number of days without a tallied & uploaded supplier invoice.',
        defaultEnabled: true,
        hasThresholdDays: true,
        defaultThresholdDays: 3,
        severityLabel: 'Warning (Amber)',
        evaluate: (ctx, thresholdDays) => {
            const minDays = thresholdDays != null && thresholdDays > 0 ? thresholdDays : 3;
            const overdue = findOverdueHotelPoInvoices(ctx, minDays);
            if (overdue.length === 0) return null;

            return {
                ruleKey: 'finance.hotel_invoice_overdue',
                stepId: 'finance-controlling',
                severity: 'warning',
                title: `Hotel Invoice Overdue (${minDays}+ Days)`,
                message: `${overdue.length} hotel PO${overdue.length > 1 ? 's' : ''} missing a tallied & uploaded invoice after ${minDays}+ days.`,
                count: overdue.length,
                details: overdue.map((o) => ({
                    label: `${o.hotelName} (${o.poNumber})`,
                    subtext: `${o.days} day${o.days === 1 ? '' : 's'} since selected`,
                })),
            };
        },
    },
    {
        ruleKey: 'finance.hotel_docs_missing_before_tour',
        stepId: 'finance-controlling',
        stepLabel: 'Finance Controlling',
        name: 'Hotel Confirmation No. or Invoice Missing Before Tour Start',
        description: 'Red alert within the configured days before tour start (default 14 days / 2 weeks) if any Accepted hotel booking is missing a Confirmation Number and/or an uploaded invoice.',
        defaultEnabled: true,
        hasThresholdDays: true,
        defaultThresholdDays: 14,
        severityLabel: 'Urgent (Red)',
        evaluate: (ctx, thresholdDays) => {
            if (!ctx.startDateStr) return null;
            const leadDays = thresholdDays != null && thresholdDays > 0 ? thresholdDays : 14;
            const startMs = new Date(`${ctx.startDateStr}T00:00:00`).getTime();
            const todayMs = new Date(`${ctx.todayStr}T00:00:00`).getTime();
            if (Number.isNaN(startMs) || Number.isNaN(todayMs)) return null;

            const daysUntilStart = Math.ceil((startMs - todayMs) / (1000 * 60 * 60 * 24));
            if (daysUntilStart > leadDays) return null;

            const hotelPos = (ctx.purchaseOrders || []).filter(
                (po: any) => po.vendor_type === 'hotel' && po.status === 'Accepted'
            );
            if (hotelPos.length === 0) return null;

            const missingDocs: Array<{ poNumber: string; hotelName: string; missingLabel: string }> = [];

            for (const po of hotelPos) {
                const hasConfNo = Boolean(String(po.confirmation_number || '').trim());
                const activeInvs = (po.invoices || []).filter((inv: any) => inv.status !== 'Superseded');
                const hasUploadedInv = activeInvs.some((inv: any) => Boolean(inv.attachment_url));

                if (!hasConfNo || !hasUploadedInv) {
                    const missingParts: string[] = [];
                    if (!hasConfNo) missingParts.push('Confirmation No.');
                    if (!hasUploadedInv) missingParts.push('Uploaded Invoice');
                    missingDocs.push({
                        poNumber: po.po_number,
                        hotelName: po.vendor_name || 'Hotel',
                        missingLabel: `Missing ${missingParts.join(' & ')}`,
                    });
                }
            }

            if (missingDocs.length === 0) return null;

            const timingText = daysUntilStart <= 0
                ? `Tour started (${ctx.startDateStr})`
                : `Tour starts in ${daysUntilStart} day${daysUntilStart === 1 ? '' : 's'} (${ctx.startDateStr})`;

            return {
                ruleKey: 'finance.hotel_docs_missing_before_tour',
                stepId: 'finance-controlling',
                severity: 'urgent',
                title: `Missing Hotel Confirmation / Invoice (≤${leadDays}d to Start)`,
                message: `${timingText}: ${missingDocs.length} hotel booking${missingDocs.length > 1 ? 's' : ''} missing Confirmation No. and/or uploaded invoice.`,
                count: missingDocs.length,
                details: missingDocs.map((m) => ({
                    label: `${m.hotelName} (${m.poNumber})`,
                    subtext: m.missingLabel,
                })),
            };
        },
    },
    {
        ruleKey: 'finance.misc_expense_docs_missing',
        stepId: 'finance-controlling',
        stepLabel: 'Finance Controlling',
        name: 'Miscellaneous Expenses Missing Signed Voucher / Bill or Receipt / Slip',
        description: 'Alerts on Finance Controlling when any Miscellaneous Expense item is missing an uploaded Signed Voucher / Direct Bill or Payment Receipt / Bank Slip.',
        defaultEnabled: true,
        hasThresholdDays: false,
        defaultThresholdDays: null,
        severityLabel: 'Warning (Amber)',
        evaluate: (ctx) => {
            const expenses = ctx.tourExpenses || [];
            if (expenses.length === 0) return null;

            const missingItems: Array<{ label: string; subtext: string }> = [];
            let latestMissingCreatedAt: string | null = null;
            for (const ex of expenses) {
                const hasVoucher = Boolean(String(ex?.signed_document_url || '').trim());
                const hasReceipt = Boolean(String(ex?.receipt_url || '').trim());
                if (hasVoucher && hasReceipt) continue;

                const exTs = ex?.created_at || ex?.updated_at || null;
                if (exTs && (!latestMissingCreatedAt || new Date(exTs).getTime() > new Date(latestMissingCreatedAt).getTime())) {
                    latestMissingCreatedAt = String(exTs);
                }

                const missingParts: string[] = [];
                if (!hasVoucher) missingParts.push('Signed Voucher / Bill');
                if (!hasReceipt) missingParts.push('Receipt / Slip');

                const expCode = `EXP-${String(ex?.id || '').slice(0, 8).toUpperCase()}`;
                const payee = String(ex?.paid_to || '').trim();
                const desc = String(ex?.description || ex?.category || 'Expense').trim();
                const label = payee ? `${expCode} · ${payee} (${desc})` : `${expCode} · ${desc}`;
                missingItems.push({
                    label,
                    subtext: `Missing ${missingParts.join(' & ')}`,
                });
            }

            if (missingItems.length === 0) return null;

            return {
                ruleKey: 'finance.misc_expense_docs_missing',
                stepId: 'finance-controlling',
                severity: 'warning',
                title: 'Miscellaneous Expenses Missing Proof Documents',
                message: `${missingItems.length} miscellaneous expense item${missingItems.length > 1 ? 's are' : ' is'} missing a Signed Voucher / Bill or Receipt / Payment Slip.`,
                count: missingItems.length,
                details: missingItems,
                latestItemAt: latestMissingCreatedAt,
            };
        },
    },

    // ── Hotel Selection ──────────────────────────────────────────────────────
    {
        ruleKey: 'hotel.po_invoice_overdue',
        stepId: 'hotel-selection',
        stepLabel: 'Hotel Selection',
        name: 'Hotel PO Follow-up (Invoice Not Received)',
        description: 'Flags Hotel Selection when a selected/accepted Hotel PO has waited past the threshold days without a tallied invoice uploaded.',
        defaultEnabled: true,
        hasThresholdDays: true,
        defaultThresholdDays: 3,
        severityLabel: 'Warning (Amber)',
        evaluate: (ctx, thresholdDays) => {
            const minDays = thresholdDays != null && thresholdDays > 0 ? thresholdDays : 3;
            const overdue = findOverdueHotelPoInvoices(ctx, minDays);
            if (overdue.length === 0) return null;

            return {
                ruleKey: 'hotel.po_invoice_overdue',
                stepId: 'hotel-selection',
                severity: 'warning',
                title: `Follow Up Hotel Invoice (${minDays}+ Days)`,
                message: `${overdue.length} hotel PO${overdue.length > 1 ? 's' : ''} still awaiting tallied invoice.`,
                count: overdue.length,
                details: overdue.map((o) => ({
                    label: `${o.hotelName} (${o.poNumber})`,
                    subtext: `${o.days} day${o.days === 1 ? '' : 's'} since selected`,
                })),
            };
        },
    },
    {
        ruleKey: 'hotel.companions_missing_for_po',
        stepId: 'hotel-selection',
        stepLabel: 'Hotel Selection',
        name: 'Collect Guest & Companion Details Once Hotel PO Created',
        description: 'Alerts when a Hotel PO has been created but the Companions section (name, age/DOB, couple/room preference, passport number) is not yet filled — reminds you to assign a task to the SPOC.',
        defaultEnabled: true,
        hasThresholdDays: false,
        defaultThresholdDays: null,
        severityLabel: 'Urgent (Red)',
        evaluate: (ctx) => {
            const activeHotelPos = (ctx.purchaseOrders || []).filter(
                (po: any) => po.vendor_type === 'hotel' && po.status !== 'Cancelled'
            );
            if (activeHotelPos.length === 0) return null;

            const comp = evaluateCompanionsStatus(ctx.touristData);
            if (comp.isComplete) return null;

            return {
                ruleKey: 'hotel.companions_missing_for_po',
                stepId: 'hotel-selection',
                severity: 'urgent',
                title: 'Guest & Companion Details Missing',
                message: `Hotel PO(s) created, but Tourist/Companion details are incomplete (${comp.missingSummary}). Assign a task to the SPOC to collect full details (name, age/DOB, couple/rooming, passport no.).`,
                count: Math.max(1, comp.expectedCompanions - comp.filledCompanions),
            };
        },
    },
    {
        ruleKey: 'hotel.share_guest_details_pending',
        stepId: 'hotel-selection',
        stepLabel: 'Hotel Selection',
        name: 'Share Guest Details With Hotel After PO & Companions Ready',
        description: 'Alerts when Companions are filled and a Hotel PO exists, but "Share Guest Details" has not been sent to one or more hotels yet.',
        defaultEnabled: true,
        hasThresholdDays: false,
        defaultThresholdDays: null,
        severityLabel: 'Warning (Amber)',
        evaluate: (ctx) => {
            const activeHotelPos = (ctx.purchaseOrders || []).filter(
                (po: any) => po.vendor_type === 'hotel' && po.status !== 'Cancelled'
            );
            if (activeHotelPos.length === 0) return null;

            const comp = evaluateCompanionsStatus(ctx.touristData);
            if (!comp.isComplete) return null;

            const unshared = activeHotelPos.filter(
                (po: any) => !hasSharedGuestDetailsForHotel(po, ctx.rfqEmails || [])
            );
            if (unshared.length === 0) return null;

            return {
                ruleKey: 'hotel.share_guest_details_pending',
                stepId: 'hotel-selection',
                severity: 'warning',
                title: 'Share Guest Details With Hotel',
                message: `Companion details are ready — click "Share Guest Details" for ${unshared.length} hotel${unshared.length > 1 ? 's' : ''}.`,
                count: unshared.length,
                details: unshared.map((po: any) => ({
                    label: `${po.vendor_name || 'Hotel'} (${po.po_number})`,
                    subtext: 'Rooming list / guest details not shared yet',
                })),
            };
        },
    },
];

const SEVERITY_PRIORITY: Record<WorkflowAlertSeverity, number> = {
    urgent: 4,
    refund: 3,
    warning: 2,
    info: 1,
};

export function getHighestAlertSeverity(alerts: WorkflowAlertResultDTO[]): WorkflowAlertSeverity {
    let best: WorkflowAlertSeverity = 'info';
    for (const a of alerts) {
        if (SEVERITY_PRIORITY[a.severity] > SEVERITY_PRIORITY[best]) {
            best = a.severity;
        }
    }
    return best;
}

export function evaluateWorkflowAlerts(
    ctx: WorkflowAlertEvalContext,
    configMap: Record<string, { enabled: boolean; thresholdDays: number | null }>
): Record<string, WorkflowAlertResultDTO[]> {
    const byStep: Record<string, WorkflowAlertResultDTO[]> = {};

    for (const rule of WORKFLOW_ALERT_RULES) {
        const cfg = configMap[rule.ruleKey];
        const enabled = cfg ? cfg.enabled : rule.defaultEnabled;
        if (!enabled) continue;

        const thresholdDays = cfg && cfg.thresholdDays !== undefined
            ? cfg.thresholdDays
            : (rule.defaultThresholdDays ?? null);

        try {
            const result = rule.evaluate(ctx, thresholdDays);
            if (result) {
                if (!byStep[rule.stepId]) byStep[rule.stepId] = [];
                byStep[rule.stepId].push(result);
            }
        } catch (err) {
            console.error(`Workflow alert rule "${rule.ruleKey}" failed:`, err);
        }
    }

    return byStep;
}
