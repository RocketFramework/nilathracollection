import { RoomSizeName, Settings } from '@/types/types';

const loadJsPDF = () => {
    return new Promise<any>((resolve) => {
        if (typeof window === 'undefined') {
            resolve(null);
            return;
        }
        if ((window as any).jspdf) {
            resolve((window as any).jspdf);
            return;
        }
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
        script.onload = () => {
            resolve((window as any).jspdf);
        };
        document.head.appendChild(script);
    });
};

const getBase64ImageFromUrl = async (url: string): Promise<string> => {
    const data = await fetch(url);
    const blob = await data.blob();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(blob);
        reader.onloadend = () => {
            const base64data = reader.result as string;
            resolve(base64data);
        };
        reader.onerror = reject;
    });
};

const getImageDimensions = (base64: string): Promise<{ width: number; height: number }> => {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            resolve({ width: img.width, height: img.height });
        };
        img.onerror = () => {
            resolve({ width: 40, height: 16 });
        };
        img.src = base64;
    });
};

const getBase64OrLoad = async (src: string): Promise<string> => {
    if (src.startsWith('data:image/')) {
        return src;
    }
    return getBase64ImageFromUrl(src);
};

const drawVendorNotes = (doc: any, notes: string | undefined, topY: number, primaryColor: number[], charcoalColor: number[]): number => {
    const text = (notes || '').trim();
    if (!text) return topY;
    const lines: string[] = doc.splitTextToSize(text, 165);
    if (topY + 12 > 270) { doc.addPage(); topY = 20; }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text("VENDOR NOTES:", 20, topY);
    topY += 6;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    lines.forEach((line: string) => {
        if (topY > 270) { doc.addPage(); topY = 20; }
        doc.text(line, 24, topY);
        topY += 4.5;
    });
    return topY + 6;
};

