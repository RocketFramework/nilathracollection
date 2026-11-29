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

export const generateHotelRfqPdf = async (
    hotel: any,
    stays: any[],
    appSettings: any,
    agentName: string,
    touristData: any,
    specialRequests: { 
        adjacentRooms: boolean; 
        buggyCars: boolean; 
        heliPad: boolean;
        driverMeal?: boolean;
        driverAcc?: boolean;
        parking?: boolean;
        guideRoomDiscount?: string | null;
        roomNames?: Record<string, string>;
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
            console.error("Failed to add logo to RFQ PDF:", e);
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

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text("REQUEST FOR QUOTATION", 108, 28);
    
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
    
    const formattedDate = new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
    });
    doc.text(`Date: ${formattedDate}`, 108, 34);
    
    // Sort stays by date / day number
    const sortedStays = [...stays].sort((a, b) => {
        const dayA = a.tour_itineraries?.day_number || a.day_number || a.dayNumber || 0;
        const dayB = b.tour_itineraries?.day_number || b.day_number || b.dayNumber || 0;
        return dayA - dayB;
    });

    const standardStaysOnly = sortedStays.filter(s => s && !s.isCustomPO && (s.activity_type === 'sleep' || s.type === 'sleep'));
    const checkInDate = standardStaysOnly[0]?.service_date || standardStaysOnly[0]?.tour_itineraries?.date || sortedStays.find(s => s?.tour_itineraries?.date)?.tour_itineraries?.date || '';
    const lastStay = standardStaysOnly[standardStaysOnly.length - 1];
    const lastSleepDate = lastStay?.service_date || lastStay?.tour_itineraries?.date || checkInDate;
    const nightsCount = new Set(
        standardStaysOnly.map(s =>
            String(s.service_date || s.tour_itineraries?.date || s.tour_itineraries?.day_number || s.day_number || s.dayNumber || s.id)
        )
    ).size;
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

    doc.text(`Check-in: ${formatDate(checkInDate)}`, 108, 39);
    doc.text(`Check-out: ${formatDate(checkOutDate)}`, 108, 44);
    doc.text(`Nights: ${nightsCount}`, 108, 49);

    const guestFullName = `${touristData?.profile?.first_name || ''} ${touristData?.profile?.last_name || ''}`.trim();
    let headerBottomY = 54;
    if (guestFullName) {
        doc.text(`Guest Name: ${guestFullName}`, 108, 54);
        headerBottomY = 59;
    }

    const lineY = Math.max(logoBottomY + 6, headerBottomY);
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
    const pdfHotelName = hotel?.name || hotel?.hotel_name || sortedStays.find((s: any) => s.hotelName || s.hotel_name)?.hotelName || 'Hotel Partner';
    doc.text(pdfHotelName, col1X, topY + 5);
    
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
    if (hotel?.reservation_email || hotel?.email || hotel?.contact_email) {
        doc.text(`Email: ${hotel.reservation_email || hotel.email || hotel.contact_email}`, col1X, supplierY);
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

    const sleepStays = sortedStays.filter(s => s && !s.isCustomPO && (s.activity_type === 'sleep' || s.type === 'sleep'));
    const customStays = sortedStays.filter(s => s && (s.isCustomPO || (s.activity_type !== 'sleep' && s.type !== 'sleep')));

    // 1. Render sleepStays table
    if (sleepStays.length > 0) {
        doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.rect(20, topY, 170, 7, 'F');
        
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text("Stay Date / Day", 24, topY + 5);
        doc.text("Room Category", 80, topY + 5);
        doc.text("Meal Plan", 140, topY + 5);
        doc.text("Qty", 175, topY + 5, { align: 'center' });
        
        topY += 7;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

        for (const act of sleepStays) {
            const room = hotel?.hotel_rooms?.find((r: any) => r.id === act.hotel_room_id);
            const dayNum = act.tour_itineraries?.day_number || act.day_number || act.dayNumber || 0;
            const dateVal = act.tour_itineraries?.date || act.service_date || act.date;
            const displayDate = dateVal ? formatDate(dateVal) : `Day ${dayNum}`;

            const resolvedRoomName = act?.id ? specialRequests.roomNames?.[act.id] : '';
            const selRooms = act.selectedRooms || act.selected_rooms;
            let roomDesc = '';
            let totalQty = 0;
            let mealPlanText = act.meal_plan || act.mealPlan || 'BB';

            if (resolvedRoomName) {
                roomDesc = resolvedRoomName;
                totalQty = act.quantity || 1;
            } else if (Array.isArray(selRooms) && selRooms.length > 0) {
                roomDesc = selRooms.map((r: any) => {
                    const rName = r.roomName || r.room_name || r.name || r.roomStandard || 'Room';
                    const rStd = r.roomStandard && r.roomStandard !== rName ? ` (${r.roomStandard})` : '';
                    return `${r.quantity || 1} x ${rName}${rStd}`;
                }).join(', ');
                totalQty = selRooms.reduce((sum: number, r: any) => sum + (r.quantity || 1), 0);
                if (selRooms[0]?.mealPlan || selRooms[0]?.meal_plan) {
                    mealPlanText = selRooms[0].mealPlan || selRooms[0].meal_plan;
                }
            } else if (act.roomName || act.room_name) {
                const rName = act.roomName || act.room_name;
                const rStd = act.roomStandard || act.room_standard;
                roomDesc = rStd && rStd !== rName ? `${rName} (${rStd})` : rName;
                totalQty = act.quantity || 1;
            } else {
                const sizes: RoomSizeName[] = ['single_room', 'double_room', 'twin_room', 'triple_room', 'family_room'];
                const activeRooms = sizes.map(size => {
                    const count = (act as any)[`${size}_count`] || 0;
                    const label = size.split('_')[0];
                    const displayType = label.charAt(0).toUpperCase() + label.slice(1);
                    return { type: displayType, count };
                }).filter(r => r.count > 0);

                if (activeRooms.length === 0) {
                    roomDesc = room?.room_name ? (room.room_standard ? `${room.room_name} (${room.room_standard})` : room.room_name) : 'Standard Room';
                    totalQty = act.quantity || 1;
                } else {
                    roomDesc = activeRooms.map(r => `${r.count} x ${r.type}`).join(', ');
                    totalQty = activeRooms.reduce((acc, r) => acc + r.count, 0);
                }
            }

            if (act.description) {
                roomDesc += ` - ${act.description}`;
            }

            const splitDesc = doc.splitTextToSize(roomDesc, 55);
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
                doc.text("Room Category", 80, topY + 5);
                doc.text("Meal Plan", 140, topY + 5);
                doc.text("Qty", 175, topY + 5, { align: 'center' });
                topY += 7;
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8.5);
                doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
            }

            doc.setDrawColor(230, 230, 230);
            doc.setLineWidth(0.2);
            doc.line(20, topY + cellHeight, 190, topY + cellHeight);

            doc.text(displayDate, 24, topY + 5);
            doc.text(splitDesc, 80, topY + 5);
            doc.text(mealPlanText, 140, topY + 5);
            doc.text(String(totalQty), 175, topY + 5, { align: 'center' });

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
        doc.text("Requested Service / Activity", 80, topY + 5);
        doc.text("Qty", 175, topY + 5, { align: 'center' });
        
        topY += 7;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

        for (const act of customStays) {
            const dayNum = act.tour_itineraries?.day_number || act.day_number || act.dayNumber || 0;
            const dateVal = act.tour_itineraries?.date;
            const displayDate = dateVal ? formatDate(dateVal) : `Day ${dayNum}`;

            const descSuffix = act.description ? ` - ${act.description}` : '';
            const roomDesc = `${act.title || act.name || 'Additional Service'}${descSuffix}`;
            const totalQty = act.quantity || 1;

            const splitDesc = doc.splitTextToSize(roomDesc, 85);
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
                doc.text("Requested Service / Activity", 80, topY + 5);
                doc.text("Qty", 175, topY + 5, { align: 'center' });
                topY += 7;
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8.5);
                doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);
            }

            doc.setDrawColor(230, 230, 230);
            doc.setLineWidth(0.2);
            doc.line(20, topY + cellHeight, 190, topY + cellHeight);

            doc.text(displayDate, 24, topY + 5);
            doc.text(splitDesc, 80, topY + 5);
            doc.text(String(totalQty), 175, topY + 5, { align: 'center' });

            topY += cellHeight;
        }
    }

    topY += 10;
    if (topY > 240) {
        doc.addPage();
        topY = 20;
    }

    // Special Requests / Remarks section
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text("SPECIAL REQUESTS & SERVICES REQUIRED:", 20, topY);
    topY += 6;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(charcoalColor[0], charcoalColor[1], charcoalColor[2]);

    const requests = [
        "Please quote your best travel trade net rates for the requested dates.",
        "Include cancellation policies, payment terms, and any applicable upgrades or offers."
    ];

    if (specialRequests.adjacentRooms) {
        requests.push("Kindly confirm availability of Adjacent / Connecting Rooms.");
    }
    if (specialRequests.buggyCars) {
        requests.push("Kindly confirm availability of Buggy Cars / Electric Vehicles on the property.");
    }
    if (specialRequests.heliPad) {
        requests.push("Kindly confirm availability and landing coordinates of a Heli-pad near the property.");
    }
    if (specialRequests.driverMeal) {
        requests.push("Kindly confirm if Driver Meals are included.");
    }
    if (specialRequests.driverAcc) {
        requests.push("Kindly confirm if Driver Accommodation (FOC) is provided.");
    }
    if (specialRequests.parking) {
        requests.push("Kindly confirm if on-site Parking is included.");
    }
    if (specialRequests.guideRoomDiscount) {
        requests.push(`Kindly confirm Guide Room option: ${specialRequests.guideRoomDiscount}.`);
    }

    requests.forEach((req, idx) => {
        doc.text(`- ${req}`, 24, topY + (idx * 4.5));
    });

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
