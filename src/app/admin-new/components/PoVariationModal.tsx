'use client';

import React, { useState } from 'react';
import { X, Plus, Loader2, CircleDollarSign, Building2, AlertCircle } from 'lucide-react';
import { addPoVariationAction } from '@/actions/admin.actions';

interface Props {
  po: any | null;
  defaultFxRate: number;
  onClose: () => void;
  onSuccess: (result: {
    poNumber: string;
    newTotalAmount: number;
    supplementaryInvoice: any | null;
  }) => void;
}

export default function PoVariationModal({ po, defaultFxRate, onClose, onSuccess }: Props) {
  const [description, setDescription] = useState('');
  const [supplierAmount, setSupplierAmount] = useState('');
  const [supplierCurrency, setSupplierCurrency] = useState<'USD' | 'LKR'>(
    (po?.currency || 'USD').toUpperCase() === 'LKR' ? 'LKR' : 'USD'
  );
  const [fxRate, setFxRate] = useState(String(defaultFxRate || 300));
  const [chargeMode, setChargeMode] = useState<'absorb' | 'charge_customer'>('absorb');
  const [customerChargedUsd, setCustomerChargedUsd] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!po) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const supAmt = Number(supplierAmount);
    if (!description.trim()) {
      setError('Please describe the extra service or rate adjustment.');
      return;
    }
    if (!Number.isFinite(supAmt) || supAmt <= 0) {
      setError('Enter a valid supplier contracted amount greater than 0.');
      return;
    }
    if (chargeMode === 'charge_customer') {
      const custAmt = Number(customerChargedUsd);
      if (!Number.isFinite(custAmt) || custAmt <= 0) {
        setError('Enter the customer charged amount (USD) to bill on the supplementary invoice.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await addPoVariationAction({
        poId: po.id,
        description: description.trim(),
        supplierAmount: supAmt,
        supplierCurrency,
        fxRate: Number(fxRate) > 0 ? Number(fxRate) : defaultFxRate || 300,
        chargeMode,
        customerChargedUsd: chargeMode === 'charge_customer' ? Number(customerChargedUsd) : undefined,
        notes: notes.trim() || undefined,
      });

      if (!res.success) {
        setError(res.error || 'Failed to add PO extra/variation.');
        return;
      }

      onSuccess({
        poNumber: (res as any).poNumber || po.po_number,
        newTotalAmount: (res as any).newTotalAmount,
        supplementaryInvoice: (res as any).supplementaryInvoice || null,
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-neutral-200 overflow-hidden">
        {/* Header */}
        <div className="bg-[#0F2421] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold font-playfair tracking-wide">
              Add Post-Tour Extra / PO Variation
            </h3>
            <p className="text-[11px] text-white/75 font-mono mt-0.5">
              {po.po_number} · {po.vendor_name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-white/70 hover:text-white hover:bg-white/10"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Description */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
              Extra Service / Adjustment Description *
            </label>
            <input
              type="text"
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Excess mileage (145 km) or Extra night / late check-out"
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-700/30"
            />
          </div>

          {/* Supplier Cost */}
          <div className="grid grid-cols-12 gap-2.5">
            <div className="col-span-5 space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                Supplier Cost (Contracted) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={supplierAmount}
                onChange={(e) => setSupplierAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-mono"
              />
            </div>
            <div className="col-span-3 space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                Currency
              </label>
              <select
                value={supplierCurrency}
                onChange={(e) => setSupplierCurrency(e.target.value as 'USD' | 'LKR')}
                className="w-full px-2.5 py-2 rounded-xl border border-neutral-200 text-xs bg-white font-semibold"
              >
                <option value="USD">USD</option>
                <option value="LKR">LKR</option>
              </select>
            </div>
            <div className="col-span-4 space-y-1">
              <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
                FX Rate (LKR/USD)
              </label>
              <input
                type="number"
                step="0.01"
                value={fxRate}
                onChange={(e) => setFxRate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-mono"
              />
            </div>
          </div>

          {/* Who Bears the Cost? */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 block">
              Who Bears This Extra Cost? *
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setChargeMode('absorb')}
                className={`p-3 rounded-xl border text-left transition-all space-y-1 ${
                  chargeMode === 'absorb'
                    ? 'bg-[#0F2421] text-white border-[#0F2421] shadow-xs'
                    : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-neutral-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Building2 size={14} className={chargeMode === 'absorb' ? 'text-[#E8C868]' : 'text-neutral-500'} />
                  Absorbed by Nilathra
                </div>
                <p className={`text-[10px] leading-snug ${chargeMode === 'absorb' ? 'text-white/75' : 'text-neutral-500'}`}>
                  Updates PO &amp; P&amp;L cost only. Customer invoice stays unchanged.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setChargeMode('charge_customer')}
                className={`p-3 rounded-xl border text-left transition-all space-y-1 ${
                  chargeMode === 'charge_customer'
                    ? 'bg-emerald-800 text-white border-emerald-800 shadow-xs'
                    : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-neutral-300'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <CircleDollarSign size={14} className={chargeMode === 'charge_customer' ? 'text-[#E8C868]' : 'text-emerald-700'} />
                  Charge the Customer
                </div>
                <p className={`text-[10px] leading-snug ${chargeMode === 'charge_customer' ? 'text-white/80' : 'text-neutral-500'}`}>
                  Creates a Supplementary Invoice in Collect Tourist Payment.
                </p>
              </button>
            </div>
          </div>

          {/* Explicit Customer Charged Amount (strictly separate from supplier cost) */}
          {chargeMode === 'charge_customer' && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-1.5">
              <label className="text-[11px] font-bold uppercase tracking-wider text-emerald-900 block">
                Customer Charged Amount (USD) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={customerChargedUsd}
                onChange={(e) => setCustomerChargedUsd(e.target.value)}
                placeholder="Enter exact USD amount to bill the guest"
                className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white text-xs font-mono font-bold text-emerald-950"
              />
              <p className="text-[10px] text-emerald-800">
                Your original tour invoice stays untouched. A separate <strong>Supplementary Invoice (-SUP)</strong> will be created and immediately appear in <strong>Collect Tourist Payment</strong> and <strong>Profit &amp; Loss</strong>.
              </p>
            </div>
          )}

          {/* Notes */}
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-neutral-600">
              Internal / Audit Note (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Approved by guest via WhatsApp on Dec 14"
              className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs"
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-100">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl text-xs font-bold text-neutral-600 hover:bg-neutral-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F2421] hover:bg-black text-white text-xs font-bold shadow-sm disabled:opacity-50"
            >
              {submitting ? <Loader2 size={14} className="animate-spin text-[#E8C868]" /> : <Plus size={14} className="text-[#E8C868]" />}
              {submitting
                ? 'Saving...'
                : chargeMode === 'charge_customer'
                  ? 'Add to PO & Create Supplementary Invoice'
                  : 'Add Extra Line to PO'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