export const generateHotelPoPdf = async (
    hotel: any,
    stays: any[],
    appSettings: any,
    agentName: string,
    touristData: any,
    options: {
        requireSignature: boolean;
        signatureImage: string;
        poNumber?: string;
        tourCode?: string | null;
        vendorNotes?: string;
        discount?: number;
        tax?: number;
        mealProvided?: boolean;
        accommodationProvided?: boolean;
        roomNames?: Record<string, string>;
        confirmationNumber?: string;
        amendment?: {
            isAmendment: boolean;
            previousTotal: number;
            revisedTotal: number;
            delta: number;
            category?: string;
            reason?: string;
            waiverReference?: string;
            confirmationNumber?: string;
        };
    }
): Promise<any> => {
    const jspdfModule = await loadJsPDF();
    if (!jspdfModule) return null;
    const { jsPDF } = jspdfModule;
    
    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
    });

    const primaryColor = [27, 58, 45]; // #1B3A2D
    const secondaryColor = [201, 168, 76]; // #C9A84C
    const charcoalColor = [51, 51, 51]; // #333333

    let topY = 20;
    let logoBottomY = 20;

    // Load Company Logo
    if (appSettings?.[Settings.Company_Logo]) {
        try {
            const logoBase64 = await getBase64ImageFromUrl(appSettings[Settings.Company_Logo]);
            const dims = await getImageDimensions(logoBase64);
            const aspectRatio = dims.width / dims.height;
            let logoWidth = 40;
            let logoHeight = logoWidth / aspectRatio;
            
            if (logoHeight > 16) {
                logoHeight = 16;
                logoWidth = logoHeight * aspectRatio;
            }

            doc.addImage(logoBase64, 'PNG', 20, topY, logoWidth, logoHeight);
            logoBottomY = topY + logoHeight;
        } catch (e) {
            console.error("Failed to add logo to PO PDF:", e);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(22);
            doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.text("NILATHRA COLLECTION", 20, topY + 10);
            logoBottomY = topY + 15;
        }
    } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(22);
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.text("NILATHRA COLLECTION", 20, topY + 10);
        logoBottomY = topY + 15;
    }

    const isAmendmentPdf = Boolean(options.amendment?.isAmendment);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isAmendmentPdf ? 15 : 18);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text(isAmendmentPdf ? "AMENDED PURCHASE ORDER" : "PURCHASE ORDER", 108, 28);
    if (isAmendmentPdf) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(180, 83, 9); // amber-700 accent for revision clarity
        doc.text("CHANGE ORDER / REVISION NOTICE", 108, 32.5);
    }
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    
    const formattedDate = new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
    });
    doc.text(`Date: ${formattedDate}`, 108, isAmendmentPdf ? 37 : 34);
    
    // Sort stays by date / day number
    const sortedStays = [...stays].sort((a, b) => {
        const dayA = a.tour_itineraries?.day_number || a.day_number || a.dayNumber || 0;
        const dayB = b.tour_itineraries?.day_number || b.day_number || b.dayNumber || 0;
        return dayA - dayB;
    });

    const standardStaysOnly = sortedStays.filter(s => s && !s.isCustomPO && (s.activity_type === 'sleep' || s.type === 'sleep'));
    let checkInDate = '';
    let lastSleepDate = '';
    let nightsCount = 0;
    if (standardStaysOnly.length > 0) {
        checkInDate = standardStaysOnly[0]?.service_date || standardStaysOnly[0]?.tour_itineraries?.date || '';
        const lastStay = standardStaysOnly[standardStaysOnly.length - 1];
        lastSleepDate = lastStay?.service_date || lastStay?.tour_itineraries?.date || checkInDate;
        nightsCount = new Set(
            standardStaysOnly.map(s =>
                String(s.service_date || s.tour_itineraries?.date || s.tour_itineraries?.day_number || s.day_number || s.dayNumber || s.id)
            )
        ).size;
    } else {
        const serviceDates = Array.from(new Set(sortedStays.map(s => s.service_date || s.tour_itineraries?.date).filter(Boolean)));
        if (serviceDates.length > 0) {
            checkInDate = serviceDates[0];
            lastSleepDate = serviceDates[serviceDates.length - 1];
            nightsCount = serviceDates.length;
        }
    }
    let checkOutDate = '';
    if (lastSleepDate) {
        const d = new Date(lastSleepDate);
        d.setDate(d.getDate() + 1);
        checkOutDate = d.toISOString().split('T')[0];
    } else if (checkInDate && nightsCount > 0) {
        const d = new Date(checkInDate);
        d.setDate(d.getDate() + nightsCount);
        checkOutDate = d.toISOString().split('T')[0];
    }

    const formatDate = (dateStr: string) => {
        if (!dateStr) return '-';
        try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return dateStr;
            return d.toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric'
            });
        } catch (e) {
            return dateStr;
        }
    };

    const poNum = options.poNumber || `PO-HOT-${Date.now().toString().slice(-6)}`;

    doc.text(`PO Number: ${poNum}`, 108, isAmendmentPdf ? 42 : 39);
    doc.text(`Tour ID: ${options.tourCode || '-'}`, 108, isAmendmentPdf ? 47 : 44);
    doc.text(`Check-in: ${formatDate(checkInDate)}`, 108, isAmendmentPdf ? 52 : 49);
    doc.text(`Check-out: ${formatDate(checkOutDate)}`, 108, isAmendmentPdf ? 57 : 54);

    const lineY = Math.max(logoBottomY + 6, isAmendmentPdf ? 62 : 59);
    doc.setDrawColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    doc.setLineWidth(0.5);
    doc.line(20, lineY, 190, lineY);
    topY = lineY + 8;

    const col1X = 20;
    const col2X = 110;
    
    // Hotel info
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text("HOTEL RESERVATIONS TO:", col1X, topY);
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    doc.text(hotel?.name || 'Hotel Partner', col1X, topY + 5);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    let supplierY = topY + 10;
    if (hotel?.location_address) {
        const splitAddr = doc.splitTextToSize(hotel.location_address, 80);
        doc.text(splitAddr, col1X, supplierY);
        supplierY += (splitAddr.length * 4.5);
    }
    if (hotel?.hotel_class) {
        doc.text(`Class: ${hotel.hotel_class}`, col1X, supplierY);
        supplierY += 4.5;
    }
    if (hotel?.reservation_email) {
        doc.text(`Email: ${hotel.reservation_email}`, col1X, supplierY);
        supplierY += 4.5;
    }

    // Issuer Info (Nilathra Collection)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text("FROM:", col2X, topY);
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    doc.text("Nilathra Collection", col2X, topY + 5);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    
    let issuerY = topY + 10;
    if (appSettings?.[Settings.Address]) {
        const splitIssuer = doc.splitTextToSize(appSettings[Settings.Address], 80);
        doc.text(splitIssuer, col2X, issuerY);
        issuerY += (splitIssuer.length * 4.5);
    } else {
        doc.text("Nilathra Collection (Pvt) Ltd", col2X, issuerY);
        doc.text("2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250", col2X, issuerY + 4.5);
        issuerY += 9;
    }
    doc.text(`Agent Name: ${agentName}`, col2X, issuerY);
    doc.text(`Email: concierge@nilathra.com`, col2X, issuerY + 4.5);

    const infoMaxY = Math.max(supplierY, issuerY + 9);
    topY = infoMaxY + 8;

    // Guest Occupancy details
    const adults = touristData?.preferences?.adults || 2;
    const children = touristData?.preferences?.children || 0;
    const infants = touristData?.preferences?.infants || 0;
    let occupancyStr = `${adults} Adults`;
    if (children > 0) occupancyStr += `, ${children} Children`;
    if (infants > 0) occupancyStr += `, ${infants} Infants`;

    const poGuestName = `${touristData?.profile?.first_name || ''} ${touristData?.profile?.last_name || ''}`.trim();
    const poGuestPassport = touristData?.profile?.passport_number || '';
    let poGuestLine = '';
    if (poGuestName) {
        poGuestLine = `Guest: ${poGuestName}${poGuestPassport ? `   |   Passport No: ${poGuestPassport}` : ''}`;
    } else if (poGuestPassport) {
        poGuestLine = `Passport No: ${poGuestPassport}`;
    }
    const poGuestEmail = touristData?.profile?.email || '';
    const poGuestEmailLine = poGuestEmail ? `Email: ${poGuestEmail}` : '';
    const poGuestExtraLines = (poGuestLine ? 1 : 0) + (poGuestEmailLine ? 1 : 0);

    doc.setFillColor(245, 243, 239);
    doc.rect(20, topY, 170, 15 + poGuestExtraLines * 5, 'F');
    
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text(`GUEST DETAILS & OCCUPANCY:`, 24, topY + 6);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    let guestTextY = topY + 11;
    if (poGuestLine) {
        doc.text(poGuestLine, 24, guestTextY);
        guestTextY += 5;
    }
    if (poGuestEmailLine) {
        doc.text(poGuestEmailLine, 24, guestTextY);
        guestTextY += 5;
    }
    doc.text(occupancyStr, 24, guestTextY);

    topY += 21 + poGuestExtraLines * 5;

    // Global Standard PO Amendment / Change Order Justification Box
    if (options.amendment?.isAmendment) {
        const am = options.amendment;
        const confNo = am.confirmationNumber || options.confirmationNumber || '';
        const deltaSign = am.delta > 0 ? '+' : am.delta < 0 ? '-' : '';
        const financialLine = `Original PO Total: USD ${am.previousTotal.toFixed(2)}   |   Revised PO Total: USD ${am.revisedTotal.toFixed(2)}   |   Net Change: ${deltaSign}USD ${Math.abs(am.delta).toFixed(2)}`;
        const detailLines: string[] = [];
        if (confNo) detailLines.push(`Hotel Confirmation / Booking Ref No: ${confNo}`);
        detailLines.push(financialLine);
        if (am.category) detailLines.push(`Amendment Category: ${am.category}`);
        if (am.reason) detailLines.push(`Justification / Reason: ${am.reason}`);
        if (am.waiverReference) detailLines.push(`Supplier Confirmation / Cancellation Waiver Ref: ${am.waiverReference}`);
        if (am.delta < -0.005) {
            detailLines.push(
                `Cancellation Policy & Settlement Notice: This Amended Purchase Order reflects the mutually agreed booking modification / waiver and supersedes the previous total. Kindly issue a revised Final Invoice or Credit Note for USD ${am.revisedTotal.toFixed(2)} and confirm receipt in writing.`
            );
        } else {
            detailLines.push(
                `Notice: This Amended Purchase Order supersedes the previous booking schedule. Kindly confirm acceptance of the revised terms and updated total of USD ${am.revisedTotal.toFixed(2)}.`
            );
        }

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        const wrappedDetailLines: string[] = [];
        for (const l of detailLines) {
            const wrapped = doc.splitTextToSize(l, 162);
            wrappedDetailLines.push(...wrapped);
        }
        const boxHeight = 10 + wrappedDetailLines.length * 4.2 + 3;

        doc.setFillColor(255, 251, 235); // subtle amber-50
        doc.setDrawColor(217, 119, 6);   // amber-600 border
        doc.setLineWidth(0.35);
        doc.rect(20, topY, 170, boxHeight, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(146, 64, 14); // amber-800
        doc.text("PURCHASE ORDER AMENDMENT / CHANGE ORDER SUMMARY", 24, topY + 6);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
        let amY = topY + 11;
        for (const wl of wrappedDetailLines) {
            doc.text(wl, 24, amY);
            amY += 4.2;
        }
        topY += boxHeight + 6;
    }

    const sleepStays = sortedStays.filter(s => s && !s.isCustomPO && (s.activity_type === 'sleep' || s.type === 'sleep'));
    const customStays = sortedStays.filter(s => s && (s.isCustomPO || (s.activity_type !== 'sleep' && s.type !== 'sleep')));

    let calculatedSubtotal = 0;

    // 1. Render sleepStays table
    if (sleepStays.length > 0) {
        doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.rect(20, topY, 170, 7, 'F');
        
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text("Stay Date / Day", 24, topY + 5);
        doc.text("Room Category", 75, topY + 5);
        doc.text("Meal Plan", 125, topY + 5);
        doc.text("Qty", 148, topY + 5, { align: 'center' });
        doc.text("Unit Rate", 168, topY + 5, { align: 'right' });
        doc.text("Total", 188, topY + 5, { align: 'right' });
        
        topY += 7;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

        for (const act of sleepStays) {
            const room = hotel?.hotel_rooms?.find((r: any) => r.id === act.hotel_room_id);
            const dayNum = act.tour_itineraries?.day_number || act.day_number || act.dayNumber || 0;
            const dateVal = act.tour_itineraries?.date;
            const displayDate = dateVal ? formatDate(dateVal) : `Day ${dayNum}`;

            const sizes: RoomSizeName[] = ['single_room', 'double_room', 'twin_room', 'triple_room', 'family_room'];
            const activeRooms = sizes.map(size => {
                const count = (act as any)[`${size}_count`] || 0;
                const label = size.split('_')[0];
                const displayType = label.charAt(0).toUpperCase() + label.slice(1);
                return { type: displayType, count };
            }).filter(r => r.count > 0);

            let roomDesc = '';
            let totalQty = 0;
            let mealPlanText = act.meal_plan || 'BB';

            const resolvedRoomName = act?.id ? options.roomNames?.[act.id] : '';
            if (activeRooms.length === 0) {
                roomDesc = resolvedRoomName || (room?.room_name ? (room.room_standard ? `${room.room_name} (${room.room_standard})` : room.room_name) : 'Room Details TBD');
                totalQty = act.quantity || 1;
            } else {
                roomDesc = resolvedRoomName || activeRooms.map(r => `${r.count} x ${r.type}`).join(', ');
                totalQty = activeRooms.reduce((acc, r) => acc + r.count, 0);
            }

            if (act.description) {
                roomDesc += ` - ${act.description}`;
            }

            const unitCost = Number(act.contracted_price ?? 0);
            const totalCost = Number(act.contracted_total_price ?? (totalQty * unitCost));
            calculatedSubtotal += totalCost;

            const splitDesc = doc.splitTextToSize(roomDesc, 48);
            const cellHeight = Math.max(8, splitDesc.length * 4.5 + 2);

            if (topY + cellHeight > 270) {
                doc.addPage();
                topY = 20;
                doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                doc.rect(20, topY, 170, 7, 'F');
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(8.5);
                doc.setTextColor(255, 255, 255);
                doc.text("Stay Date / Day", 24, topY + 5);
                doc.text("Room Category", 75, topY + 5);
                doc.text("Meal Plan", 125, topY + 5);
                doc.text("Qty", 148, topY + 5, { align: 'center' });
                doc.text("Unit Rate", 168, topY + 5, { align: 'right' });
                doc.text("Total", 188, topY + 5, { align: 'right' });
                topY += 7;
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8.5);
                doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
            }

            doc.setDrawColor(230, 230, 230);
            doc.setLineWidth(0.2);
            doc.line(20, topY + cellHeight, 190, topY + cellHeight);

            doc.text(displayDate, 24, topY + 5);
            doc.text(splitDesc, 75, topY + 5);
            doc.text(mealPlanText, 125, topY + 5);
            doc.text(String(totalQty), 148, topY + 5, { align: 'center' });
            doc.text(`$${unitCost.toFixed(2)}`, 168, topY + 5, { align: 'right' });
            doc.text(`$${totalCost.toFixed(2)}`, 188, topY + 5, { align: 'right' });

            topY += cellHeight;
        }
    }

    // 2. Render customStays table
    if (customStays.length > 0) {
        topY += (sleepStays.length > 0 ? 10 : 0);
        if (topY > 250) {
            doc.addPage();
            topY = 20;
        }

        doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.rect(20, topY, 170, 7, 'F');
        
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text("Service Date / Day", 24, topY + 5);
        doc.text("Requested Service / Activity", 75, topY + 5);
        doc.text("Qty", 148, topY + 5, { align: 'center' });
        doc.text("Unit Rate", 168, topY + 5, { align: 'right' });
        doc.text("Total", 188, topY + 5, { align: 'right' });
        
        topY += 7;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

        for (const act of customStays) {
            const dayNum = act.tour_itineraries?.day_number || act.day_number || act.dayNumber || 0;
            const dateVal = act.service_date || act.tour_itineraries?.date;
            const displayDate = dateVal ? formatDate(dateVal) : (dayNum > 0 ? `Day ${dayNum}` : 'TBD');

            const descSuffix = act.description ? ` - ${act.description}` : '';
            const roomDesc = `${act.title || act.name || 'Additional Service'}${descSuffix}`;
            const totalQty = act.quantity || 1;

            const unitCost = Number(act.contracted_price ?? 0);
            const totalCost = Number(act.contracted_total_price ?? (totalQty * unitCost));
            calculatedSubtotal += totalCost;

            const splitDesc = doc.splitTextToSize(roomDesc, 68);
            const cellHeight = Math.max(8, splitDesc.length * 4.5 + 2);

            if (topY + cellHeight > 270) {
                doc.addPage();
                topY = 20;
                doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
                doc.rect(20, topY, 170, 7, 'F');
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(8.5);
                doc.setTextColor(255, 255, 255);
                doc.text("Service Date / Day", 24, topY + 5);
                doc.text("Requested Service / Activity", 75, topY + 5);
                doc.text("Qty", 148, topY + 5, { align: 'center' });
                doc.text("Unit Rate", 168, topY + 5, { align: 'right' });
                doc.text("Total", 188, topY + 5, { align: 'right' });
                topY += 7;
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8.5);
                doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
            }

            doc.setDrawColor(230, 230, 230);
            doc.setLineWidth(0.2);
            doc.line(20, topY + cellHeight, 190, topY + cellHeight);

            doc.text(displayDate, 24, topY + 5);
            doc.text(splitDesc, 75, topY + 5);
            doc.text(String(totalQty), 148, topY + 5, { align: 'center' });
            doc.text(`$${unitCost.toFixed(2)}`, 168, topY + 5, { align: 'right' });
            doc.text(`$${totalCost.toFixed(2)}`, 188, topY + 5, { align: 'right' });

            topY += cellHeight;
        }
    }

    topY += 8;

    const hasDriverMeal = stays.some(s => s && s.driver_meal_included);
    const hasDriverAcc = stays.some(s => s && s.driver_acc_included);
    const hasParking = stays.some(s => s && s.parking_included);
    const guideRoomDisc = stays.find(s => s && s.guide_room_discount)?.guide_room_discount;

    const agreedInclusions: string[] = [];
    if (hasDriverMeal) agreedInclusions.push("Driver Meals: Included");
    if (hasDriverAcc) agreedInclusions.push("Driver Accommodation: Provided FOC");
    if (hasParking) agreedInclusions.push("On-Site Parking: Included");
    if (guideRoomDisc && guideRoomDisc !== 'None') {
        agreedInclusions.push(`Guide Room Discount: ${guideRoomDisc}`);
    }
    if (options.mealProvided) agreedInclusions.push("Driver Meal Provided: Yes");
    if (options.accommodationProvided) agreedInclusions.push("Driver Accommodation Provided: Yes");

    if (agreedInclusions.length > 0) {
        if (topY + (agreedInclusions.length * 4.5) + 12 > 270) {
            doc.addPage();
            topY = 20;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.text("AGREED SPECIAL INCLUSIONS / SERVICES:", 20, topY);
        topY += 6;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

        agreedInclusions.forEach((inc, idx) => {
            doc.text(`- ${inc}`, 24, topY + (idx * 4.5));
        });
        topY += (agreedInclusions.length * 4.5) + 6;
    }

    topY = drawVendorNotes(doc, options.vendorNotes, topY, primaryColor, charcoalColor);

    if (topY > 230) {
        doc.addPage();
        topY = 20;
    }

    // Totals Section
    const disc = options.discount || 0;
    const tx = options.tax || 0;
    const finalTotal = calculatedSubtotal + tx - disc;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

    if (disc > 0 || tx > 0) {
        doc.text("Subtotal:", 118, topY);
        doc.text(`$${calculatedSubtotal.toFixed(2)}`, 188, topY, { align: 'right' });
        topY += 5.5;

        if (disc > 0) {
            doc.text("Discount:", 118, topY);
            doc.text(`-$${disc.toFixed(2)}`, 188, topY, { align: 'right' });
            topY += 5.5;
        }

        if (tx > 0) {
            doc.text("Tax:", 118, topY);
            doc.text(`+$${tx.toFixed(2)}`, 188, topY, { align: 'right' });
            topY += 5.5;
        }
        
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.2);
        doc.line(118, topY - 1.5, 190, topY - 1.5);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text("Total Amount Payable:", 118, topY);
    doc.text(`$${finalTotal.toFixed(2)}`, 188, topY, { align: 'right' });
    topY += 12;

    // Digital Signature Placement
    if (options.requireSignature && options.signatureImage) {
        try {
            const sigBase64 = await getBase64OrLoad(options.signatureImage);
            
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9.5);
            doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.text("AUTHORIZED REPRESENTATIVE SIGNATURE:", 20, topY);
            
            // Draw signature image
            doc.addImage(sigBase64, 'PNG', 20, topY + 3, 40, 16);
            
            doc.setDrawColor(180, 180, 180);
            doc.setLineWidth(0.25);
            doc.line(20, topY + 20, 75, topY + 20);
            
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.5);
            doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
            doc.text("Nilathra Collection Operations", 20, topY + 23.5);
            
            topY += 28;
        } catch (e) {
            console.error("Failed to add digital signature to PO PDF:", e);
        }
    }

    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(150, 150, 150);
        doc.text(`Page ${i} of ${totalPages}`, 105, 287, { align: 'center' });
        doc.text("Nilathra Collection - Luxury Unfiltered - Colombo, Sri Lanka", 20, 287);
    }

    return doc;
};

