'use client';

import React, { useEffect, useState } from 'react';
import { X, Upload, Check, Download, Loader2, ShieldAlert } from 'lucide-react';
import { registerCustomerPaymentAction, uploadPayslipAction } from '@/actions/admin.actions';
import { generateCustomerRefundVoucherPdf } from '@/utils/customer-refund-voucher-pdf';

export interface CustomerRefundModalProps {
    isOpen: boolean;
    onClose: () => void;
    invoice: any;
    tourId: string;
    tourCode?: string | null;
    touristData?: any;
    appSettings?: any;
    originalInvoiceNumber?: string;
    remainingRefundUsd: number;
    defaultFxRate?: number;
    onRefundRecorded: () => void;
}

export default function CustomerRefundModal({
    isOpen,
    onClose,
    invoice,
    tourId,
    tourCode,
    touristData,
    appSettings,
    originalInvoiceNumber,
    remainingRefundUsd,
    defaultFxRate = 300,
    onRefundRecorded,
}: CustomerRefundModalProps) {
    const [method, setMethod] = useState<'Cash' | 'Bank Transfer' | 'Card Refund'>('Cash');
    const [currency, setCurrency] = useState<'USD' | 'LKR' | 'EUR' | 'GBP'>('USD');
    const [fxRate, setFxRate] = useState<string>('1.0');
    const [amount, setAmount] = useState<string>('');
    const [refundDate, setRefundDate] = useState<string>(new Date().toISOString().split('T')[0]);
    const [reference, setReference] = useState<string>('');
    const [staffName, setStaffName] = useState<string>('');
    const [notes, setNotes] = useState<string>('');
    const [voucherUrl, setVoucherUrl] = useState<string>('');
    const [uploading, setUploading] = useState<boolean>(false);
    const [saving, setSaving] = useState<boolean>(false);
    const [error, setError] = useState<string>('');

    useEffect(() => {
        if (!isOpen || !invoice) return;
        setMethod('Cash');
        setCurrency('USD');
        setFxRate('1.0');
        setAmount(remainingRefundUsd.toFixed(2));
        setRefundDate(new Date().toISOString().split('T')[0]);
        setReference('');
        setNotes('');
        setVoucherUrl('');
        setError('');
    }, [isOpen, invoice?.id, remainingRefundUsd]);

    if (!isOpen || !invoice) return null;

    const handleCurrencyChange = (nextCurr: 'USD' | 'LKR' | 'EUR' | 'GBP') => {
        setCurrency(nextCurr);
        if (nextCurr === 'USD') {
            setFxRate('1.0');
            setAmount(remainingRefundUsd.toFixed(2));
        } else if (nextCurr === 'LKR') {
            const rate = defaultFxRate > 1 ? defaultFxRate : 300;
            setFxRate(rate.toFixed(2));
            setAmount((remainingRefundUsd * rate).toFixed(2));
        }
    };

    const handleDownloadVoucher = async () => {
        const parsedAmt = parseFloat(amount) || remainingRefundUsd;
        const parsedFx = parseFloat(fxRate) || 1;
        const doc = await generateCustomerRefundVoucherPdf({
            invoice,
            tourCode,
            touristData,
            appSettings,
            staffName: staffName.trim() || undefined,
            refundCurrency: currency,
            refundAmount: parsedAmt,
            fxRate: parsedFx,
            originalInvoiceNumber,
        });
        if (doc) {
            doc.save(`Cash-Refund-Voucher-${invoice.invoice_number || 'ADJ'}.pdf`);
        }
    };

    const handleUploadProof = async (file?: File) => {
        if (!file) return;
        setUploading(true);
        setError('');
        try {
            const fd = new FormData();
            fd.append('file', file);
            const res = await uploadPayslipAction(fd);
            if (!res.success || !res.url) {
                setError(res.error || 'Failed to upload signed refund voucher.');
                return;
            }
            setVoucherUrl(res.url);
        } catch (err: any) {
            setError(err.message || 'Upload failed.');
        } finally {
            setUploading(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        const parsedAmt = parseFloat(amount);
        const parsedFx = parseFloat(fxRate) || 1;

        if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
            setError('Please enter a valid positive refund amount.');
            return;
        }
        if (method === 'Cash' && !voucherUrl) {
            setError('Accounting compliance: A customer-signed Cash Refund Voucher scan/photo is mandatory before recording a Cash refund.');
            return;
        }

        setSaving(true);
        try {
            const noteParts = [
                `[Customer Refund — ${method}]`,
                staffName.trim() ? `Disbursed by: ${staffName.trim()}` : null,
                notes.trim() || null,
            ].filter(Boolean).join(' | ');

            const res = await registerCustomerPaymentAction({
                tour_id: tourId,
                invoice_id: invoice.id,
                amount: -Math.abs(parsedAmt),
                currency,
                exchange_rate: parsedFx,
                payment_date: refundDate,
                payment_method: method,
                transaction_id: reference.trim() || `REFUND-${invoice.invoice_number}`,
                attachment_url: voucherUrl || undefined,
                notes: noteParts,
            });

            if (!res.success) {
                setError(res.error || 'Failed to record customer refund.');
                return;
            }
            onRefundRecorded();
            onClose();
        } catch (err: any) {
            setError(err.message || 'Failed to record customer refund.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-neutral-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
                <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100 bg-indigo-50/60">
                    <div>
                        <h3 className="text-sm font-bold text-indigo-950">
                            Record Customer Refund — {invoice.invoice_number}
                        </h3>
                        <p className="text-[11px] text-indigo-800/80">
                            Refund Due: <strong>USD {remainingRefundUsd.toFixed(2)}</strong> · Audit-safe negative disbursement (original paid invoice stays frozen)
                        </p>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-white cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
                    {error && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium flex items-start gap-2">
                            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                            <span>{error}</span>
                        </div>
                    )}

                    {/* Step 1: Download Blank Cash Refund Voucher for Customer Signature */}
                    <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-[11px] text-amber-950 max-w-md">
                            <strong className="block">Step 1: Print &amp; Get Customer Signature (Required for Cash)</strong>
                            Download the formal Cash Refund Acknowledgement Voucher, have the guest sign it upon cash handover, then upload the signed copy below.
                        </div>
                        <button
                            type="button"
                            onClick={handleDownloadVoucher}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold shadow-sm cursor-pointer shrink-0"
                        >
                            <Download className="w-3.5 h-3.5" />
                            Download Cash Refund Voucher (PDF)
                        </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Refund Method
                            </label>
                            <select
                                value={method}
                                onChange={(e) => setMethod(e.target.value as any)}
                                className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl outline-none"
                            >
                                <option value="Cash">Cash (Signed Voucher Required)</option>
                                <option value="Bank Transfer">Bank Transfer</option>
                                <option value="Card Refund">Card Refund</option>
                            </select>
                        </div>
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Currency
                            </label>
                            <select
                                value={currency}
                                onChange={(e) => handleCurrencyChange(e.target.value as any)}
                                className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl outline-none"
                            >
                                <option value="USD">USD</option>
                                <option value="LKR">LKR</option>
                                <option value="EUR">EUR</option>
                                <option value="GBP">GBP</option>
                            </select>
                        </div>
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Refund Date
                            </label>
                            <input
                                type="date"
                                value={refundDate}
                                onChange={(e) => setRefundDate(e.target.value)}
                                className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl outline-none"
                                required
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Refund Amount ({currency}) *
                            </label>
                            <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                value={amount}
                                onChange={(e) => setAmount(e.target.value)}
                                className="w-full px-3 py-2 text-xs font-mono bg-white border border-neutral-200 rounded-xl outline-none"
                                required
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                FX Rate (LKR per USD)
                            </label>
                            <input
                                type="number"
                                step="0.01"
                                value={fxRate}
                                onChange={(e) => {
                                    const nextFx = e.target.value;
                                    setFxRate(nextFx);
                                    const parsed = parseFloat(nextFx);
                                    if (currency === 'LKR' && Number.isFinite(parsed) && parsed > 1) {
                                        setAmount((remainingRefundUsd * parsed).toFixed(2));
                                    }
                                }}
                                disabled={currency === 'USD'}
                                className="w-full px-3 py-2 text-xs font-mono bg-white border border-neutral-200 rounded-xl outline-none disabled:bg-neutral-50"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Disbursed By (Staff Name)
                            </label>
                            <input
                                type="text"
                                value={staffName}
                                onChange={(e) => setStaffName(e.target.value)}
                                placeholder="e.g. Nirosh / Rasika"
                                className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl outline-none"
                            />
                        </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Reference / Bank Slip No.
                            </label>
                            <input
                                type="text"
                                value={reference}
                                onChange={(e) => setReference(e.target.value)}
                                placeholder="e.g. CASH-VCH-001 or SWIFT Ref"
                                className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl outline-none"
                            />
                        </div>
                        <div>
                            <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                                Notes
                            </label>
                            <input
                                type="text"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="e.g. Handed over at Colombo hotel"
                                className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl outline-none"
                            />
                        </div>
                    </div>

                    {/* Step 2: Upload Customer-Signed Voucher / Bank Proof */}
                    <div className="p-4 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 space-y-2">
                        <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-700 block">
                            {method === 'Cash'
                                ? <>Step 2: Upload Customer-Signed Cash Refund Voucher (PDF / Photo) <span className="text-rose-600">* Required</span></>
                                : 'Upload Bank Transfer / Refund Proof (Recommended)'}
                        </label>
                        <div className="flex flex-wrap items-center gap-3">
                            <input
                                type="file"
                                accept=".pdf,.jpg,.jpeg,.png,.webp"
                                id="customer-refund-proof-upload"
                                className="hidden"
                                disabled={uploading}
                                onChange={(e) => {
                                    handleUploadProof(e.target.files?.[0]);
                                    e.target.value = '';
                                }}
                            />
                            <label
                                htmlFor="customer-refund-proof-upload"
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-indigo-50 border border-neutral-300 text-xs font-bold text-neutral-700 hover:text-indigo-800 cursor-pointer"
                            >
                                <Upload className="w-3.5 h-3.5" />
                                {uploading ? 'Uploading...' : voucherUrl ? 'Replace Uploaded File' : 'Upload Signed Proof'}
                            </label>
                            {voucherUrl && (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                                    <Check className="w-3.5 h-3.5" />
                                    Signed Voucher Attached
                                </span>
                            )}
                        </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-3 border-t border-neutral-100">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-bold text-neutral-600 hover:bg-neutral-50 cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={saving || uploading}
                            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            {saving ? 'Recording Refund...' : 'Record Customer Refund'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
