'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, Mail, Sparkles, X } from 'lucide-react';
import {
    logRfqEmailAction,
    sendHotelCourtesyHoldEmailAction,
} from '@/actions/admin.actions';

export interface HotelRoomUpgradeModalProps {
    isOpen: boolean;
    onClose: () => void;
    tourId: string;
    tourCode?: string;
    guestName?: string;
    blockId: string;
    hotel: any;
    stays: any[];
    candidatePos: any[];
    agentName?: string;
    onSent: () => void;
}

type UpgradeMode = 'paid_quote' | 'complimentary_vip';

function computeStayDetails(stays: any[]) {
    const standardStays = (stays || []).filter((s: any) => !s?.is_custom_hotel_item && !s?.isCustomPO);
    const list = standardStays.length > 0 ? standardStays : stays || [];

    const dates = list
        .map((s: any) => s?.activity_date || s?.service_date || s?.tour_itineraries?.date)
        .filter(Boolean)
        .map((d: string) => String(d).slice(0, 10))
        .sort();

    let checkIn = 'TBC';
    let checkOut = 'TBC';
    let nights = list.length;

    if (dates.length > 0) {
        checkIn = dates[0];
        const last = new Date(`${dates[dates.length - 1]}T00:00:00Z`);
        last.setUTCDate(last.getUTCDate() + 1);
        checkOut = last.toISOString().slice(0, 10);
        nights = new Set(dates).size;
    }

    const roomCounts: Record<string, number> = {};
    const mealPlans = new Set<string>();
    const perDateRooms: Record<string, Record<string, number>> = {};

    list.forEach((s: any) => {
        const dKey = String(s?.activity_date || s?.service_date || s?.tour_itineraries?.date || 'day').slice(0, 10);
        const roomLabel = s?.room_type || s?.room_category || s?.title || 'Room';
        const qty = Number(s?.quantity || 1);
        if (!perDateRooms[dKey]) perDateRooms[dKey] = {};
        perDateRooms[dKey][roomLabel] = (perDateRooms[dKey][roomLabel] || 0) + qty;
        if (s?.meal_plan) mealPlans.add(s.meal_plan);
    });

    Object.values(perDateRooms).forEach((dayMap) => {
        Object.entries(dayMap).forEach(([label, count]) => {
            roomCounts[label] = Math.max(roomCounts[label] || 0, count);
        });
    });

    const roomLines = Object.entries(roomCounts).map(([label, count]) => `${count} x ${label}`);

    return {
        checkIn,
        checkOut,
        nights,
        currentRoomSummary: roomLines.length > 0 ? roomLines.join(', ') : 'As per Purchase Order',
        mealPlan: Array.from(mealPlans).join(' / ') || 'As per Purchase Order',
    };
}