/**
 * Generates a transport-specific Purchase Order PDF.
 * Mirrors the hotel PO layout but replaces room/stay tables with:
 *   - PO Summary (provider, duration, vehicle count, total)
 *   - Vehicle Specs (make, qty, model year, day rate)
 *   - Chauffeur Requirements
 *   - Day-by-day Route Schedule table (Day | Date | From→To | Est. KM | Day Rate | Total)
 */
export const generateTransportPoPdf = async (
    hotel: any,
    stays: any[],
    appSettings: any,
    agentName: string,
    touristData: any,
    options: {
        requireSignature: boolean;
        signatureImage: string;
        poNumber?: string;
        tourCode?: string | null;
        vendorNotes?: string;
        discount?: number;
        tax?: number;
        transportRequirement?: any;
        poBlockId?: string;
        dailyVehicleAssignments?: Record<number, any[]>;
        dailyDriverAssignments?: Record<number, any[]>;
        dailyTransportAssignments?: Record<number, any[]>;
        masterData?: any;
    }
): Promise<any> => {
    const jspdfModule = await loadJsPDF();
    if (!jspdfModule) return null;
    const { jsPDF } = jspdfModule;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    const primaryColor   = [27, 58, 45];    // #1B3A2D
    const secondaryColor = [201, 168, 76];  // #C9A84C
    const charcoalColor  = [51, 51, 51];    // #333333
    const lightBg        = [245, 243, 239]; // #F5F3EF
    const headerBg       = [234, 232, 228]; // #EAE8E4

    let topY = 20;
    let logoBottomY = 20;

    // ─── Logo ────────────────────────────────────────────────────────────────
    if (appSettings?.[Settings.Company_Logo]) {
        try {
            const logoBase64 = await getBase64ImageFromUrl(appSettings[Settings.Company_Logo]);
            const dims = await getImageDimensions(logoBase64);
            const aspectRatio = dims.width / dims.height;
            let logoWidth = 40;
            let logoHeight = logoWidth / aspectRatio;
            if (logoHeight > 16) { logoHeight = 16; logoWidth = logoHeight * aspectRatio; }
            doc.addImage(logoBase64, 'PNG', 20, topY, logoWidth, logoHeight);
            logoBottomY = topY + logoHeight;
        } catch {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(22);
            doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.text('NILATHRA COLLECTION', 20, topY + 10);
            logoBottomY = topY + 15;
        }
    } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(22);
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.text('NILATHRA COLLECTION', 20, topY + 10);
        logoBottomY = topY + 15;
    }

    // ─── PO Title + Meta (top-right) ─────────────────────────────────────────
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('PURCHASE ORDER', 108, 28);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

    const formattedDate = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const poNum = options.poNumber || `PO-TRA-${Date.now().toString().slice(-6)}`;

    doc.text(`Date: ${formattedDate}`, 108, 34);
    doc.text(`PO Number: ${poNum}`, 108, 39);
    doc.text(`Tour ID: ${options.tourCode || '-'}`, 108, 44);
    doc.text(`Vendor Type: Transport Provider`, 108, 49);

    // ─── Divider ─────────────────────────────────────────────────────────────
    const lineY = Math.max(logoBottomY + 6, 57);
    doc.setDrawColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    doc.setLineWidth(0.5);
    doc.line(20, lineY, 190, lineY);
    topY = lineY + 8;

    // ─── Supplier & Issuer columns ────────────────────────────────────────────
    const col1X = 20;
    const col2X = 110;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('TRANSPORT SERVICES TO:', col1X, topY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    doc.text(hotel?.name || 'Transport Provider', col1X, topY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    let supplierY = topY + 10;
    if (hotel?.address || hotel?.location_address) {
        const addr = hotel.address || hotel.location_address;
        const splitAddr = doc.splitTextToSize(addr, 80);
        doc.text(splitAddr, col1X, supplierY);
        supplierY += splitAddr.length * 4.5;
    }
    if (hotel?.reservation_email || hotel?.email) {
        doc.text(`Email: ${hotel.reservation_email || hotel.email}`, col1X, supplierY);
        supplierY += 4.5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('FROM:', col2X, topY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    doc.text('Nilathra Collection', col2X, topY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    let issuerY = topY + 10;
    if (appSettings?.[Settings.Address]) {
        const splitIssuer = doc.splitTextToSize(appSettings[Settings.Address], 80);
        doc.text(splitIssuer, col2X, issuerY);
        issuerY += splitIssuer.length * 4.5;
    } else {
        doc.text('Nilathra Collection (Pvt) Ltd', col2X, issuerY);
        doc.text('2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250', col2X, issuerY + 4.5);
        issuerY += 9;
    }
    doc.text(`Agent: ${agentName}`, col2X, issuerY);
    doc.text('Email: concierge@nilathra.com', col2X, issuerY + 4.5);

    topY = Math.max(supplierY, issuerY + 9) + 8;

    // ─── Extract Data Context ──────────────────────────────────────────────────
    const blockProviderId = hotel?.id || null;
    const dailyVehicleAssignments = options.dailyVehicleAssignments || {};
    const dailyDriverAssignments = options.dailyDriverAssignments || {};
    const dailyTransportAssignments = options.dailyTransportAssignments || {};
    const masterData = options.masterData || {};
    const tpReq: any = options.transportRequirement || {};

    const formatDate = (dateStr: string) => {
        if (!dateStr) return '-';
        try {
            const d = new Date(dateStr);
            return isNaN(d.getTime()) ? dateStr : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        } catch { return dateStr; }
    };

    // Group stays by service_date or day_number
    const sortedStays = [...stays].sort((a, b) => {
        const dayA = a.tour_itineraries?.day_number || a.day_number || 0;
        const dayB = b.tour_itineraries?.day_number || b.day_number || 0;
        return dayA - dayB;
    });

    const dayGroups: Record<string, any[]> = {};
    for (const leg of sortedStays) {
        const key = leg.service_date
            ? new Date(leg.service_date).toISOString().split('T')[0]
            : leg.tour_itineraries?.date
                ? new Date(leg.tour_itineraries.date).toISOString().split('T')[0]
                : `day-${leg.tour_itineraries?.day_number ?? 'x'}`;
        if (!dayGroups[key]) dayGroups[key] = [];
        dayGroups[key].push(leg);
    }
    const dayEntries = Object.entries(dayGroups).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
    const durationDays = dayEntries.length;

    // Aggregate unique assigned vehicles & drivers across all days
    const uniqueVehiclesMap = new Map<string, any>();
    const uniqueDriversMap = new Map<string, any>();

    dayEntries.forEach(([dateKey, legs], idx) => {
        const first = legs[0] as any;
        const dayNum = Number(first.tour_itineraries?.day_number || first.day_number || idx + 1);

        const blockTransportsForDay = (dailyTransportAssignments[dayNum] || [])
            .filter((t: any) => !blockProviderId || t.transport_provider_id === blockProviderId);
        const blockVehicleIds = new Set(blockTransportsForDay.map((t: any) => t.vehicle_id).filter(Boolean));
        const blockDriverIds = new Set(blockTransportsForDay.map((t: any) => t.driver_id).filter(Boolean));

        const assignedVehicles = (dailyVehicleAssignments[dayNum] || []).filter((vAss: any) => {
            if (blockVehicleIds.size > 0) return blockVehicleIds.has(vAss.vehicle_id);
            if (blockProviderId) {
                const vObj = masterData.transportVehicles?.find((mv: any) => mv.id === vAss.vehicle_id) || vAss.vehicles || vAss.vehicle;
                const provId = vAss.transport_provider_id || vObj?.transport_provider_id;
                return provId === blockProviderId;
            }
            return false;
        });

        assignedVehicles.forEach((vAss: any) => {
            const vId = vAss.vehicle_id || vAss.id;
            if (!vId) return;
            const vObj = masterData.transportVehicles?.find((mv: any) => mv.id === vId) || vAss.vehicles || vAss.vehicle;
            const vName = vObj?.make_and_model || [vObj?.make, vObj?.model].filter(Boolean).join(' ') || vAss.vehicle_name || 'Vehicle';
            const vNo = vObj?.vehicle_number || vAss.vehicle_number || '';
            const key = vId;

            if (!uniqueVehiclesMap.has(key)) {
                uniqueVehiclesMap.set(key, {
                    name: vName,
                    regNo: vNo,
                    type: vObj?.vehicle_type || 'Transport Vehicle',
                    days: [dayNum],
                    totalKm: Number(vAss.distance_km) || 0,
                    rate: Number(vAss.contracted_per_day_rate) || Number(vObj?.day_rate) || 0
                });
            } else {
                const existing = uniqueVehiclesMap.get(key)!;
                if (!existing.days.includes(dayNum)) existing.days.push(dayNum);
                existing.totalKm += Number(vAss.distance_km) || 0;
            }
        });

        const dayDrivers = (dailyDriverAssignments[dayNum] || []).filter((dAss: any) => {
            if (blockDriverIds.size > 0) return blockDriverIds.has(dAss.driver_id);
            if (blockProviderId) {
                const dObj = masterData.drivers?.find((md: any) => md.id === dAss.driver_id) || dAss.driver || dAss.drivers;
                const provId = dAss.transport_provider_id || dObj?.transport_provider_id;
                return provId === blockProviderId;
            }
            return false;
        });

        dayDrivers.forEach((dAss: any) => {
            const dId = dAss.driver_id || dAss.id;
            if (!dId) return;
            const dObj = masterData.drivers?.find((md: any) => md.id === dId) || dAss.driver || dAss.drivers;
            const dName = dObj?.driver_name || dObj?.name || dAss.driver_name || 'Assigned Driver';
            const dPhone = dObj?.phone_number || dObj?.contact_number || dObj?.mobile || dAss.contact_number || '';
            const dLic = dObj?.driving_license_number || dObj?.license_number || '';
            const key = dId;

            if (!uniqueDriversMap.has(key)) {
                uniqueDriversMap.set(key, {
                    name: dName,
                    phone: dPhone,
                    license: dLic,
                    days: [dayNum]
                });
            } else {
                const existing = uniqueDriversMap.get(key)!;
                if (!existing.days.includes(dayNum)) existing.days.push(dayNum);
            }
        });
    });

    // Compute Schedule Line Items and Total PO Value
    let tpSubtotal = 0;
    const scheduleRowsData: any[] = [];

    dayEntries.forEach(([dateKey, legs], idx) => {
        const first = legs[0] as any;
        const dayNum = Number(first.tour_itineraries?.day_number || first.day_number || idx + 1);
        const dispDate = dateKey.startsWith('day-') ? `Day ${dayNum}` : formatDate(dateKey);
        const totalKm = legs.reduce((s: number, l: any) => s + (parseFloat(String(l.distance || '').replace(/[^\d.]/g, '')) || 0), 0);

        const blockTransportsForDay = (dailyTransportAssignments[dayNum] || [])
            .filter((t: any) => !blockProviderId || t.transport_provider_id === blockProviderId);
        const blockVehicleIds = new Set(blockTransportsForDay.map((t: any) => t.vehicle_id).filter(Boolean));
        const blockDriverIds = new Set(blockTransportsForDay.map((t: any) => t.driver_id).filter(Boolean));

        const assignedVehicles = (dailyVehicleAssignments[dayNum] || []).filter((vAss: any) => {
            if (blockVehicleIds.size > 0) return blockVehicleIds.has(vAss.vehicle_id);
            if (blockProviderId) {
                const vObj = masterData.transportVehicles?.find((mv: any) => mv.id === vAss.vehicle_id) || vAss.vehicles || vAss.vehicle;
                const provId = vAss.transport_provider_id || vObj?.transport_provider_id;
                return provId === blockProviderId;
            }
            return false;
        });

        const dayDrivers = (dailyDriverAssignments[dayNum] || []).filter((dAss: any) => {
            if (blockDriverIds.size > 0) return blockDriverIds.has(dAss.driver_id);
            if (blockProviderId) {
                const dObj = masterData.drivers?.find((md: any) => md.id === dAss.driver_id) || dAss.driver || dAss.drivers;
                const provId = dAss.transport_provider_id || dObj?.transport_provider_id;
                return provId === blockProviderId;
            }
            return false;
        });

        const savedVehicleKm = assignedVehicles.reduce((s: number, v: any) => s + (Number(v.distance_km) || 0), 0);
        const effectiveKm = savedVehicleKm > 0 ? savedVehicleKm : totalKm;

        const vehicleContractedRate = assignedVehicles.reduce(
            (sum: number, v: any) => sum + Number(v.contracted_per_day_rate || 0), 0
        );

        let dayRate = vehicleContractedRate || legs.reduce((s: number, l: any) => s + (Number(l.contracted_total_price) || 0), 0);
        if (dayRate === 0) {
            let baseRate = 0;
            const tpVehiclesList = tpReq.transport_requirement_vehicles || [];
            for (const rv of tpVehiclesList) {
                const v = rv.vehicle || {};
                baseRate += (Number(v.day_rate) || 0) * (Number(rv.quantity) || 1);
            }
            dayRate = baseRate;
        }
        tpSubtotal += dayRate;

        // Vehicle names
        const vehicleNames: string[] = [];
        assignedVehicles.forEach((vAss: any) => {
            const vObj = masterData.transportVehicles?.find((mv: any) => mv.id === vAss.vehicle_id) || vAss.vehicles || vAss.vehicle;
            if (vObj) {
                const name = vObj.make_and_model || [vObj.make, vObj.model].filter(Boolean).join(' ');
                const vNo = vObj.vehicle_number ? `(${vObj.vehicle_number})` : '';
                const full = [name, vNo].filter(Boolean).join(' ');
                if (full && !vehicleNames.includes(full)) vehicleNames.push(full);
            }
        });

        // Driver names
        const driverNames: string[] = [];
        dayDrivers.forEach((dAss: any) => {
            const dObj = masterData.drivers?.find((md: any) => md.id === dAss.driver_id) || dAss.driver || dAss.drivers;
            if (dObj) {
                const dName = dObj.driver_name || dObj.name;
                const dPhone = dObj.phone_number ? `(${dObj.phone_number})` : '';
                const fullD = [dName, dPhone].filter(Boolean).join(' ');
                if (fullD && !driverNames.includes(fullD)) driverNames.push(fullD);
            }
        });

        // Route string
        const isStayDay = totalKm === 0 || legs.every((l: any) => 
            (l.title || '').toLowerCase().includes('driver and vehicle stays') || 
            (l.title || '').toLowerCase().includes('vehicle and driver stays')
        );

        let routeStr = '';
        if (isStayDay) {
            routeStr = 'Vehicle and Driver Stays';
        } else {
            let origin = '';
            let destination = '';
            const firstLeg = legs[0] as any;
            const lastLeg = legs[legs.length - 1] as any;

            const titleMatch = (firstLeg.title || '').match(/(.+?)\s+to\s+(.+)/i);
            const locationMatch = (firstLeg.location_name || '').match(/(.+?)\s+to\s+(.+)/i);

            if (locationMatch && locationMatch[1] && locationMatch[2]) {
                origin = locationMatch[1].trim();
                destination = locationMatch[2].trim();
            } else if (titleMatch && titleMatch[1] && titleMatch[2] && !titleMatch[1].toLowerCase().includes('travel') && !titleMatch[1].toLowerCase().includes('journey') && !titleMatch[1].toLowerCase().includes('transfer')) {
                origin = titleMatch[1].trim();
                destination = titleMatch[2].trim();
            } else {
                destination = lastLeg.location_name || lastLeg.title || 'Destination';
                const idx = sortedStays.findIndex(s => s.id === firstLeg.id);
                if (idx > 0) {
                    for (let i = idx - 1; i >= 0; i--) {
                        const prev = sortedStays[i];
                        if (prev && prev.location_name && prev.location_name !== destination) {
                            origin = prev.location_name;
                            break;
                        }
                    }
                }
                if (!origin) origin = firstLeg.pickup_location || 'Origin';
            }
            routeStr = `${origin} to ${destination}`;
        }

        scheduleRowsData.push({
            dayNum,
            dispDate,
            routeStr,
            effectiveKm,
            dayRate,
            vehicles: vehicleNames,
            drivers: driverNames
        });
    });

    const adults   = touristData?.preferences?.adults   || 2;
    const children = touristData?.preferences?.children || 0;
    const infants  = touristData?.preferences?.infants  || 0;
    let occupancyStr = `${adults} Adults`;
    if (children > 0) occupancyStr += `, ${children} Children`;
    if (infants  > 0) occupancyStr += `, ${infants} Infants`;

    // ─── PO Summary Box (matching email summary) ─────────────────────────────
    const vehicleCount = uniqueVehiclesMap.size || tpReq.number_of_vehicles || (tpReq.transport_requirement_vehicles?.reduce((s: number, rv: any) => s + (rv.quantity || 1), 0)) || 1;
    const tpTotalDisplay = tpSubtotal > 0 ? `$${tpSubtotal.toFixed(2)}` : 'As per quotation';

    doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
    doc.rect(20, topY, 170, 26, 'F');
    doc.setDrawColor(230, 228, 224);
    doc.setLineWidth(0.3);
    doc.rect(20, topY, 170, 26, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('PURCHASE ORDER SUMMARY', 24, topY + 5.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    
    doc.text(`PO Number: ${poNum}  |  Tour ID: ${options.tourCode || '-'}`, 24, topY + 11);
    doc.text(`Transport Provider: ${hotel?.name || 'Transport Provider'}`, 24, topY + 16);
    doc.text(`Guest Occupancy: ${occupancyStr}`, 24, topY + 21);

    doc.text(`Duration: ${durationDays} Day${durationDays !== 1 ? 's' : ''}`, 110, topY + 11);
    doc.text(`Assigned Vehicles: ${vehicleCount}`, 110, topY + 16);
    doc.setFont('helvetica', 'bold');
    doc.text(`Total PO Value: ${tpTotalDisplay}`, 110, topY + 21);

    topY += 32;

    // ─── Vehicle Specs Section ────────────────────────────────────────────────
    if (topY > 235) { doc.addPage(); topY = 20; }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('AGREED VEHICLE DETAILS', 20, topY);
    topY += 5;

    // Table Header
    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.rect(20, topY, 170, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('Vehicle Make & Model', 24, topY + 5);
    doc.text('Reg No.',             85, topY + 5);
    doc.text('Category',           112, topY + 5);
    doc.text('Assigned Days',      145, topY + 5);
    doc.text('Day Rate',           188, topY + 5, { align: 'right' });
    topY += 7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

    if (uniqueVehiclesMap.size > 0) {
        let vIdx = 0;
        uniqueVehiclesMap.forEach((vData: any) => {
            if (topY + 7 > 270) { doc.addPage(); topY = 20; }
            if (vIdx % 2 === 1) {
                doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
                doc.rect(20, topY, 170, 7, 'F');
            }
            doc.setDrawColor(230, 230, 230);
            doc.setLineWidth(0.2);
            doc.line(20, topY + 7, 190, topY + 7);

            const daysStr = vData.days.map((d: number) => `Day ${d}`).join(', ');
            const rateStr = vData.rate > 0 ? `$${vData.rate.toFixed(2)}` : 'As quoted';

            doc.text(doc.splitTextToSize(vData.name, 58), 24, topY + 5);
            doc.text(vData.regNo || '-', 85, topY + 5);
            doc.text(doc.splitTextToSize(vData.type, 30), 112, topY + 5);
            doc.text(doc.splitTextToSize(daysStr, 38), 145, topY + 5);
            doc.text(rateStr, 188, topY + 5, { align: 'right' });
            topY += 7;
            vIdx++;
        });
    } else {
        const reqVehicles = tpReq.transport_requirement_vehicles || [];
        if (reqVehicles.length > 0) {
            reqVehicles.forEach((rv: any, idx: number) => {
                if (topY + 7 > 270) { doc.addPage(); topY = 20; }
                const v = rv.vehicle || {};
                const label = v.make_and_model || v.make || tpReq.vehicle_make || 'Vehicle';
                const type = v.vehicle_type || 'Standard';
                const rate = Number(v.day_rate) || 0;

                if (idx % 2 === 1) {
                    doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
                    doc.rect(20, topY, 170, 7, 'F');
                }
                doc.setDrawColor(230, 230, 230); doc.setLineWidth(0.2);
                doc.line(20, topY + 7, 190, topY + 7);

                doc.text(label, 24, topY + 5);
                doc.text('-', 85, topY + 5);
                doc.text(type, 112, topY + 5);
                doc.text('All Days', 145, topY + 5);
                doc.text(rate > 0 ? `$${rate.toFixed(2)}` : 'As quoted', 188, topY + 5, { align: 'right' });
                topY += 7;
            });
        } else {
            doc.text('As per agreed quotation', 24, topY + 5);
            doc.setDrawColor(230, 230, 230); doc.line(20, topY + 7, 190, topY + 7);
            topY += 7;
        }
    }

    topY += 10;

    // ─── Chauffeur & Driver Assignments Section ───────────────────────────────
    if (topY > 235) { doc.addPage(); topY = 20; }

    const chauffeurLines: string[] = [];
    if (tpReq.chauffeur_required !== false)        chauffeurLines.push('Chauffeur: Required');
    if (tpReq.chauffeur_speak_english !== false)   chauffeurLines.push('English Speaking: Yes');
    if (tpReq.chauffeur_other_languages)           chauffeurLines.push(`Other Languages: ${tpReq.chauffeur_other_languages}`);
    if (tpReq.chauffeur_accommodation_needed)      chauffeurLines.push('Chauffeur Accommodation: Included');
    if (tpReq.chauffeur_meal_needed)               chauffeurLines.push('Chauffeur Meals: Included');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('CHAUFFEUR & DRIVER ASSIGNMENTS', 20, topY);
    topY += 5;

    let driverBoxHeight = (chauffeurLines.length * 4.5) + 6;
    if (uniqueDriversMap.size > 0) {
        driverBoxHeight += (uniqueDriversMap.size * 5) + 6;
    }

    doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
    doc.rect(20, topY, 170, driverBoxHeight, 'F');
    doc.setDrawColor(230, 228, 224);
    doc.setLineWidth(0.2);
    doc.rect(20, topY, 170, driverBoxHeight, 'S');

    let curDriverY = topY + 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    chauffeurLines.forEach((line) => {
        doc.text(`• ${line}`, 24, curDriverY);
        curDriverY += 4.5;
    });

    if (uniqueDriversMap.size > 0) {
        curDriverY += 2;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.text('Assigned Drivers:', 24, curDriverY);
        curDriverY += 4.5;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
        uniqueDriversMap.forEach((dData: any) => {
            const phoneStr = dData.phone ? ` (${dData.phone})` : '';
            const licStr = dData.license ? ` | License: ${dData.license}` : '';
            const daysStr = ` | Days: ${dData.days.map((d: number) => `Day ${d}`).join(', ')}`;
            doc.text(`  👨‍✈️ ${dData.name}${phoneStr}${licStr}${daysStr}`, 24, curDriverY);
            curDriverY += 4.5;
        });
    }

    topY += driverBoxHeight + 10;

    // ─── Day-by-Day Route Schedule ────────────────────────────────────────────
    if (topY > 210) { doc.addPage(); topY = 20; }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('CONFIRMED TRANSPORT SCHEDULE', 20, topY);
    topY += 5;

    // Table Header
    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.rect(20, topY, 170, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    doc.text('Day / Date',     24,  topY + 5);
    doc.text('Route & Unit Assignments', 65,  topY + 5);
    doc.text('Est. KM',        152, topY + 5, { align: 'right' });
    doc.text('Day Rate (USD)', 188, topY + 5, { align: 'right' });
    topY += 7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

    scheduleRowsData.forEach((row: any, idx: number) => {
        let extraLinesCount = 0;
        if (row.vehicles && row.vehicles.length > 0) extraLinesCount += row.vehicles.length;
        if (row.drivers && row.drivers.length > 0) extraLinesCount += row.drivers.length;
        const rowHeight = Math.max(9, 6 + (extraLinesCount * 4));

        if (topY + rowHeight > 270) { doc.addPage(); topY = 20; }

        if (idx % 2 === 1) {
            doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
            doc.rect(20, topY, 170, rowHeight, 'F');
        }
        doc.setDrawColor(230, 230, 230);
        doc.setLineWidth(0.2);
        doc.line(20, topY + rowHeight, 190, topY + rowHeight);

        // Day & Date Column
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.text(`Day ${row.dayNum}`, 24, topY + 4.5);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(100, 100, 100);
        doc.text(row.dispDate, 24, topY + 8.5);

        // Route & Units Column
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
        const splitRoute = doc.splitTextToSize(row.routeStr, 80);
        doc.text(splitRoute, 65, topY + 4.5);

        let subY = topY + 4.5 + (splitRoute.length * 3.5);
        if (row.vehicles && row.vehicles.length > 0) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.5);
            doc.setTextColor(4, 120, 87); // emerald green
            row.vehicles.forEach((vStr: string) => {
                doc.text(`🚙 Vehicle: ${vStr}`, 65, subY);
                subY += 3.5;
            });
        }
        if (row.drivers && row.drivers.length > 0) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.5);
            doc.setTextColor(30, 64, 175); // blue
            row.drivers.forEach((dStr: string) => {
                doc.text(`👨‍✈️ Driver: ${dStr}`, 65, subY);
                subY += 3.5;
            });
        }

        // Est KM & Day Rate Column
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
        doc.text(row.effectiveKm > 0 ? `${row.effectiveKm} km` : '-', 152, topY + 4.5, { align: 'right' });
        doc.text(row.dayRate > 0 ? `$${row.dayRate.toFixed(2)}` : 'As quoted', 188, topY + 4.5, { align: 'right' });

        topY += rowHeight;
    });

    // Totals Footer Row
    const disc       = options.discount || 0;
    const tx         = options.tax      || 0;
    const finalTotal = tpSubtotal + tx - disc;

    doc.setFillColor(headerBg[0], headerBg[1], headerBg[2]);
    doc.rect(20, topY, 170, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('Total PO Amount', 24, topY + 5);
    doc.text(tpSubtotal > 0 ? `$${tpSubtotal.toFixed(2)}` : 'As per quotation', 188, topY + 5, { align: 'right' });
    topY += 12;

    // Discount / Tax Lines
    if (disc > 0 || tx > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
        if (disc > 0) {
            doc.text('Discount:', 118, topY);
            doc.text(`-$${disc.toFixed(2)}`, 188, topY, { align: 'right' });
            topY += 5.5;
        }
        if (tx > 0) {
            doc.text('Tax:', 118, topY);
            doc.text(`+$${tx.toFixed(2)}`, 188, topY, { align: 'right' });
            topY += 5.5;
        }
        doc.setDrawColor(200, 200, 200); doc.setLineWidth(0.2);
        doc.line(118, topY - 1.5, 190, topY - 1.5);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.text('Total Amount Payable:', 118, topY);
        doc.text(`$${finalTotal.toFixed(2)}`, 188, topY, { align: 'right' });
        topY += 12;
    }

    topY = drawVendorNotes(doc, options.vendorNotes, topY, primaryColor, charcoalColor);

    // ─── Terms Note ──────────────────────────────────────────────────────────
    if (topY + 20 > 270) { doc.addPage(); topY = 20; }
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 120);
    const termsText = 'Rates are inclusive of fuel, tolls, and standard driver allowances. Additional charges for excess kilometres must be pre-agreed with supporting documentation. This document constitutes a binding Purchase Order upon acknowledgement.';
    const termsSplit = doc.splitTextToSize(termsText, 170);
    doc.text(termsSplit, 20, topY);
    topY += termsSplit.length * 4.5 + 8;

    // ─── Signature Placement ─────────────────────────────────────────────────
    if (options.requireSignature && options.signatureImage) {
        if (topY + 32 > 270) { doc.addPage(); topY = 20; }
        try {
            const sigBase64 = await getBase64OrLoad(options.signatureImage);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.text('AUTHORIZED REPRESENTATIVE SIGNATURE:', 20, topY);
            doc.addImage(sigBase64, 'PNG', 20, topY + 3, 40, 16);
            doc.setDrawColor(180, 180, 180); doc.setLineWidth(0.25);
            doc.line(20, topY + 20, 75, topY + 20);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.5);
            doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
            doc.text('Nilathra Collection Operations', 20, topY + 23.5);
            topY += 28;
        } catch (e) {
            console.error('Failed to add signature to transport PO PDF:', e);
        }
    }

    // ─── Page Footers ────────────────────────────────────────────────────────
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(150, 150, 150);
        doc.text(`Page ${i} of ${totalPages}`, 105, 287, { align: 'center' });
        doc.text('Nilathra Collection - Luxury Unfiltered - Colombo, Sri Lanka', 20, 287);
    }

    return doc;
};

/**
 * Generates a Driver-specific Purchase Order PDF.
 * Layout:
 *   - PO Summary Header & Logo
 *   - Driver Contact & License Info (From master table / driver object)
 *   - Guest Occupancy & Assigned Period
 *   - Assigned Daily Schedule & Contracted Rates table (Day | Date | Service / Route | Contracted Rate | Total)
 *   - Terms & Digital Signature
 */
export const generateDriverPoPdf = async (
    driver: any,
    stays: any[],
    appSettings: any,
    agentName: string,
    touristData: any,
    options: {
        requireSignature: boolean;
        signatureImage: string;
        poNumber?: string;
        tourCode?: string | null;
        vendorNotes?: string;
        discount?: number;
        tax?: number;
        mealProvided?: boolean;
        accommodationProvided?: boolean;
    }
): Promise<any> => {
    const jspdfModule = await loadJsPDF();
    if (!jspdfModule) return null;
    const { jsPDF } = jspdfModule;

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    const primaryColor   = [27, 58, 45];    // #1B3A2D
    const secondaryColor = [201, 168, 76];  // #C9A84C
    const charcoalColor  = [51, 51, 51];    // #333333

    let topY = 20;
    let logoBottomY = 20;

    // Company Logo
    if (appSettings?.[Settings.Company_Logo]) {
        try {
            const logoBase64 = await getBase64ImageFromUrl(appSettings[Settings.Company_Logo]);
            const dims = await getImageDimensions(logoBase64);
            const aspectRatio = dims.width / dims.height;
            let logoWidth = 40;
            let logoHeight = logoWidth / aspectRatio;
            if (logoHeight > 16) { logoHeight = 16; logoWidth = logoHeight * aspectRatio; }
            doc.addImage(logoBase64, 'PNG', 20, topY, logoWidth, logoHeight);
            logoBottomY = topY + logoHeight;
        } catch {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(22);
            doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.text('NILATHRA COLLECTION', 20, topY + 10);
            logoBottomY = topY + 15;
        }
    } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(22);
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.text('NILATHRA COLLECTION', 20, topY + 10);
        logoBottomY = topY + 15;
    }

    // PO Title & Meta
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('PURCHASE ORDER', 108, 28);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

    const formattedDate = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const poNum = options.poNumber || `PO-DRI-${Date.now().toString().slice(-6)}`;

    doc.text(`Date: ${formattedDate}`, 108, 34);
    doc.text(`PO Number: ${poNum}`, 108, 39);
    doc.text(`Tour ID: ${options.tourCode || '-'}`, 108, 44);
    doc.text(`Vendor Type: Driver / Chauffeur`, 108, 49);

    // Divider
    const lineY = Math.max(logoBottomY + 6, 57);
    doc.setDrawColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    doc.setLineWidth(0.5);
    doc.line(20, lineY, 190, lineY);
    topY = lineY + 8;

    // Driver & Issuer Info
    const col1X = 20;
    const col2X = 110;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('DRIVER / CHAUFFEUR DETAILS TO:', col1X, topY);

    const driverName = driver?.name || `${driver?.first_name || ''} ${driver?.last_name || ''}`.trim() || 'Assigned Driver';
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    doc.text(driverName, col1X, topY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    let supplierY = topY + 10;
    if (driver?.phone) {
        doc.text(`Phone: ${driver.phone}`, col1X, supplierY);
        supplierY += 4.5;
    }
    if (driver?.license_number) {
        doc.text(`License No: ${driver.license_number}`, col1X, supplierY);
        supplierY += 4.5;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('FROM:', col2X, topY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    doc.text('Nilathra Collection', col2X, topY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    let issuerY = topY + 10;
    if (appSettings?.[Settings.Address]) {
        const splitIssuer = doc.splitTextToSize(appSettings[Settings.Address], 80);
        doc.text(splitIssuer, col2X, issuerY);
        issuerY += splitIssuer.length * 4.5;
    } else {
        doc.text('Nilathra Collection (Pvt) Ltd', col2X, issuerY);
        doc.text('2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250', col2X, issuerY + 4.5);
        issuerY += 9;
    }
    doc.text(`Agent Name: ${agentName}`, col2X, issuerY);
    doc.text('Email: concierge@nilathra.com', col2X, issuerY + 4.5);

    topY = Math.max(supplierY, issuerY + 9) + 8;

    // Guest Occupancy details
    const adults = touristData?.preferences?.adults || 2;
    const children = touristData?.preferences?.children || 0;
    const infants = touristData?.preferences?.infants || 0;
    let occupancyStr = `${adults} Adults`;
    if (children > 0) occupancyStr += `, ${children} Children`;
    if (infants > 0) occupancyStr += `, ${infants} Infants`;

    doc.setFillColor(245, 243, 239);
    doc.rect(20, topY, 170, 15, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('GUEST DETAILS & OCCUPANCY:', 24, topY + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    doc.text(occupancyStr, 24, topY + 11);

    topY += 21;

    // Driver Assigned Days Table
    const formatDate = (dateStr: string) => {
        if (!dateStr) return '-';
        try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return dateStr;
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        } catch { return dateStr; }
    };

    const sortedStays = [...stays].sort((a, b) => {
        const dayA = a.tour_itineraries?.day_number || a.day_number || a.dayNumber || 0;
        const dayB = b.tour_itineraries?.day_number || b.day_number || b.dayNumber || 0;
        return dayA - dayB;
    });

    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.rect(20, topY, 170, 7, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text('Day / Date', 24, topY + 5);
    doc.text('Assigned Service & Location', 75, topY + 5);
    doc.text('Contracted Rate', 168, topY + 5, { align: 'right' });
    doc.text('Total', 188, topY + 5, { align: 'right' });

    topY += 7;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

    let calculatedSubtotal = 0;

    for (const act of sortedStays) {
        const dayNum = act.tour_itineraries?.day_number || act.day_number || act.dayNumber || 1;
        const dateVal = act.service_date || act.tour_itineraries?.date;
        const displayDate = dateVal ? formatDate(dateVal) : `Day ${dayNum}`;
        const location = act.location_name || act.locationName || 'Chauffeur / Driver Service';
        const serviceDesc = `Day ${dayNum} Chauffeur Service (${location})`;

        const contractedRate = (act.contracted_per_day_rate !== undefined && act.contracted_per_day_rate !== null)
            ? Number(act.contracted_per_day_rate)
            : ((act.contracted_price !== undefined && act.contracted_price !== null)
                ? Number(act.contracted_price)
                : Number(act.per_day_rate ?? 0));

        calculatedSubtotal += contractedRate;

        const cellHeight = 8;
        if (topY + cellHeight > 270) {
            doc.addPage();
            topY = 20;
            doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.rect(20, topY, 170, 7, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.5);
            doc.setTextColor(255, 255, 255);
            doc.text('Day / Date', 24, topY + 5);
            doc.text('Assigned Service & Location', 75, topY + 5);
            doc.text('Contracted Rate', 168, topY + 5, { align: 'right' });
            doc.text('Total', 188, topY + 5, { align: 'right' });
            topY += 7;
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
        }

        doc.setDrawColor(230, 230, 230);
        doc.setLineWidth(0.2);
        doc.line(20, topY + cellHeight, 190, topY + cellHeight);

        doc.text(displayDate, 24, topY + 5);
        doc.text(serviceDesc, 75, topY + 5);
        doc.text(`$${contractedRate.toFixed(2)}`, 168, topY + 5, { align: 'right' });
        doc.text(`$${contractedRate.toFixed(2)}`, 188, topY + 5, { align: 'right' });

        topY += cellHeight;
    }

    topY += 8;

    // Inclusions
    const agreedInclusions: string[] = [];
    if (options.mealProvided) agreedInclusions.push("Driver Meals Provided: Yes");
    if (options.accommodationProvided) agreedInclusions.push("Driver Accommodation Provided: Yes");

    if (agreedInclusions.length > 0) {
        if (topY + (agreedInclusions.length * 4.5) + 12 > 270) {
            doc.addPage();
            topY = 20;
        }

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.5);
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.text("AGREED SPECIAL INCLUSIONS / SERVICES:", 20, topY);
        topY += 6;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

        agreedInclusions.forEach((inc, idx) => {
            doc.text(`- ${inc}`, 24, topY + (idx * 4.5));
        });
        topY += (agreedInclusions.length * 4.5) + 6;
    }

    topY = drawVendorNotes(doc, options.vendorNotes, topY, primaryColor, charcoalColor);

    if (topY > 230) {
        doc.addPage();
        topY = 20;
    }

    // Totals Section
    const disc = options.discount || 0;
    const tx = options.tax || 0;
    const finalTotal = calculatedSubtotal + tx - disc;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

    if (disc > 0 || tx > 0) {
        doc.text("Subtotal:", 118, topY);
        doc.text(`$${calculatedSubtotal.toFixed(2)}`, 188, topY, { align: 'right' });
        topY += 5.5;

        if (disc > 0) {
            doc.text("Discount:", 118, topY);
            doc.text(`-$${disc.toFixed(2)}`, 188, topY, { align: 'right' });
            topY += 5.5;
        }

        if (tx > 0) {
            doc.text("Tax:", 118, topY);
            doc.text(`+$${tx.toFixed(2)}`, 188, topY, { align: 'right' });
            topY += 5.5;
        }

        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.2);
        doc.line(118, topY - 1.5, 190, topY - 1.5);
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text("Total Amount Payable:", 118, topY);
    doc.text(`$${finalTotal.toFixed(2)}`, 188, topY, { align: 'right' });
    topY += 12;

    // Terms
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 120);
    const termsText = 'Rates are inclusive of contracted per-day driver allowances. Additional charges for excess kilometres or special routes must be pre-agreed with supporting documentation. This document constitutes a binding Purchase Order upon acknowledgement.';
    const termsSplit = doc.splitTextToSize(termsText, 170);
    doc.text(termsSplit, 20, topY);
    topY += termsSplit.length * 4.5 + 8;

    // Digital Signature
    if (options.requireSignature && options.signatureImage) {
        if (topY + 32 > 270) { doc.addPage(); topY = 20; }
        try {
            const sigBase64 = await getBase64OrLoad(options.signatureImage);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(9);
            doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.text('AUTHORIZED REPRESENTATIVE SIGNATURE:', 20, topY);
            doc.addImage(sigBase64, 'PNG', 20, topY + 3, 40, 16);
            doc.setDrawColor(180, 180, 180); doc.setLineWidth(0.25);
            doc.line(20, topY + 20, 75, topY + 20);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7.5);
            doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
            doc.text('Nilathra Collection Operations', 20, topY + 23.5);
            topY += 28;
        } catch (e) {
            console.error('Failed to add signature to driver PO PDF:', e);
        }
    }

    // Footers
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(150, 150, 150);
        doc.text(`Page ${i} of ${totalPages}`, 105, 287, { align: 'center' });
        doc.text('Nilathra Collection - Luxury Unfiltered - Colombo, Sri Lanka', 20, 287);
    }

    return doc;
};

/**
 * Generates the official Nilathra Collection Purchase Order PDF directly from a saved
 * `purchase_orders` / `FinancePoReportRowDTO` record and its `purchase_order_items` lines.
 * Uses only the saved PO and line-item values without recomputing prices.
 */
export const generatePoPdfFromReportRow = async (
    po: {
        purchase_order_id: string;
        po_number: string;
        po_date?: string | null;
        tour_code?: string | null;
        vendor_name?: string | null;
        vendor_type?: string | null;
        vendor_address?: string | null;
        vendor_phone?: string | null;
        vendor_email?: string | null;
        po_status?: string | null;
        po_currency?: string | null;
        po_value_own_ccy?: number | null;
        po_value_lkr?: number | null;
        po_rate_used?: number | null;
        subtotal?: number | null;
        discount?: number | null;
        tax?: number | null;
        vendor_notes?: string | null;
        payment_terms?: string | null;
        items?: Array<{
            id: string;
            day_number?: number | null;
            service_date?: string | null;
            description: string;
            quantity: number;
            unit_price?: number | null;
            total_price?: number | null;
            fx_rate?: number | null;
            unit_price_lkr?: number | null;
            total_price_lkr?: number | null;
            service_details?: Record<string, any> | null;
            special_notes?: string | null;
        }>;
    },
    appSettings?: any,
    clientName?: string | null
): Promise<any> => {
    const jspdfModule = await loadJsPDF();
    if (!jspdfModule) return null;
    const { jsPDF } = jspdfModule;

    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
    });

    const primaryColor = [27, 58, 45]; // #1B3A2D
    const secondaryColor = [201, 168, 76]; // #C9A84C
    const charcoalColor = [51, 51, 51]; // #333333

    let topY = 20;
    let logoBottomY = 20;

    if (appSettings?.[Settings.Company_Logo]) {
        try {
            const logoBase64 = await getBase64ImageFromUrl(appSettings[Settings.Company_Logo]);
            const dims = await getImageDimensions(logoBase64);
            const aspectRatio = dims.width / dims.height;
            let logoWidth = 40;
            let logoHeight = logoWidth / aspectRatio;
            if (logoHeight > 16) {
                logoHeight = 16;
                logoWidth = logoHeight * aspectRatio;
            }
            doc.addImage(logoBase64, 'PNG', 20, topY, logoWidth, logoHeight);
            logoBottomY = topY + logoHeight;
        } catch {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(22);
            doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.text('NILATHRA COLLECTION', 20, topY + 10);
            logoBottomY = topY + 15;
        }
    } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(22);
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.text('NILATHRA COLLECTION', 20, topY + 10);
        logoBottomY = topY + 15;
    }

    const formatDate = (dateStr?: string | null) => {
        if (!dateStr) return '-';
        try {
            const d = new Date(dateStr);
            if (isNaN(d.getTime())) return dateStr;
            return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
        } catch {
            return dateStr;
        }
    };

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('PURCHASE ORDER', 108, 28);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    doc.text(`Date: ${formatDate(po.po_date || new Date().toISOString())}`, 108, 34);
    doc.text(`PO Number: ${po.po_number}`, 108, 39);
    doc.text(`Tour ID: ${po.tour_code || '-'}`, 108, 44);
    doc.text(`Status: ${po.po_status || 'Issued'}`, 108, 49);

    const lineY = Math.max(logoBottomY + 6, 55);
    doc.setDrawColor(secondaryColor[0], secondaryColor[1], secondaryColor[2]);
    doc.setLineWidth(0.5);
    doc.line(20, lineY, 190, lineY);
    topY = lineY + 8;

    const col1X = 20;
    const col2X = 110;

    // Supplier / Vendor block
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('TO SUPPLIER / PARTNER:', col1X, topY);

    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    doc.text(po.vendor_name || 'Supplier Partner', col1X, topY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    let supplierY = topY + 10;
    if (po.vendor_type) {
        doc.text(`Category: ${po.vendor_type.toUpperCase()}`, col1X, supplierY);
        supplierY += 4.5;
    }
    if (po.vendor_address) {
        const splitAddr = doc.splitTextToSize(po.vendor_address, 80);
        doc.text(splitAddr, col1X, supplierY);
        supplierY += splitAddr.length * 4.5;
    }
    if (po.vendor_phone) {
        doc.text(`Phone: ${po.vendor_phone}`, col1X, supplierY);
        supplierY += 4.5;
    }
    if (po.vendor_email) {
        doc.text(`Email: ${po.vendor_email}`, col1X, supplierY);
        supplierY += 4.5;
    }

    // Issuer block
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('FROM:', col2X, topY);

    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    doc.text('Nilathra Collection (Pvt) Ltd', col2X, topY + 5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    let issuerY = topY + 10;
    doc.text('2nd Floor, No, Lotus Tower, 275 Nawala Rd, Sri Jayawardenepura Kotte 10250', col2X, issuerY);
    doc.text('Email: concierge@nilathra.com', col2X, issuerY + 4.5);
    issuerY += 9;
    if (clientName) {
        doc.text(`Guest / Booking Ref: ${clientName}`, col2X, issuerY);
        issuerY += 4.5;
    }
    if (po.payment_terms) {
        doc.text(`Payment Terms: ${po.payment_terms}`, col2X, issuerY);
        issuerY += 4.5;
    }

    topY = Math.max(supplierY, issuerY) + 8;

    const ccy = po.po_currency || 'USD';
    const items = po.items || [];

    // Table header
    doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.rect(20, topY, 170, 7, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text('Day / Date', 23, topY + 5);
    doc.text('Service Description & Specifications', 56, topY + 5);
    doc.text('Qty', 132, topY + 5, { align: 'center' });
    doc.text(`Unit (${ccy})`, 158, topY + 5, { align: 'right' });
    doc.text(`Total (${ccy})`, 188, topY + 5, { align: 'right' });
    topY += 7;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

    for (const it of items) {
        const dateLabel = [
            it.day_number != null ? `Day ${it.day_number}` : '',
            it.service_date ? formatDate(it.service_date) : '',
        ]
            .filter(Boolean)
            .join(' - ') || '-';

        const specs = it.service_details
            ? [
                  it.service_details.room_type && `Room: ${it.service_details.room_type}`,
                  it.service_details.meal_plan && `Meal: ${it.service_details.meal_plan}`,
                  it.service_details.number_of_nights && `Nights: ${it.service_details.number_of_nights}`,
                  it.service_details.vehicle_type && `Vehicle: ${it.service_details.vehicle_type}`,
                  it.service_details.check_in_date && `In: ${it.service_details.check_in_date}`,
                  it.service_details.check_out_date && `Out: ${it.service_details.check_out_date}`,
              ]
                  .filter(Boolean)
                  .join(' | ')
            : '';

        const fullDesc = [it.description, specs, it.special_notes ? `Note: ${it.special_notes}` : '']
            .filter(Boolean)
            .join('\n');

        const splitDesc: string[] = doc.splitTextToSize(fullDesc || '-', 68);
        const cellHeight = Math.max(8, splitDesc.length * 4.2 + 2.5);

        if (topY + cellHeight > 265) {
            doc.addPage();
            topY = 20;
            doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.rect(20, topY, 170, 7, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.5);
            doc.setTextColor(255, 255, 255);
            doc.text('Day / Date', 23, topY + 5);
            doc.text('Service Description & Specifications', 56, topY + 5);
            doc.text('Qty', 132, topY + 5, { align: 'center' });
            doc.text(`Unit (${ccy})`, 158, topY + 5, { align: 'right' });
            doc.text(`Total (${ccy})`, 188, topY + 5, { align: 'right' });
            topY += 7;
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.5);
            doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
        }

        doc.setDrawColor(230, 230, 230);
        doc.setLineWidth(0.2);
        doc.line(20, topY + cellHeight, 190, topY + cellHeight);

        doc.text(dateLabel, 23, topY + 5);
        doc.text(splitDesc, 56, topY + 5);
        doc.text(String(it.quantity ?? 1), 132, topY + 5, { align: 'center' });
        doc.text(it.unit_price != null ? Number(it.unit_price).toFixed(2) : '-', 158, topY + 5, { align: 'right' });
        doc.text(it.total_price != null ? Number(it.total_price).toFixed(2) : '-', 188, topY + 5, { align: 'right' });

        topY += cellHeight;
    }

    topY += 8;
    topY = drawVendorNotes(doc, po.vendor_notes || undefined, topY, primaryColor, charcoalColor);

    if (topY > 235) {
        doc.addPage();
        topY = 20;
    }

    const disc = Number(po.discount || 0);
    const tx = Number(po.tax || 0);
    const sub = po.subtotal != null ? Number(po.subtotal) : Number(po.po_value_own_ccy || 0);
    const finalTotal = po.po_value_own_ccy != null ? Number(po.po_value_own_ccy) : sub + tx - disc;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

    if (disc > 0 || tx > 0) {
        doc.text('Subtotal:', 115, topY);
        doc.text(`${ccy} ${sub.toFixed(2)}`, 188, topY, { align: 'right' });
        topY += 5.5;
        if (disc > 0) {
            doc.text('Discount:', 115, topY);
            doc.text(`- ${ccy} ${disc.toFixed(2)}`, 188, topY, { align: 'right' });
            topY += 5.5;
        }
        if (tx > 0) {
            doc.text('Tax:', 115, topY);
            doc.text(`+ ${ccy} ${tx.toFixed(2)}`, 188, topY, { align: 'right' });
            topY += 5.5;
        }
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('Total PO Amount:', 115, topY);
    doc.text(`${ccy} ${finalTotal.toFixed(2)}`, 188, topY, { align: 'right' });
    topY += 6;

    if (po.po_value_lkr != null) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
        doc.text(
            `Agreed LKR Value${po.po_rate_used && ccy !== 'LKR' ? ` (@ ${po.po_rate_used})` : ''}:`,
            115,
            topY
        );
        doc.text(
            `LKR ${Number(po.po_value_lkr).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
            188,
            topY,
            { align: 'right' }
        );
        topY += 8;
    }

    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(150, 150, 150);
        doc.text(`Page ${i} of ${totalPages}`, 105, 287, { align: 'center' });
        doc.text('Nilathra Collection - Luxury Unfiltered - Colombo, Sri Lanka', 20, 287);
    }

    return doc;
};


