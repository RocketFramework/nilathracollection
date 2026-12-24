'use client';

import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  X,
  FileSpreadsheet,
  Copy,
  Check,
  Send,
  Building2,
  Calendar,
  Utensils,
  BedDouble,
  Users,
  Loader2,
  Mail,
  FileText,
  Eye,
  Paperclip,
} from 'lucide-react';
import { InternalItineraryBlock } from '@/other/interfaces';
import { TouristDataDTO } from '@/dtos/tourist-data.dto';
import { ItineraryBlockTypes } from '@/types/types';
import { sendHotelGuestListEmailAction } from '@/actions/admin.actions';

export interface HotelStayPreset {
  key: string;
  poBlockId?: string;
  hotelId?: string;
  hotelName: string;
  hotelEmail: string;
  checkIn: string; // YYYY-MM-DD
  checkOut: string; // YYYY-MM-DD
  nights: number;
  mealPlan: string;
  roomsSummary: string;
  sourceLabel?: string;
  vendorType?: 'hotel' | 'vendor' | 'transport_provider' | 'tour_guide';
}

interface HotelGuestExtractModalProps {
  isOpen: boolean;
  onClose: () => void;
  touristData: TouristDataDTO;
  itinerary: InternalItineraryBlock[];
  masterHotels: any[];
  accommodations?: any[];
  poBlocks?: any[];
  initialStay?: HotelStayPreset | null;
  tourId?: string | null;
  onEmailSent?: () => void;
}

interface GuestTableRow {
  index: number;
  role: 'Primary Guest' | 'Companion';
  fullName: string;
  gender: string;
  dateOfBirth: string;
  nationality: string;
  passportNumber: string;
  roomPreference: string;
  mealPreference: string;
  dietaryPreferences: string;
  medicalNotes: string;
}

const MEAL_PLAN_OPTIONS = [
  'Room Only (RO)',
  'Bed & Breakfast (BB)',
  'Half Board (HB)',
  'Full Board (FB)',
  'All Inclusive (AI)',
];

function addDaysIso(baseIso: string, offsetDays: number): string {
  if (!baseIso) return '';
  const d = new Date(baseIso);
  if (isNaN(d.getTime())) return '';
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().split('T')[0];
}

function diffNights(checkIn: string, checkOut: string): number {
  if (!checkIn || !checkOut) return 0;
  const a = new Date(checkIn);
  const b = new Date(checkOut);
  if (isNaN(a.getTime()) || isNaN(b.getTime()) || b <= a) return 0;
  return Math.round((b.getTime() - a.getTime()) / (1000 * 60 * 60 * 24));
}

