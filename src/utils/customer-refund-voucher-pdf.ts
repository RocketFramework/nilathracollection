import { Settings } from '@/types/types';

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
        reader.onloadend = () => resolve(reader.result as string);
        reader.onerror = reject;
    });
};

const getImageDimensions = (base64: string): Promise<{ width: number; height: number }> => {
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.width, height: img.height });
        img.onerror = () => resolve({ width: 40, height: 16 });
        img.src = base64;
    });
};

export interface CustomerRefundVoucherPdfParams {
    invoice: any;
    tourCode?: string | null;
    touristData?: any;
    appSettings?: any;
    staffName?: string;
    refundCurrency?: string;
    refundAmount?: number;
    fxRate?: number;
    originalInvoiceNumber?: string;
}

export async function generateCustomerRefundVoucherPdf(params: CustomerRefundVoucherPdfParams): Promise<any> {
    const jspdfModule = await loadJsPDF();
    if (!jspdfModule) return null;
    const { jsPDF } = jspdfModule;

    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
    });

    const primaryColor = [27, 58, 45]; // #1B3A2D
    const goldColor = [201, 168, 76];  // #C9A84C
    const charcoal = [51, 51, 51];
    const muted = [110, 110, 110];

    const inv = params.invoice || {};
    const usdRefund = Math.abs(Number(inv.amount || 0));
    const displayCurrency = (params.refundCurrency || inv.currency || 'USD').toUpperCase();
    const displayAmount = params.refundAmount && params.refundAmount > 0 ? params.refundAmount : usdRefund;
    const todayStr = new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
    });

    // Header — Company Logo (with text fallback)
    let logoBottomY = 26;
    const logoUrl = params.appSettings?.[Settings.Company_Logo];
    if (logoUrl) {
        try {
            const logoBase64 = logoUrl.startsWith('data:image/')
                ? logoUrl
                : await getBase64ImageFromUrl(logoUrl);
            const dims = await getImageDimensions(logoBase64);
            const aspectRatio = dims.width / dims.height;
            let logoWidth = 40;
            let logoHeight = logoWidth / aspectRatio;
            if (logoHeight > 16) {
                logoHeight = 16;
                logoWidth = logoHeight * aspectRatio;
            }
            doc.addImage(logoBase64, 'PNG', 20, 14, logoWidth, logoHeight);
            logoBottomY = 14 + logoHeight;
        } catch (e) {
            console.error('Failed to add logo to Customer Refund Voucher PDF:', e);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(18);
            doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
            doc.text('NILATHRA COLLECTION', 20, 22);
            logoBottomY = 24;
        }
    } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(18);
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.text('NILATHRA COLLECTION', 20, 22);
        logoBottomY = 24;
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(muted[0], muted[1], muted[2]);
    const companyAddr = params.appSettings?.[Settings.Address] || 'Nilathra Collection (Pvt) Ltd · Sri Lanka';
    const addrLines = doc.splitTextToSize(companyAddr, 85);
    doc.text(addrLines, 20, logoBottomY + 4);
    const leftHeaderBottom = logoBottomY + 4 + addrLines.length * 4;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('CASH REFUND VOUCHER', 190, 22, { align: 'right' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(goldColor[0], goldColor[1], goldColor[2]);
    doc.text('CUSTOMER SETTLEMENT & ACKNOWLEDGEMENT', 190, 27, { align: 'right' });

    const dividerY = Math.max(36, leftHeaderBottom + 2);
    doc.setDrawColor(goldColor[0], goldColor[1], goldColor[2]);
    doc.setLineWidth(0.6);
    doc.line(20, dividerY, 190, dividerY);

    // Reference & Guest Info Grid
    let y = dividerY + 8;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('GUEST / PAYEE DETAILS', 20, y);
    doc.text('VOUCHER & ACCOUNTING REFERENCE', 112, y);

    y += 5.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(charcoal[0], charcoal[1], charcoal[2]);

    const guestName =
        inv.billing_details?.name ||
        `${params.touristData?.profile?.first_name || ''} ${params.touristData?.profile?.last_name || ''}`.trim() ||
        'Valued Guest';
    const guestPassport = params.touristData?.profile?.passport_number || '________________________';
    const guestEmail = inv.billing_details?.email || params.touristData?.profile?.email || '-';
    const guestPhone = inv.billing_details?.phone || params.touristData?.profile?.phone || '-';

    doc.text(`Full Name: ${guestName}`, 20, y);
    doc.text(`Passport / ID No: ${guestPassport}`, 20, y + 5);
    doc.text(`Email: ${guestEmail}`, 20, y + 10);
    doc.text(`Phone: ${guestPhone}`, 20, y + 15);

    doc.text(`Credit / Statement No: ${inv.invoice_number || '-'}`, 112, y);
    doc.text(`Original Invoice Ref: ${params.originalInvoiceNumber || '-'}`, 112, y + 5);
    doc.text(`Tour Reference: ${params.tourCode || '-'}`, 112, y + 10);
    doc.text(`Date of Issue: ${todayStr}`, 112, y + 15);

    y += 25;

    // Refund Amount Highlight Box
    doc.setFillColor(245, 243, 239);
    doc.setDrawColor(201, 168, 76);
    doc.setLineWidth(0.4);
    doc.rect(20, y, 170, 22, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(muted[0], muted[1], muted[2]);
    doc.text('REFUND AMOUNT DISBURSED (IN FULL & FINAL SETTLEMENT)', 25, y + 7);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text(
        `${displayCurrency} ${displayAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        25,
        y + 16
    );

    if (displayCurrency !== 'USD' && params.fxRate && params.fxRate > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(charcoal[0], charcoal[1], charcoal[2]);
        doc.text(
            `Equivalent USD ${usdRefund.toFixed(2)} @ FX ${Number(params.fxRate).toFixed(2)}`,
            185,
            y + 15,
            { align: 'right' }
        );
    }

    y += 30;

    // Adjustment Breakdown Table
    const items: any[] = Array.isArray(inv.items) ? inv.items : [];
    if (items.length > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.text('ADJUSTMENT & SETTLEMENT BREAKDOWN', 20, y);
        y += 4;

        doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
        doc.rect(20, y, 170, 7, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(255, 255, 255);
        doc.text('Description', 24, y + 4.8);
        doc.text('Amount (USD)', 186, y + 4.8, { align: 'right' });
        y += 7;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(charcoal[0], charcoal[1], charcoal[2]);

        for (const item of items) {
            const descLines = doc.splitTextToSize(String(item.description || ''), 132);
            const rowH = Math.max(7, descLines.length * 4.5 + 2.5);
            doc.setDrawColor(230, 228, 224);
            doc.setLineWidth(0.2);
            doc.rect(20, y, 170, rowH, 'S');
            doc.text(descLines, 24, y + 4.5);
            const amt = Number(item.amount || 0);
            const amtStr = `${amt < 0 ? '-' : ''}$${Math.abs(amt).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
            doc.text(amtStr, 186, y + 4.5, { align: 'right' });
            y += rowH;
        }
        y += 8;
    }

    // Legal Acknowledgement Clause
    doc.setFillColor(250, 250, 250);
    doc.setDrawColor(220, 220, 220);
    doc.rect(20, y, 170, 24, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('RECEIPT ACKNOWLEDGEMENT', 24, y + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(charcoal[0], charcoal[1], charcoal[2]);
    const clause = `I, ${guestName}, hereby acknowledge receipt of the sum of ${displayCurrency} ${displayAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} in cash from Nilathra Collection (Pvt) Ltd as full and final settlement of the above adjustment (${inv.invoice_number || 'Credit Statement'}).`;
    doc.text(doc.splitTextToSize(clause, 162), 24, y + 11.5);

    y += 34;

    // Signature Blocks
    const sigBoxW = 78;
    const sigBoxH = 42;

    // Left: Customer Signature
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.3);
    doc.rect(20, y, sigBoxW, sigBoxH, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('RECEIVED BY (CUSTOMER)', 24, y + 6);

    doc.setDrawColor(120, 120, 120);
    doc.line(24, y + 22, 92, y + 22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(muted[0], muted[1], muted[2]);
    doc.text('Customer Signature', 24, y + 26);
    doc.text(`Name: ${guestName}`, 24, y + 32);
    doc.text(`Passport No: ${guestPassport}   Date: ____________`, 24, y + 37.5);

    // Right: Staff Signature
    doc.setDrawColor(180, 180, 180);
    doc.rect(112, y, sigBoxW, sigBoxH, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(primaryColor[0], primaryColor[1], primaryColor[2]);
    doc.text('DISBURSED BY (NILATHRA COLLECTION)', 116, y + 6);

    doc.setDrawColor(120, 120, 120);
    doc.line(116, y + 22, 184, y + 22);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(muted[0], muted[1], muted[2]);
    doc.text('Authorized Representative Signature', 116, y + 26);
    doc.text(`Name: ${params.staffName || '________________________'}`, 116, y + 32);
    doc.text(`Date: ${todayStr}`, 116, y + 37.5);

    return doc;
}