function buildUpgradeEmailBody(params: {
    hotelName: string;
    contactName: string;
    poNumber: string;
    tourCode?: string;
    guestName?: string;
    checkIn: string;
    checkOut: string;
    nights: number;
    currentRoomSummary: string;
    mealPlan: string;
    upgradeMode: UpgradeMode;
    targetCategory: string;
    specialNotes: string;
    agentName: string;
}): string {
    const greeting = params.contactName.trim()
        ? `Dear ${params.contactName.trim()},`
        : `Dear Reservations Team at ${params.hotelName},`;

    const upgradeCategoryLine = params.targetCategory.trim() || 'the next available higher room/suite category';

    const requestParagraph =
        params.upgradeMode === 'complimentary_vip'
            ? `Our guest${params.guestName ? ` (${params.guestName})` : ''} is a valued VIP client of Nilathra Collection. Should availability permit, we would be deeply grateful if you could consider a complimentary room upgrade to ${upgradeCategoryLine}. If a complimentary upgrade is not possible, please advise your best preferential partner supplement rate so we may present the option to our guest.`
            : `Our guest has expressed interest in upgrading their confirmed accommodation to ${upgradeCategoryLine}. Could you kindly check availability for the dates below and share the net contracted upgrade supplement (per room, per night, inclusive of applicable taxes and the same meal plan) so we may confirm and issue an addendum to our Purchase Order?`;

    const lines = [
        greeting,
        '',
        `Warm greetings from Nilathra Collection.`,
        '',
        `We are writing regarding our confirmed booking under Purchase Order ${params.poNumber}${params.tourCode ? ` (Tour Ref: ${params.tourCode})` : ''} at ${params.hotelName}.`,
        '',
        requestParagraph,
        '',
        'Confirmed Booking Reference:',
        `• Purchase Order: ${params.poNumber}`,
        ...(params.tourCode ? [`• Tour Reference: ${params.tourCode}`] : []),
        ...(params.guestName ? [`• Lead Guest: ${params.guestName}`] : []),
        `• Check-in: ${params.checkIn}`,
        `• Check-out: ${params.checkOut} (${params.nights} ${params.nights === 1 ? 'Night' : 'Nights'})`,
        `• Currently Booked Room(s): ${params.currentRoomSummary}`,
        `• Meal Plan: ${params.mealPlan}`,
        `• Requested Upgrade Category: ${upgradeCategoryLine}`,
        ...(params.specialNotes.trim() ? [`• Special Notes / Occasion: ${params.specialNotes.trim()}`] : []),
        '',
        'Please note that our existing confirmed room allocation under the original PO should remain intact until we formally confirm any upgrade in writing.',
        '',
        'Thank you for your kind assistance and continued partnership.',
        '',
        'Warm regards,',
        params.agentName || 'Concierge Reservations Team',
        'Nilathra Collection',
        'concierge@nilathra.com',
    ];

    return lines.join('\n');
}