function formatReadableDate(iso: string): string {
  if (!iso) return 'TBD';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

function escapeHtml(val: string): string {
  return String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseRecipientEmails(raw?: string): string[] {
  const list: string[] = [];
  for (const part of (raw || '').split(/[;\n]|,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const m = trimmed.match(/<\s*([^<>\s@]+@[^<>\s@]+)\s*>/) || trimmed.match(/([^<>\s,;"']+@[^<>\s,;"']+)/);
    const addr = m ? m[1].trim() : '';
    if (addr && !list.some(r => r.toLowerCase() === addr.toLowerCase())) list.push(addr);
  }
  return list;
}

function normalizeMealPlanLabel(raw?: string): string {
  const s = String(raw || '').trim();
  if (!s) return 'Bed & Breakfast (BB)';
  const upper = s.toUpperCase();
  if (upper === 'RO' || upper === 'ROOM ONLY') return 'Room Only (RO)';
  if (upper === 'BB' || upper === 'B&B' || upper === 'BED & BREAKFAST' || upper === 'BED AND BREAKFAST') return 'Bed & Breakfast (BB)';
  if (upper === 'HB' || upper === 'HALF BOARD') return 'Half Board (HB)';
  if (upper === 'FB' || upper === 'FULL BOARD') return 'Full Board (FB)';
  if (upper === 'AI' || upper === 'ALL INCLUSIVE') return 'All Inclusive (AI)';
  return s;
}

export function HotelGuestExtractModal({
  isOpen,
  onClose,
  touristData,
  itinerary,
  masterHotels,
  accommodations,
  poBlocks,
  initialStay,
  tourId,
  onEmailSent,
}: HotelGuestExtractModalProps) {
  const arrivalDate = touristData.preferences?.arrival_date || '';
  const leadFullName = `${touristData.profile?.first_name || ''} ${touristData.profile?.last_name || ''}`.trim() || 'Valued Guest';

  // 1. Build unified guest rows (Primary Lead + all Companions with every field)
  const guestRows: GuestTableRow[] = useMemo(() => {
    const leadMedicalParts = [
      touristData.preferences?.medical_conditions,
      touristData.preferences?.accessibility_requirements,
    ]
      .map(s => String(s || '').trim())
      .filter(s => s && s.toLowerCase() !== 'none');

    const rows: GuestTableRow[] = [
      {
        index: 1,
        role: 'Primary Guest',
        fullName: leadFullName,
        gender: '—',
        dateOfBirth: '—',
        nationality: touristData.profile?.country || touristData.preferences?.departure_country || '—',
        passportNumber: touristData.profile?.passport_number || '—',
        roomPreference: '—',
        mealPreference: '—',
        dietaryPreferences: touristData.preferences?.dietary_requirements || '—',
        medicalNotes: leadMedicalParts.join(' | ') || '—',
      },
    ];

    (touristData.team || []).forEach((m, idx) => {
      rows.push({
        index: idx + 2,
        role: 'Companion',
        fullName: m.full_name || '—',
        gender: m.gender || '—',
        dateOfBirth: m.date_of_birth || '—',
        nationality: m.nationality || '—',
        passportNumber: m.passport_number || '—',
        roomPreference: m.room_preference || '—',
        mealPreference: m.meal_preference || '—',
        dietaryPreferences: m.dietary_preferences || '—',
        medicalNotes: m.medical_notes && m.medical_notes !== 'None' ? m.medical_notes : '—',
      });
    });

    return rows;
  }, [touristData, leadFullName]);

  // 2. Auto-extract grouped hotel stays from itinerary SLEEP blocks (consecutive nights at same hotel)
  const itineraryHotelStays: HotelStayPreset[] = useMemo(() => {
    const sleepBlocks = [...(itinerary || [])]
      .filter(b => b.type === ItineraryBlockTypes.SLEEP)
      .sort((a, b) => Number(a.dayNumber) - Number(b.dayNumber));

    const stays: HotelStayPreset[] = [];
    let currentGroup: {
      hotelId?: string;
      hotelName: string;
      firstDay: number;
      lastDay: number;
      mealPlan: string;
      roomsSummary: string;
    } | null = null;

    const describeRooms = (b: InternalItineraryBlock): string => {
      if (Array.isArray(b.selectedRooms) && b.selectedRooms.length > 0) {
        return b.selectedRooms
          .map(r => `${r.quantity || 1} × ${r.roomType || 'Room'}`)
          .join(', ');
      }
      const fallbackRoomType = (b as any).roomType;
      if (fallbackRoomType) {
        return `${b.quantity || 1} × ${fallbackRoomType}`;
      }
      return b.quantity ? `${b.quantity} Room(s)` : '';
    };

    const flush = () => {
      if (!currentGroup) return;
      const master = (masterHotels || []).find(
        (h: any) =>
          (currentGroup!.hotelId && h.id === currentGroup!.hotelId) ||
          (currentGroup!.hotelName && String(h.name || '').toLowerCase() === currentGroup!.hotelName.toLowerCase())
      );
      const checkIn = addDaysIso(arrivalDate, currentGroup.firstDay - 1);
      const checkOut = addDaysIso(arrivalDate, currentGroup.lastDay);
      const nights = currentGroup.lastDay - currentGroup.firstDay + 1;
      stays.push({
        key: `itin-${currentGroup.firstDay}-${currentGroup.hotelId || currentGroup.hotelName}`,
        hotelId: currentGroup.hotelId || master?.id,
        hotelName: master?.name || currentGroup.hotelName || 'Hotel',
        hotelEmail: master?.reservation_email || master?.sales_email || master?.email || '',
        checkIn,
        checkOut,
        nights,
        mealPlan: normalizeMealPlanLabel(currentGroup.mealPlan),
        roomsSummary: currentGroup.roomsSummary,
        sourceLabel: `Day ${currentGroup.firstDay}${nights > 1 ? `–${currentGroup.lastDay}` : ''} (${nights} ${nights === 1 ? 'Night' : 'Nights'})`,
      });
      currentGroup = null;
    };

    for (const block of sleepBlocks) {
      const hId = block.hotelId || undefined;
      const hName = block.hotelName || block.name || 'Hotel';
      const dayNum = Number(block.dayNumber);
      const sameHotel =
        currentGroup &&
        dayNum === currentGroup.lastDay + 1 &&
        ((hId && currentGroup.hotelId && hId === currentGroup.hotelId) ||
          (!hId && !currentGroup.hotelId && hName.toLowerCase() === currentGroup.hotelName.toLowerCase()));

      if (sameHotel && currentGroup) {
        currentGroup.lastDay = dayNum;
        if (!currentGroup.roomsSummary) currentGroup.roomsSummary = describeRooms(block);
        if (!currentGroup.mealPlan && block.mealPlan) currentGroup.mealPlan = block.mealPlan;
      } else {
        flush();
        currentGroup = {
          hotelId: hId,
          hotelName: hName,
          firstDay: dayNum,
          lastDay: dayNum,
          mealPlan: block.mealPlan || '',
          roomsSummary: describeRooms(block),
        };
      }
    }
    flush();

    // Fallback to accommodations array if itinerary had no sleep blocks
    if (stays.length === 0 && Array.isArray(accommodations) && accommodations.length > 0) {
      accommodations.forEach((acc: any, idx: number) => {
        const master = (masterHotels || []).find((h: any) => h.id === acc.hotelId);
        const nightNum = Number(acc.night || acc.dayNumber || idx + 1);
        stays.push({
          key: `acc-${idx}-${acc.hotelId || acc.hotelName}`,
          hotelId: acc.hotelId || master?.id,
          hotelName: master?.name || acc.hotelName || 'Hotel',
          hotelEmail: master?.reservation_email || master?.sales_email || master?.email || '',
          checkIn: addDaysIso(arrivalDate, nightNum - 1),
          checkOut: addDaysIso(arrivalDate, nightNum),
          nights: 1,
          mealPlan: normalizeMealPlanLabel(acc.mealPlan),
          roomsSummary: acc.roomType || '',
          sourceLabel: `Night ${nightNum}`,
        });
      });
    }

    return stays;
  }, [itinerary, masterHotels, accommodations, arrivalDate]);

  // Default special notes assembled from tourist preferences
  const defaultSpecialNotes = useMemo(() => {
    const parts: string[] = [];
    if (touristData.preferences?.special_notes) {
      parts.push(touristData.preferences.special_notes.trim());
    }
    if (touristData.preferences?.dietary_requirements) {
      parts.push(`Dietary: ${touristData.preferences.dietary_requirements.trim()}`);
    }
    if (touristData.preferences?.accessibility_requirements && touristData.preferences.accessibility_requirements.toLowerCase() !== 'none') {
      parts.push(`Accessibility: ${touristData.preferences.accessibility_requirements.trim()}`);
    }
    return parts.join('\n');
  }, [touristData.preferences]);

  // Form states
  const [selectedHotelKey, setSelectedHotelKey] = useState<string>('');
  const [selectedHotelId, setSelectedHotelId] = useState<string | undefined>(undefined);
  const [selectedPoBlockId, setSelectedPoBlockId] = useState<string | undefined>(undefined);
  const [hotelName, setHotelName] = useState<string>('');
  const [toEmail, setToEmail] = useState<string>('');
  const [ccEmail, setCcEmail] = useState<string>('');
  const [checkIn, setCheckIn] = useState<string>('');
  const [checkOut, setCheckOut] = useState<string>('');
  const [mealPlan, setMealPlan] = useState<string>('Bed & Breakfast (BB)');
  const [roomsSummary, setRoomsSummary] = useState<string>('');
  const [specialNotes, setSpecialNotes] = useState<string>('');
  const [subject, setSubject] = useState<string>('');
  const [attachExcel, setAttachExcel] = useState<boolean>(true);
  const [copied, setCopied] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [sendFeedback, setSendFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const computedNights = useMemo(() => diffNights(checkIn, checkOut), [checkIn, checkOut]);

  const resolvePoBlockIdForHotel = (
    hId?: string,
    explicitBlockId?: string,
    hName?: string
  ): string | undefined => {
    if (explicitBlockId) return explicitBlockId;
    if (!Array.isArray(poBlocks) || poBlocks.length === 0) return undefined;
    const normalizedName = (hName || '').trim().toLowerCase();
    const hotelBlocks = poBlocks.filter(
      (b: any) => b?.block_type === 'sleep' || b?.block_type === 'hotel'
    );

    if (hId) {
      const byId = hotelBlocks.find(
        (b: any) =>
          b?.vendor_id === hId ||
          (Array.isArray(b?.daily_activities) &&
            b.daily_activities.some((da: any) => da?.hotel_id === hId)) ||
          (Array.isArray(b?.items) &&
            b.items.some((it: any) => it?.hotel_id === hId || it?.daily_activity?.hotel_id === hId))
      );
      if (byId?.id) return byId.id;
    }

    if (normalizedName) {
      const byName = hotelBlocks.find(
        (b: any) =>
          String(b?.name || '').toLowerCase().includes(normalizedName) ||
          (Array.isArray(b?.daily_activities) &&
            b.daily_activities.some((da: any) =>
              String(da?.title || '').trim().toLowerCase() === normalizedName
            ))
      );
      if (byName?.id) return byName.id;
    }

    return undefined;
  };

  const applyPreset = (preset: HotelStayPreset) => {
    setSelectedHotelKey(preset.key);
    setSelectedHotelId(preset.hotelId);
    setSelectedPoBlockId(resolvePoBlockIdForHotel(preset.hotelId, preset.poBlockId, preset.hotelName));
    setHotelName(preset.hotelName);
    setToEmail(preset.hotelEmail || '');
    setCheckIn(preset.checkIn || '');
    setCheckOut(preset.checkOut || '');
    setMealPlan(preset.mealPlan || 'Bed & Breakfast (BB)');
    setRoomsSummary(preset.roomsSummary || '');
    const dateRange = preset.checkIn
      ? ` (${preset.checkIn}${preset.checkOut ? ` to ${preset.checkOut}` : ''})`
      : '';
    setSubject(
      preset.vendorType === 'tour_guide'
        ? `Guest Details & Tour Group Profile — ${leadFullName}${dateRange}`
        : preset.vendorType === 'transport_provider'
          ? `Guest Details & Passenger Manifest — ${leadFullName}${dateRange}`
          : preset.vendorType === 'vendor'
            ? `Guest Details & Participant List — ${leadFullName}${dateRange}`
            : `Guest Details & Rooming List — ${leadFullName}${dateRange}`
    );
  };

  // Initialize whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setSendFeedback(null);
    setCopied(false);
    setSpecialNotes(defaultSpecialNotes);

    if (initialStay) {
      applyPreset(initialStay);
    } else if (itineraryHotelStays.length > 0) {
      applyPreset(itineraryHotelStays[0]);
    } else {
      setSelectedHotelKey('');
      setHotelName('');
      setToEmail('');
      setCheckIn(touristData.preferences?.arrival_date || '');
      setCheckOut(touristData.preferences?.departure_date || '');
      setMealPlan('Bed & Breakfast (BB)');
      setRoomsSummary('');
      setSubject(`Guest Details & Rooming List — ${leadFullName}`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialStay]);

  const handleHotelSelectChange = (val: string) => {
    setSelectedHotelKey(val);
    setSendFeedback(null);

    const itinMatch = itineraryHotelStays.find(s => s.key === val);
    if (itinMatch) {
      applyPreset(itinMatch);
      return;
    }

    if (initialStay && initialStay.key === val) {
      applyPreset(initialStay);
      return;
    }

    if (val.startsWith('master-')) {
      const id = val.replace(/^master-/, '');
      const h = (masterHotels || []).find((x: any) => String(x.id) === id);
      if (h) {
        setSelectedHotelId(h.id);
        setSelectedPoBlockId(resolvePoBlockIdForHotel(h.id, undefined, h.name));
        setHotelName(h.name || '');
        setToEmail(h.reservation_email || h.sales_email || h.email || '');
        const cIn = checkIn || touristData.preferences?.arrival_date || '';
        const cOut = checkOut || touristData.preferences?.departure_date || '';
        setCheckIn(cIn);
        setCheckOut(cOut);
        const dateRange = cIn ? ` (${cIn}${cOut ? ` to ${cOut}` : ''})` : '';
        setSubject(`Guest Details & Rooming List — ${leadFullName}${dateRange}`);
      }
    }
  };

  // Build Excel workbook (reused for both Download and Email Attachment)
  const buildWorkbook = () => {
    const adults = touristData.preferences?.adults || 0;
    const children = touristData.preferences?.children || 0;
    const infants = touristData.preferences?.infants || 0;
    const paxText = `${adults} Adults${children > 0 ? `, ${children} Children` : ''}${infants > 0 ? `, ${infants} Infants` : ''}`;

    const aoa: (string | number)[][] = [
      ['NILATHRA COLLECTION — HOTEL GUEST DETAILS & ROOMING LIST'],
      [],
      ['Hotel', hotelName || 'Not specified', 'Lead Guest', leadFullName],
      ['Check-in Date', checkIn ? formatReadableDate(checkIn) : 'TBD', 'Lead Email', touristData.profile?.email || '—'],
      ['Check-out Date', checkOut ? formatReadableDate(checkOut) : 'TBD', 'Lead Phone', touristData.profile?.phone || '—'],
      ['Total Nights', computedNights > 0 ? computedNights : '—', 'Guest Breakdown', paxText],
      ['Meal Plan', mealPlan || '—', 'Rooms / Bedding', roomsSummary || '—'],
      ['Special Notes', specialNotes || 'None', 'Travel Style', touristData.preferences?.travel_style || '—'],
      [],
      [
        '#',
        'Role',
        'Full Name',
        'Gender',
        'Date of Birth',
        'Nationality',
        'Passport Number',
        'Room Preference',
        'Meal Preference',
        'Dietary Requirements',
        'Medical / Special Notes',
      ],
      ...guestRows.map(r => [
        r.index,
        r.role,
        r.fullName,
        r.gender,
        r.dateOfBirth,
        r.nationality,
        r.passportNumber,
        r.roomPreference,
        r.mealPreference,
        r.dietaryPreferences,
        r.medicalNotes,
      ]),
    ];

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [
      { wch: 5 },  // #
      { wch: 15 }, // Role
      { wch: 26 }, // Full Name
      { wch: 10 }, // Gender
      { wch: 14 }, // DOB
      { wch: 16 }, // Nationality
      { wch: 18 }, // Passport
      { wch: 16 }, // Room Pref
      { wch: 16 }, // Meal Pref
      { wch: 24 }, // Dietary
      { wch: 30 }, // Medical Notes
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Guest List');
    return wb;
  };

  const getExcelFilename = () => {
    const safeHotel = (hotelName || 'Hotel').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
    const safeLead = leadFullName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '');
    return `Guest_List_${safeHotel}_${safeLead}.xlsx`;
  };

  const handleDownloadExcel = () => {
    const wb = buildWorkbook();
    XLSX.writeFile(wb, getExcelFilename());
  };

  // Build Excel-styled HTML table for Clipboard & Email Body
  const buildGuestTableHtml = () => {
    const headers = [
      '#',
      'Role',
      'Full Name',
      'Gender',
      'DOB',
      'Nationality',
      'Passport No.',
      'Room Pref.',
      'Meal Pref.',
      'Dietary',
      'Medical / Notes',
    ];

    const thCells = headers
      .map(
        h =>
          `<th style="background-color:#0A251D;color:#FFFFFF;font-weight:700;font-size:11px;text-transform:uppercase;letter-spacing:0.04em;padding:9px 10px;border:1px solid #0A251D;text-align:left;white-space:nowrap;">${escapeHtml(h)}</th>`
      )
      .join('');

    const bodyRows = guestRows
      .map((r, i) => {
        const bg = i % 2 === 0 ? '#FFFFFF' : '#F8F7F4';
        const cells = [
          String(r.index),
          r.role,
          r.fullName,
          r.gender,
          r.dateOfBirth,
          r.nationality,
          r.passportNumber,
          r.roomPreference,
          r.mealPreference,
          r.dietaryPreferences,
          r.medicalNotes,
        ];
        return `<tr>${cells
          .map(
            (c, cIdx) =>
              `<td style="background-color:${bg};color:#1F2937;font-size:12px;padding:8px 10px;border:1px solid #D1D5DB;vertical-align:top;${cIdx === 2 ? 'font-weight:600;' : ''}">${escapeHtml(c)}</td>`
          )
          .join('')}</tr>`;
      })
      .join('');

    return `<table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-family:Arial,Helvetica,sans-serif;margin-top:12px;"><thead><tr>${thCells}</tr></thead><tbody>${bodyRows}</tbody></table>`;
  };

  const buildEmailHtmlBody = () => {
    const adults = touristData.preferences?.adults || 0;
    const children = touristData.preferences?.children || 0;
    const infants = touristData.preferences?.infants || 0;
    const paxText = `${adults} Adults${children > 0 ? `, ${children} Children` : ''}${infants > 0 ? `, ${infants} Infants` : ''}`;

    const summaryRows: Array<[string, string]> = [
      ['Property', hotelName || 'Not specified'],
      ['Lead Guest', `${leadFullName}${touristData.profile?.phone ? ` (${touristData.profile.phone})` : ''}`],
      ['Check-in Date', checkIn ? formatReadableDate(checkIn) : 'TBD'],
      ['Check-out Date', checkOut ? formatReadableDate(checkOut) : 'TBD'],
      ['Duration', computedNights > 0 ? `${computedNights} ${computedNights === 1 ? 'Night' : 'Nights'}` : 'TBD'],
      ['Meal Plan', mealPlan || 'As per reservation'],
      ['Rooms / Bedding', roomsSummary || 'As per reservation'],
      ['Party Size', `${guestRows.length} Registered (${paxText})`],
    ];

    const summaryTable = `
      <table cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;margin:16px 0 20px;background:#FAF8F4;border:1px solid #E5DEC9;border-radius:8px;">
        <tbody>
          ${summaryRows
            .map(
              ([label, val]) => `
            <tr>
              <td style="padding:8px 14px;font-size:12px;font-weight:700;color:#6B7280;text-transform:uppercase;letter-spacing:0.05em;border-bottom:1px solid #ECE7D8;width:180px;">${escapeHtml(label)}</td>
              <td style="padding:8px 14px;font-size:13px;font-weight:600;color:#111827;border-bottom:1px solid #ECE7D8;">${escapeHtml(val)}</td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;

    const notesBlock = specialNotes.trim()
      ? `
      <div style="margin-top:20px;padding:14px 16px;background:#FFFBEB;border:1px solid #FDE68A;border-radius:8px;">
        <div style="font-size:11px;font-weight:700;color:#92400E;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px;">Special Notes &amp; Requests</div>
        <div style="font-size:13px;color:#78350F;white-space:pre-wrap;">${escapeHtml(specialNotes.trim())}</div>
      </div>`
      : '';

    return `
      <p style="margin:0 0 12px;">Dear Reservations Team${hotelName ? ` at <strong>${escapeHtml(hotelName)}</strong>` : ''},</p>
      <p style="margin:0 0 14px;">Warm greetings from <strong>Nilathra Collection</strong>. Please find below the guest details and rooming list for our upcoming reservation:</p>
      ${summaryTable}
      <h3 style="margin:20px 0 6px;font-size:13px;text-transform:uppercase;letter-spacing:0.08em;color:#0A251D;">Guest &amp; Companion Details (${guestRows.length})</h3>
      ${buildGuestTableHtml()}
      ${notesBlock}
      <p style="margin:22px 0 0;">Kindly acknowledge receipt of the guest list and let us know if any additional details are required prior to check-in.</p>
      <p style="margin:14px 0 0;">Warm regards,<br/><strong>Nilathra Collection Reservations &amp; Concierge</strong></p>
    `;
  };

  const handleCopyTable = async () => {
    const tsvHeaders = [
      '#',
      'Role',
      'Full Name',
      'Gender',
      'Date of Birth',
      'Nationality',
      'Passport Number',
      'Room Preference',
      'Meal Preference',
      'Dietary Requirements',
      'Medical / Special Notes',
    ];
    const tsv = [
      tsvHeaders.join('\t'),
      ...guestRows.map(r =>
        [
          r.index,
          r.role,
          r.fullName,
          r.gender,
          r.dateOfBirth,
          r.nationality,
          r.passportNumber,
          r.roomPreference,
          r.mealPreference,
          r.dietaryPreferences,
          r.medicalNotes,
        ]
          .map(v => String(v ?? '').replace(/\t|\n/g, ' '))
          .join('\t')
      ),
    ].join('\n');

    const html = buildGuestTableHtml();
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/html': new Blob([html], { type: 'text/html' }),
            'text/plain': new Blob([tsv], { type: 'text/plain' }),
          }),
        ]);
      } else {
        await navigator.clipboard.writeText(tsv);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      await navigator.clipboard.writeText(tsv);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleSendEmail = async () => {
    if (!toEmail.trim()) {
      setSendFeedback({ type: 'error', text: 'Please enter the hotel recipient email address.' });
      return;
    }
    setIsSending(true);
    setSendFeedback(null);
    try {
      let xlsxBase64: string | undefined;
      let xlsxFilename: string | undefined;
      if (attachExcel) {
        const wb = buildWorkbook();
        xlsxBase64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
        xlsxFilename = getExcelFilename();
      }

      const resolvedBlockId =
        selectedPoBlockId || resolvePoBlockIdForHotel(selectedHotelId, undefined, hotelName);

      const res = await sendHotelGuestListEmailAction({
        to: toEmail.trim(),
        cc: ccEmail.trim() || undefined,
        subject: subject.trim() || (
          initialStay?.vendorType === 'tour_guide'
            ? `Guest Details & Tour Group Profile — ${leadFullName}`
            : initialStay?.vendorType === 'transport_provider'
              ? `Guest Details & Passenger Manifest — ${leadFullName}`
              : initialStay?.vendorType === 'vendor'
                ? `Guest Details & Participant List — ${leadFullName}`
                : `Guest Details & Rooming List — ${leadFullName}`
        ),
        htmlBody: buildEmailHtmlBody(),
        xlsxBase64,
        xlsxFilename,
        tourId: tourId || undefined,
        poBlockId: resolvedBlockId || undefined,
        vendorId: selectedHotelId || undefined,
        vendorName: hotelName.trim() || undefined,
        vendorType: initialStay?.vendorType || 'hotel',
      });

      if (res.success) {
        setSendFeedback({
          type: 'success',
          text: `Guest details email sent successfully to ${toEmail.trim()}${attachExcel ? ' (with Excel attachment)' : ''}${res.loggedToHistory ? ' and recorded in Email Dispatch History.' : '.'}`,
        });
        onEmailSent?.();
      } else {
        setSendFeedback({ type: 'error', text: res.error || 'Failed to send email.' });
      }
    } catch (err: any) {
      setSendFeedback({ type: 'error', text: err?.message || 'Unexpected error while sending email.' });
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-3xl border border-neutral-200 shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-[#0A251D] text-white flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#E8C868]">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-serif font-bold tracking-wide">
                Tourist &amp; Companion Rooming List — Export &amp; Email Hotel
              </h3>
              <p className="text-[11px] text-white/70">
                Extract an Excel-ready guest table and send directly to the selected hotel with stay dates, meal plan &amp; special notes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-white/70 hover:text-white hover:bg-white/10 transition-colors"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 bg-[#FAF9F6]">
          {/* Section 1: Hotel Selection & Stay Details */}
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2 border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-emerald-800" />
                <h4 className="text-xs font-extrabold text-neutral-800 uppercase tracking-wider">
                  1. Select Hotel &amp; Reservation Details
                </h4>
              </div>
              {computedNights > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                  {computedNights} {computedNights === 1 ? 'Night' : 'Nights'}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Hotel Selector */}
              <div className="md:col-span-2">
                <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wide block mb-1">
                  Select Hotel
                </label>
                <select
                  value={selectedHotelKey}
                  onChange={e => handleHotelSelectChange(e.target.value)}
                  className="w-full px-3 py-2.5 text-xs rounded-xl border border-neutral-200 bg-white font-medium focus:outline-none focus:border-emerald-800"
                >
                  <option value="">-- Choose a hotel (or type details below) --</option>
                  {initialStay && !itineraryHotelStays.some(s => s.key === initialStay.key) && (
                    <optgroup label="Selected Hotel Block">
                      <option value={initialStay.key}>
                        {initialStay.hotelName}
                        {initialStay.checkIn ? ` (${initialStay.checkIn} → ${initialStay.checkOut})` : ''}
                      </option>
                    </optgroup>
                  )}
                  {itineraryHotelStays.length > 0 && (
                    <optgroup label="Hotels in This Itinerary">
                      {itineraryHotelStays.map(s => (
                        <option key={s.key} value={s.key}>
                          {s.hotelName} — {s.sourceLabel} {s.mealPlan ? `· ${s.mealPlan}` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {(masterHotels || []).length > 0 && (
                    <optgroup label="All Master Hotels">
                      {(masterHotels || []).map((h: any) => (
                        <option key={`master-${h.id}`} value={`master-${h.id}`}>
                          {h.name}{h.closest_city ? ` (${h.closest_city})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>

              {/* Hotel Display Name (editable override) */}
              <div>
                <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wide block mb-1">
                  Hotel Name (in Email)
                </label>
                <input
                  type="text"
                  value={hotelName}
                  onChange={e => setHotelName(e.target.value)}
                  placeholder="Hotel name"
                  className="w-full px-3 py-2.5 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-emerald-800"
                />
              </div>

              {/* Check-in */}
              <div>
                <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                  <Calendar className="w-3 h-3 text-emerald-700" /> Check-in Date
                </label>
                <input
                  type="date"
                  value={checkIn}
                  onChange={e => setCheckIn(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-emerald-800"
                />
              </div>

              {/* Check-out */}
              <div>
                <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                  <Calendar className="w-3 h-3 text-emerald-700" /> Check-out Date
                </label>
                <input
                  type="date"
                  value={checkOut}
                  onChange={e => setCheckOut(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-emerald-800"
                />
              </div>

              {/* Meal Plan */}
              <div>
                <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                  <Utensils className="w-3 h-3 text-emerald-700" /> Meal Plan
                </label>
                <input
                  list="hotel-guest-meal-plans"
                  value={mealPlan}
                  onChange={e => setMealPlan(e.target.value)}
                  placeholder="e.g. Half Board (HB)"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-emerald-800"
                />
                <datalist id="hotel-guest-meal-plans">
                  {MEAL_PLAN_OPTIONS.map(opt => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>
              </div>

              {/* Rooms / Bedding */}
              <div className="md:col-span-3">
                <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                  <BedDouble className="w-3 h-3 text-emerald-700" /> Rooms &amp; Bedding Details
                </label>
                <input
                  type="text"
                  value={roomsSummary}
                  onChange={e => setRoomsSummary(e.target.value)}
                  placeholder="e.g. 2 × Deluxe Ocean View Double, 1 × Twin Room (interconnecting if available)"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-emerald-800"
                />
              </div>

              {/* Special Notes */}
              <div className="md:col-span-3">
                <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wide flex items-center gap-1 mb-1">
                  <FileText className="w-3 h-3 text-emerald-700" /> Special Notes for Hotel (Dietary, Honeymoon, Early Check-in, Bedding, etc.)
                </label>
                <textarea
                  rows={2}
                  value={specialNotes}
                  onChange={e => setSpecialNotes(e.target.value)}
                  placeholder="Add any special requests, arrival timing, baby cot, anniversary setup, allergies..."
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-emerald-800"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Excel-Style Guest Table Preview */}
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-5 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-800" />
                <h4 className="text-xs font-extrabold text-neutral-800 uppercase tracking-wider">
                  2. Extracted Guest &amp; Companion Table ({guestRows.length} {guestRows.length === 1 ? 'Guest' : 'Guests'})
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyTable}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-bold text-neutral-700 transition-colors"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied Table!' : 'Copy Excel Table'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadExcel}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-xs font-bold text-emerald-800 transition-colors"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Download .xlsx
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-neutral-200">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="bg-[#0A251D] text-white uppercase tracking-wider text-[10px]">
                    <th className="px-2.5 py-2.5 border-r border-white/10 font-bold">#</th>
                    <th className="px-2.5 py-2.5 border-r border-white/10 font-bold">Role</th>
                    <th className="px-2.5 py-2.5 border-r border-white/10 font-bold">Full Name</th>
                    <th className="px-2.5 py-2.5 border-r border-white/10 font-bold">Gender</th>
                    <th className="px-2.5 py-2.5 border-r border-white/10 font-bold whitespace-nowrap">DOB</th>
                    <th className="px-2.5 py-2.5 border-r border-white/10 font-bold">Nationality</th>
                    <th className="px-2.5 py-2.5 border-r border-white/10 font-bold whitespace-nowrap">Passport No.</th>
                    <th className="px-2.5 py-2.5 border-r border-white/10 font-bold">Room Pref.</th>
                    <th className="px-2.5 py-2.5 border-r border-white/10 font-bold">Meal Pref.</th>
                    <th className="px-2.5 py-2.5 border-r border-white/10 font-bold">Dietary</th>
                    <th className="px-2.5 py-2.5 font-bold">Medical / Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {guestRows.map((row, idx) => (
                    <tr key={`${row.role}-${idx}`} className={idx % 2 === 0 ? 'bg-white' : 'bg-neutral-50/70'}>
                      <td className="px-2.5 py-2 border-t border-r border-neutral-200 font-mono text-neutral-500">{row.index}</td>
                      <td className="px-2.5 py-2 border-t border-r border-neutral-200 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                            row.role === 'Primary Guest'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-emerald-50 text-emerald-800'
                          }`}
                        >
                          {row.role}
                        </span>
                      </td>
                      <td className="px-2.5 py-2 border-t border-r border-neutral-200 font-bold text-neutral-800 whitespace-nowrap">
                        {row.fullName}
                      </td>
                      <td className="px-2.5 py-2 border-t border-r border-neutral-200 text-neutral-600">{row.gender}</td>
                      <td className="px-2.5 py-2 border-t border-r border-neutral-200 font-mono text-neutral-600 whitespace-nowrap">
                        {row.dateOfBirth}
                      </td>
                      <td className="px-2.5 py-2 border-t border-r border-neutral-200 text-neutral-700">{row.nationality}</td>
                      <td className="px-2.5 py-2 border-t border-r border-neutral-200 font-mono text-neutral-700 whitespace-nowrap">
                        {row.passportNumber}
                      </td>
                      <td className="px-2.5 py-2 border-t border-r border-neutral-200 text-neutral-700">{row.roomPreference}</td>
                      <td className="px-2.5 py-2 border-t border-r border-neutral-200 text-neutral-700">{row.mealPreference}</td>
                      <td className="px-2.5 py-2 border-t border-r border-neutral-200 text-neutral-700">{row.dietaryPreferences}</td>
                      <td className="px-2.5 py-2 border-t border-neutral-200 text-neutral-700">{row.medicalNotes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: Email Dispatch Details */}
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-5 shadow-2xs space-y-4">
            <div className="flex items-center gap-2 border-b border-neutral-100 pb-3">
              <Mail className="w-4 h-4 text-emerald-800" />
              <h4 className="text-xs font-extrabold text-neutral-800 uppercase tracking-wider">
                3. Send Directly to Hotel
              </h4>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wide">
                    To (Hotel Reservations Email) *
                  </label>
                  {parseRecipientEmails(toEmail).length > 0 && (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                      {parseRecipientEmails(toEmail).length} {parseRecipientEmails(toEmail).length === 1 ? 'recipient' : 'recipients'}
                    </span>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={toEmail}
                  onChange={e => setToEmail(e.target.value)}
                  placeholder="reservations@hotel.com or paste Gmail/Outlook list (Name <email@domain.com>, ...)"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wide">
                    CC (Optional)
                  </label>
                  {parseRecipientEmails(ccEmail).length > 0 && (
                    <span className="text-[10px] font-bold text-neutral-600 bg-neutral-100 border border-neutral-200 px-2 py-0.5 rounded-full">
                      {parseRecipientEmails(ccEmail).length} CC
                    </span>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={ccEmail}
                  onChange={e => setCcEmail(e.target.value)}
                  placeholder="concierge@nilathra.com (supports Name <email> & multi-line lists)"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-emerald-800"
                />
              </div>

              <div className="md:col-span-2">
                <label className="text-[10px] font-bold text-neutral-500 uppercase tracking-wide block mb-1">
                  Email Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-neutral-200 bg-white focus:outline-none focus:border-emerald-800"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={attachExcel}
                onChange={e => setAttachExcel(e.target.checked)}
                className="rounded border-neutral-300 text-emerald-800 focus:ring-emerald-700"
              />
              <span>Also attach the Excel (.xlsx) guest list file to the email (inline HTML table is always included)</span>
            </label>

            {sendFeedback && (
              <div
                className={`px-4 py-3 rounded-xl text-xs font-semibold border ${
                  sendFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {sendFeedback.text}
              </div>
            )}
          </div>

          {/* Section 4: Live Exact Email Preview */}
          <div className="bg-white rounded-2xl border border-neutral-200/80 p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2 border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-emerald-800" />
                <h4 className="text-xs font-extrabold text-neutral-800 uppercase tracking-wider">
                  4. Exact Email Preview (Live)
                </h4>
              </div>
              <span className="text-[10px] font-semibold text-neutral-400">
                Updates automatically as you edit details above
              </span>
            </div>

            {/* Email Envelope Summary */}
            <div className="rounded-xl border border-neutral-200 bg-neutral-50/70 px-4 py-3 text-xs space-y-1.5">
              <div className="flex gap-2">
                <span className="font-bold text-neutral-500 w-16 shrink-0">To:</span>
                <span className="text-neutral-800 font-mono text-[11px] break-all">
                  {parseRecipientEmails(toEmail).length > 0
                    ? parseRecipientEmails(toEmail).join(', ')
                    : <span className="italic text-neutral-400 font-sans">No recipient entered yet</span>}
                </span>
              </div>
              {parseRecipientEmails(ccEmail).length > 0 && (
                <div className="flex gap-2">
                  <span className="font-bold text-neutral-500 w-16 shrink-0">CC:</span>
                  <span className="text-neutral-700 font-mono text-[11px] break-all">
                    {parseRecipientEmails(ccEmail).join(', ')}
                  </span>
                </div>
              )}
              <div className="flex gap-2">
                <span className="font-bold text-neutral-500 w-16 shrink-0">Subject:</span>
                <span className="text-neutral-900 font-semibold">
                  {subject.trim() || `Guest Details & Rooming List — ${leadFullName}`}
                </span>
              </div>
              {attachExcel && (
                <div className="flex items-center gap-2 pt-1">
                  <span className="font-bold text-neutral-500 w-16 shrink-0">Attach:</span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                    <Paperclip className="w-3 h-3" />
                    {getExcelFilename()}
                  </span>
                </div>
              )}
            </div>

            {/* Branded Nilathra Email Body Frame */}
            <div className="rounded-2xl border border-neutral-200 overflow-hidden bg-white shadow-inner">
              <div className="bg-[#0A251D] px-6 py-4 text-center border-b-2 border-[#D4AF37]">
                <div className="text-[10px] font-bold tracking-[0.35em] text-[#E8C868] uppercase">
                  Nilathra Collection
                </div>
                <div className="text-base font-serif font-bold text-white mt-1">
                  Guest Details &amp; Rooming List
                </div>
              </div>
              <div className="p-5 sm:p-6 overflow-x-auto text-[14px] text-[#374151] leading-relaxed">
                <div dangerouslySetInnerHTML={{ __html: buildEmailHtmlBody() }} />
                <p className="mt-7 text-[14px] text-[#4a4a4a]">
                  For any further assistance, please contact us at{' '}
                  <span className="text-[#C9A84C] font-semibold">concierge@nilathra.com</span>.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-4 bg-white border-t border-neutral-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-bold text-neutral-600 hover:bg-neutral-50 transition-colors"
          >
            Close
          </button>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-800/30 bg-emerald-50 hover:bg-emerald-100 text-xs font-bold text-emerald-900 transition-colors"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Download Excel
            </button>
            <button
              type="button"
              onClick={handleSendEmail}
              disabled={isSending}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0A251D] hover:bg-[#123B2F] text-white text-xs font-bold shadow-sm transition-colors disabled:opacity-50"
            >
              {isSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5 text-[#E8C868]" />}
              {isSending ? 'Sending Email...' : 'Send Email to Hotel'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
