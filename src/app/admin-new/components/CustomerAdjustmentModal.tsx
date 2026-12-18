'use client';

import React, { useState } from 'react';
import { Plus, Trash2, X, Scale, Loader2 } from 'lucide-react';
import { createCustomerAdjustmentInvoiceAction } from '@/actions/admin.actions';

export interface CustomerAdjustmentModalProps {
    isOpen: boolean;
    onClose: () => void;
    tourId: string;
    purchaseOrders: any[];
    unpaidInvoices: any[];
    onCreated: () => void;
}

interface AdjustmentLine {
    id: string;
    description: string;
    amount: string;
    poNumber: string;
}

export default function CustomerAdjustmentModal({
    isOpen,
    onClose,
    tourId,
    purchaseOrders,
    unpaidInvoices,
    onCreated,
}: CustomerAdjustmentModalProps) {
    const [lines, setLines] = useState<AdjustmentLine[]>([
        { id: '1', description: '', amount: '', poNumber: '' },
    ]);
    const [notes, setNotes] = useState('');
    const [replaceInvoiceId, setReplaceInvoiceId] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    if (!isOpen) return null;

    const activePos = (purchaseOrders || []).filter((p: any) => p.status !== 'Cancelled');
    const netTotal = Number(
        lines.reduce((sum, l) => {
            const n = Number(l.amount);
            return sum + (Number.isFinite(n) ? n : 0);
        }, 0).toFixed(2)
    );
    const isZero = Math.abs(netTotal) < 0.01;

    const addLine = () => {
        setLines((prev) => [...prev, { id: String(Date.now() + Math.random()), description: '', amount: '', poNumber: '' }]);
    };

    const removeLine = (id: string) => {
        setLines((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== id) : prev));
    };

    const updateLine = (id: string, field: keyof AdjustmentLine, val: string) => {
        setLines((prev) => prev.map((l) => (l.id === id ? { ...l, [field]: val } : l)));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        const parsed = lines
            .map((l) => ({
                description: l.description.trim(),
                amount: Number(l.amount),
                poNumber: l.poNumber || undefined,
            }))
            .filter((l) => l.description.length > 0 && Number.isFinite(l.amount) && Math.abs(l.amount) >= 0.005);

        if (parsed.length === 0) {
            setError('Please enter at least one adjustment line with a description and non-zero amount (use negative values for credits).');
            return;
        }

        setSaving(true);
        try {
            const res = await createCustomerAdjustmentInvoiceAction({
                tourId,
                lines: parsed,
                notes: notes.trim() || undefined,
                replaceUnpaidInvoiceId: replaceInvoiceId || undefined,
            });
            if (!res.success) {
                setError(res.error || 'Failed to create adjustment statement.');
                return;
            }
            setLines([{ id: '1', description: '', amount: '', poNumber: '' }]);
            setNotes('');
            setReplaceInvoiceId('');
            onCreated();
            onClose();
        } catch (err: any) {
            setError(err.message || 'Error creating adjustment statement.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-neutral-200 w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
                <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-100 bg-neutral-50/70">
                    <div className="flex items-center gap-2.5">
                        <div className="p-2 rounded-xl bg-indigo-100 text-indigo-800">
                            <Scale className="w-4 h-4" />
                        </div>
                        <div>
                            <h3 className="text-sm font-bold text-neutral-900">
                                Create Customer Settlement / Adjustment Statement
                            </h3>
                            <p className="text-[11px] text-neutral-500">
                                Combine extra charges (+), credits (-), and rate-share adjustments without touching paid invoices.
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={onClose}
                        className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                    >
                        <X className="w-4 h-4" />
                    </button>
                </div>

                <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-5">
                    {error && (
                        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium">
                            {error}
                        </div>
                    )}

                    <div className="space-y-3">
                        <div className="flex items-center justify-between">
                            <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                                Adjustment Line Items (use negative e.g. -2060 for credits)
                            </label>
                            <button
                                type="button"
                                onClick={addLine}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-[11px] font-bold cursor-pointer"
                            >
                                <Plus className="w-3.5 h-3.5" /> Add Line
                            </button>
                        </div>

                        <div className="space-y-2.5">
                            {lines.map((line, idx) => (
                                <div key={line.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-start p-3 rounded-xl bg-neutral-50 border border-neutral-200">
                                    <div className="sm:col-span-6">
                                        <label className="text-[9px] font-bold uppercase text-neutral-400 block mb-1">
                                            Line {idx + 1} Description
                                        </label>
                                        <input
                                            type="text"
                                            value={line.description}
                                            onChange={(e) => updateLine(line.id, 'description', e.target.value)}
                                            placeholder="e.g. Early checkout credit (19 Dec, 4 rooms @ $515)"
                                            className="w-full px-2.5 py-1.5 text-xs bg-white border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500/20"
                                            required
                                        />
                                    </div>
                                    <div className="sm:col-span-3">
                                        <label className="text-[9px] font-bold uppercase text-neutral-400 block mb-1">
                                            Linked PO (Optional)
                                        </label>
                                        <select
                                            value={line.poNumber}
                                            onChange={(e) => updateLine(line.id, 'poNumber', e.target.value)}
                                            className="w-full px-2 py-1.5 text-xs bg-white border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500/20"
                                        >
                                            <option value="">None</option>
                                            {activePos.map((po: any) => (
                                                <option key={po.id} value={po.po_number}>
                                                    {po.po_number} ({po.vendor_name})
                                                </option>
                                            ))}
                                        </select>
                                    </div>
                                    <div className="sm:col-span-2">
                                        <label className="text-[9px] font-bold uppercase text-neutral-400 block mb-1">
                                            Amount (USD)
                                        </label>
                                        <input
                                            type="number"
                                            step="0.01"
                                            value={line.amount}
                                            onChange={(e) => updateLine(line.id, 'amount', e.target.value)}
                                            placeholder="+/- 0.00"
                                            className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-neutral-200 rounded-lg outline-none focus:ring-2 focus:ring-indigo-500/20"
                                            required
                                        />
                                    </div>
                                    <div className="sm:col-span-1 flex justify-end pt-5">
                                        <button
                                            type="button"
                                            onClick={() => removeLine(line.id)}
                                            disabled={lines.length <= 1}
                                            className="p-1.5 rounded-lg text-neutral-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                                            title="Remove line"
                                        >
                                            <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {unpaidInvoices.length > 0 && (
                        <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1.5">
                            <label className="text-[10px] font-bold uppercase tracking-wider text-amber-900 block">
                                Replace / Void Unpaid Supplementary Invoice (Optional)
                            </label>
                            <select
                                value={replaceInvoiceId}
                                onChange={(e) => setReplaceInvoiceId(e.target.value)}
                                className="w-full px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg outline-none"
                            >
                                <option value="">Keep all existing unpaid invoices</option>
                                {unpaidInvoices.map((inv: any) => (
                                    <option key={inv.id} value={inv.id}>
                                        Replace {inv.invoice_number} ({inv.currency || 'USD'} {Number(inv.amount || 0).toFixed(2)} — {inv.status})
                                    </option>
                                ))}
                            </select>
                        </div>
                    )}

                    <div>
                        <label className="text-[10px] font-bold uppercase tracking-wider text-neutral-500 block mb-1">
                            Statement Notes (shown on Customer PDF)
                        </label>
                        <textarea
                            rows={2}
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="e.g. Mutually agreed hotel itinerary adjustment and settlement summary."
                            className="w-full px-3 py-2 text-xs bg-white border border-neutral-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20 resize-y"
                        />
                    </div>

                    <div className="flex items-center justify-between p-4 rounded-xl bg-neutral-900 text-white">
                        <div>
                            <span className="text-[10px] uppercase tracking-wider text-neutral-400 block font-bold">
                                Net Customer Settlement Total
                            </span>
                            <span className="text-[11px] text-neutral-300">
                                {isZero
                                    ? 'Zero-balance statement — will be marked Paid / Settled immediately'
                                    : netTotal > 0
                                        ? 'Net amount payable by customer (status: Pending)'
                                        : 'Net credit / refund due to customer'}
                            </span>
                        </div>
                        <span className={`font-mono text-lg font-bold ${isZero ? 'text-emerald-400' : netTotal < 0 ? 'text-indigo-300' : 'text-amber-300'}`}>
                            {netTotal < 0 ? '-' : ''}USD {Math.abs(netTotal).toFixed(2)}
                        </span>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t border-neutral-100">
                        <button
                            type="button"
                            onClick={onClose}
                            className="px-4 py-2 rounded-xl border border-neutral-200 text-xs font-bold text-neutral-600 hover:bg-neutral-50 cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            {saving ? 'Creating...' : 'Create Settlement Statement'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