export default function HotelRoomUpgradeModal({
    isOpen,
    onClose,
    tourId,
    tourCode,
    guestName,
    blockId,
    hotel,
    stays,
    candidatePos,
    agentName = 'Concierge Reservations Team',
    onSent,
}: HotelRoomUpgradeModalProps) {
    const staySummary = useMemo(() => computeStayDetails(stays), [stays]);

    const sortedPos = useMemo(() => {
        return [...(candidatePos || [])].sort((a, b) => {
            const aAcc = a.status === 'Accepted' ? 0 : 1;
            const bAcc = b.status === 'Accepted' ? 0 : 1;
            if (aAcc !== bAcc) return aAcc - bAcc;
            return new Date(b.created_at || b.po_date || 0).getTime() - new Date(a.created_at || a.po_date || 0).getTime();
        });
    }, [candidatePos]);

    const [selectedPoId, setSelectedPoId] = useState<string>(sortedPos[0]?.id || '');
    const selectedPo = useMemo(
        () => sortedPos.find((p) => p.id === selectedPoId) || sortedPos[0],
        [sortedPos, selectedPoId]
    );

    const availableRoomNames = useMemo(() => {
        const rooms = Array.isArray(hotel?.hotel_rooms) ? hotel.hotel_rooms : [];
        return Array.from(
            new Set(
                rooms
                    .map((r: any) => String(r?.room_name || r?.name || r?.room_type || '').trim())
                    .filter(Boolean)
            )
        ) as string[];
    }, [hotel]);

    const [upgradeMode, setUpgradeMode] = useState<UpgradeMode>('paid_quote');
    const [targetCategory, setTargetCategory] = useState<string>('');
    const [contactName, setContactName] = useState<string>('');
    const [specialNotes, setSpecialNotes] = useState<string>('');
    const [emailTo, setEmailTo] = useState<string>(hotel?.reservation_email || '');
    const [subject, setSubject] = useState<string>('');
    const [body, setBody] = useState<string>('');
    const [bodyTouched, setBodyTouched] = useState<boolean>(false);
    const [sending, setSending] = useState<boolean>(false);
    const [error, setError] = useState<string>('');

    useEffect(() => {
        if (!isOpen) return;
        setSelectedPoId(sortedPos[0]?.id || '');
        setEmailTo(hotel?.reservation_email || '');
        setUpgradeMode('paid_quote');
        setTargetCategory('');
        setContactName('');
        setSpecialNotes('');
        setBodyTouched(false);
        setError('');
    }, [isOpen, hotel?.id, sortedPos]);

    useEffect(() => {
        if (!isOpen) return;
        const poNum = selectedPo?.po_number || 'Confirmed PO';
        setSubject(
            `Room Upgrade Request — ${poNum}${guestName ? ` — ${guestName}` : ''} (${staySummary.checkIn} to ${staySummary.checkOut})`
        );
    }, [isOpen, selectedPo?.po_number, guestName, staySummary.checkIn, staySummary.checkOut]);

    useEffect(() => {
        if (!isOpen || bodyTouched) return;
        setBody(
            buildUpgradeEmailBody({
                hotelName: hotel?.name || 'Hotel Partner',
                contactName,
                poNumber: selectedPo?.po_number || 'Confirmed PO',
                tourCode,
                guestName,
                checkIn: staySummary.checkIn,
                checkOut: staySummary.checkOut,
                nights: staySummary.nights,
                currentRoomSummary: staySummary.currentRoomSummary,
                mealPlan: staySummary.mealPlan,
                upgradeMode,
                targetCategory,
                specialNotes,
                agentName,
            })
        );
    }, [
        isOpen,
        bodyTouched,
        hotel?.name,
        contactName,
        selectedPo?.po_number,
        tourCode,
        guestName,
        staySummary,
        upgradeMode,
        targetCategory,
        specialNotes,
        agentName,
    ]);

    if (!isOpen) return null;

    const handleSend = async () => {
        setError('');
        if (!emailTo.trim()) {
            setError('Please enter the hotel recipient email address.');
            return;
        }
        if (!subject.trim() || !body.trim()) {
            setError('Email subject and body are required.');
            return;
        }

        setSending(true);
        try {
            const res = await sendHotelCourtesyHoldEmailAction({
                to: emailTo,
                from: 'concierge@nilathra.com',
                subject,
                body,
            });

            if (!res.success) {
                setError(res.error || 'Failed to send room upgrade request email.');
                return;
            }

            try {
                await logRfqEmailAction(
                    tourId,
                    hotel?.id || null,
                    emailTo,
                    'concierge@nilathra.com',
                    subject,
                    body,
                    [],
                    undefined,
                    blockId || undefined,
                    hotel?.name || null,
                    'hotel'
                );
            } catch (logErr) {
                console.error('Failed to log room upgrade request email:', logErr);
            }

            alert(`Room upgrade request sent to ${emailTo} for ${selectedPo?.po_number || hotel?.name}.`);
            onSent();
            onClose();
        } catch (err: any) {
            setError(err?.message || 'Unexpected error sending email.');
        } finally {
            setSending(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-neutral-900/60 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200">
            <div className="bg-white rounded-3xl w-full max-w-2xl shadow-2xl border border-violet-200 flex flex-col max-h-[90vh] overflow-hidden animate-in zoom-in-95 duration-200">
                {/* Header */}
                <div className="p-6 border-b border-violet-100 flex items-center justify-between bg-violet-50/60">
                    <div className="flex items-center gap-3">
                        <div className="p-2.5 rounded-2xl bg-violet-100 text-violet-700">
                            <Sparkles className="w-5 h-5" />
                        </div>
                        <div>
                            <h3 className="text-lg font-serif font-bold text-neutral-900">
                                Request Room Upgrade
                            </h3>
                            <p className="text-[11px] text-neutral-500">
                                {hotel?.name || 'Hotel Partner'} · {staySummary.checkIn} → {staySummary.checkOut} ({staySummary.nights}{' '}
                                {staySummary.nights === 1 ? 'Night' : 'Nights'})
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-2 hover:bg-violet-100 rounded-full text-neutral-500 transition-colors cursor-pointer"
                    >
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-6 space-y-4">
                    {/* PO Selector & Upgrade Mode */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Confirmed Purchase Order
                            </label>
                            <select
                                value={selectedPoId}
                                onChange={(e) => setSelectedPoId(e.target.value)}
                                className="w-full px-3 py-2 text-xs font-mono font-bold border border-neutral-200 rounded-xl bg-white"
                            >
                                {sortedPos.map((po) => (
                                    <option key={po.id} value={po.id}>
                                        {po.po_number} ({po.status})
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Upgrade Request Type
                            </label>
                            <div className="grid grid-cols-2 gap-1.5">
                                <button
                                    type="button"
                                    onClick={() => setUpgradeMode('paid_quote')}
                                    className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                                        upgradeMode === 'paid_quote'
                                            ? 'bg-violet-700 text-white border-violet-700'
                                            : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                                    }`}
                                >
                                    Paid Quote
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setUpgradeMode('complimentary_vip')}
                                    className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border transition cursor-pointer ${
                                        upgradeMode === 'complimentary_vip'
                                            ? 'bg-violet-700 text-white border-violet-700'
                                            : 'bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-50'
                                    }`}
                                >
                                    VIP Complimentary
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Target Room Category */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Requested Upgrade Room Category
                            </label>
                            <input
                                type="text"
                                list="hotel-upgrade-room-categories"
                                value={targetCategory}
                                onChange={(e) => setTargetCategory(e.target.value)}
                                placeholder="e.g. Ocean View Pool Villa / Junior Suite"
                                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-xl bg-white"
                            />
                            {availableRoomNames.length > 0 && (
                                <datalist id="hotel-upgrade-room-categories">
                                    {availableRoomNames.map((name) => (
                                        <option key={name} value={name} />
                                    ))}
                                </datalist>
                            )}
                        </div>
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Hotel Contact Name (Optional)
                            </label>
                            <input
                                type="text"
                                value={contactName}
                                onChange={(e) => setContactName(e.target.value)}
                                placeholder="e.g. Dilshan / Reservations Manager"
                                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-xl bg-white"
                            />
                        </div>
                    </div>

                    <div>
                        <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                            Special Notes / Occasion (Optional)
                        </label>
                        <input
                            type="text"
                            value={specialNotes}
                            onChange={(e) => setSpecialNotes(e.target.value)}
                            placeholder="e.g. Honeymoon couple, prefer ocean-facing upper floor or private plunge pool"
                            className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-xl bg-white"
                        />
                    </div>

                    {/* Email To / Subject / Body */}
                    <div className="pt-2 border-t border-neutral-100 space-y-3">
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Recipient Email(s) *
                            </label>
                            <input
                                type="text"
                                value={emailTo}
                                onChange={(e) => setEmailTo(e.target.value)}
                                placeholder="reservations@hotel.com"
                                className="w-full px-3 py-2 text-xs border border-neutral-200 rounded-xl bg-white"
                            />
                        </div>

                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Subject *
                            </label>
                            <input
                                type="text"
                                value={subject}
                                onChange={(e) => setSubject(e.target.value)}
                                className="w-full px-3 py-2 text-xs font-semibold border border-neutral-200 rounded-xl bg-white"
                            />
                        </div>

                        <div>
                            <div className="flex items-center justify-between mb-1">
                                <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                                    Email Message *
                                </label>
                                {bodyTouched && (
                                    <button
                                        type="button"
                                        onClick={() => setBodyTouched(false)}
                                        className="text-[10px] font-bold text-violet-700 hover:underline cursor-pointer"
                                    >
                                        Reset to auto-draft
                                    </button>
                                )}
                            </div>
                            <textarea
                                rows={11}
                                value={body}
                                onChange={(e) => {
                                    setBodyTouched(true);
                                    setBody(e.target.value);
                                }}
                                className="w-full px-3.5 py-2.5 text-xs font-sans border border-neutral-200 rounded-xl bg-neutral-50/50 focus:bg-white leading-relaxed"
                            />
                        </div>
                    </div>

                    {error && (
                        <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                            <AlertTriangle className="w-4 h-4 shrink-0" />
                            <span>{error}</span>
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="p-5 border-t border-neutral-100 bg-neutral-50/70 flex items-center justify-end gap-2.5">
                    <button
                        type="button"
                        onClick={onClose}
                        className="px-4 py-2 rounded-xl text-xs font-bold text-neutral-600 hover:bg-neutral-200/60 cursor-pointer"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        disabled={sending}
                        onClick={handleSend}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-700 hover:bg-violet-800 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                    >
                        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                        <span>{sending ? 'Sending...' : 'Send Room Upgrade Request'}</span>
                    </button>
                </div>
            </div>
        </div>
    );
}
