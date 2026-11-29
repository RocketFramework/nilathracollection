'use client';

import React, { useMemo, useState } from 'react';
import {
    BarChart3,
    Download,
    RefreshCw,
    Search,
    CheckCircle2,
    Clock,
    FileSpreadsheet,
} from 'lucide-react';
import { EmployeeHRDTO, EmployeeSalaryPaymentDTO } from '@/dtos/employee-hr.dto';

interface Props {
    employees: EmployeeHRDTO[];
    salaryPayments: EmployeeSalaryPaymentDTO[];
    currentSalaryMonth: string;
    onReloadWorkspace: () => Promise<void>;
}

interface ReportRow {
    key: string;
    salaryMonth: string;
    employeeCode: string;
    employeeName: string;
    department: string;
    roleLabel: string;
    epfNumber: string;
    epfEligible: boolean;
    status: 'Paid' | 'Unpaid';
    basicSalaryLkr: number;
    fixedAllowancesLkr: number;
    additionsLkr: number;
    grossAmountLkr: number;
    epfEmployee8Lkr: number;
    otherDeductionsLkr: number;
    netPayLkr: number;
    epfEmployer12Lkr: number;
    etfEmployer3Lkr: number;
    totalCompanyCostLkr: number;
    paymentDate: string;
    paymentMethod: string;
    paymentReference: string;
    bankAccount: string;
    paidByName: string;
}

function fmtLkr(val: number): string {
    return `LKR ${Number(val || 0).toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    })}`;
}

export default function HrFinanceReportTab({
    employees,
    salaryPayments,
    currentSalaryMonth,
    onReloadWorkspace,
}: Props) {
    const [selectedMonth, setSelectedMonth] = useState<string>(
        currentSalaryMonth || new Date().toISOString().slice(0, 7)
    );
    const [viewAllMonths, setViewAllMonths] = useState<boolean>(false);
    const [statusFilter, setStatusFilter] = useState<'all' | 'Paid' | 'Unpaid'>('all');
    const [search, setSearch] = useState<string>('');
    const [reloading, setReloading] = useState<boolean>(false);

    const handleLoadReport = async () => {
        setReloading(true);
        try {
            await onReloadWorkspace();
        } finally {
            setReloading(false);
        }
    };

    const empByUserId = useMemo(() => {
        const map = new Map<string, EmployeeHRDTO>();
        employees.forEach((e) => map.set(e.userId, e));
        return map;
    }, [employees]);

    const rows = useMemo<ReportRow[]>(() => {
        const list: ReportRow[] = [];

        if (viewAllMonths) {
            // All recorded salary payments across all months
            for (const sp of salaryPayments) {
                const emp = empByUserId.get(sp.userId);
                const basic = Number(sp.basicSalaryLkr || 0);
                const allowances = Number(sp.fixedAllowancesLkr || 0);
                const additions = Number(sp.additionsLkr || 0);
                const gross = Number(sp.grossAmountLkr || basic + allowances + additions);
                const epfEmp = Number(sp.epfEmployeeDeductionLkr || 0);
                const otherDed = Number(sp.otherDeductionsLkr || 0);
                const net = Number(sp.netPaidLkr || gross - epfEmp - otherDed);
                const epfEligible = emp ? emp.epfEligible : epfEmp > 0;
                const epfEmployer12 = epfEligible ? Math.round(basic * 0.12 * 100) / 100 : 0;
                const etfEmployer3 = epfEligible ? Math.round(basic * 0.03 * 100) / 100 : 0;

                list.push({
                    key: sp.id,
                    salaryMonth: sp.salaryMonth,
                    employeeCode: sp.employeeCode || emp?.employeeCode || '—',
                    employeeName: sp.employeeName || emp?.fullName || '—',
                    department: sp.department || emp?.department || '—',
                    roleLabel: sp.employeeRoleLabel || emp?.roleLabel || '—',
                    epfNumber: emp?.epfNumber || '',
                    epfEligible,
                    status: 'Paid',
                    basicSalaryLkr: basic,
                    fixedAllowancesLkr: allowances,
                    additionsLkr: additions,
                    grossAmountLkr: gross,
                    epfEmployee8Lkr: epfEmp,
                    otherDeductionsLkr: otherDed,
                    netPayLkr: net,
                    epfEmployer12Lkr: epfEmployer12,
                    etfEmployer3Lkr: etfEmployer3,
                    totalCompanyCostLkr: gross + epfEmployer12 + etfEmployer3,
                    paymentDate: sp.paymentDate || '',
                    paymentMethod: sp.paymentMethod || '',
                    paymentReference: sp.paymentReference || '',
                    bankAccount:
                        sp.bankAccountSnapshot ||
                        [emp?.bankName, emp?.bankAccountNumber].filter(Boolean).join(' · '),
                    paidByName: sp.paidByName || '',
                });
            }
        } else {
            // Selected month: combine actual paid records + unpaid active employees
            const monthPayments = salaryPayments.filter((sp) => sp.salaryMonth === selectedMonth);
            const paidUserIds = new Set<string>();

            for (const sp of monthPayments) {
                paidUserIds.add(sp.userId);
                const emp = empByUserId.get(sp.userId);
                const basic = Number(sp.basicSalaryLkr || 0);
                const allowances = Number(sp.fixedAllowancesLkr || 0);
                const additions = Number(sp.additionsLkr || 0);
                const gross = Number(sp.grossAmountLkr || basic + allowances + additions);
                const epfEmp = Number(sp.epfEmployeeDeductionLkr || 0);
                const otherDed = Number(sp.otherDeductionsLkr || 0);
                const net = Number(sp.netPaidLkr || gross - epfEmp - otherDed);
                const epfEligible = emp ? emp.epfEligible : epfEmp > 0;
                const epfEmployer12 = epfEligible ? Math.round(basic * 0.12 * 100) / 100 : 0;
                const etfEmployer3 = epfEligible ? Math.round(basic * 0.03 * 100) / 100 : 0;

                list.push({
                    key: sp.id,
                    salaryMonth: sp.salaryMonth,
                    employeeCode: sp.employeeCode || emp?.employeeCode || '—',
                    employeeName: sp.employeeName || emp?.fullName || '—',
                    department: sp.department || emp?.department || '—',
                    roleLabel: sp.employeeRoleLabel || emp?.roleLabel || '—',
                    epfNumber: emp?.epfNumber || '',
                    epfEligible,
                    status: 'Paid',
                    basicSalaryLkr: basic,
                    fixedAllowancesLkr: allowances,
                    additionsLkr: additions,
                    grossAmountLkr: gross,
                    epfEmployee8Lkr: epfEmp,
                    otherDeductionsLkr: otherDed,
                    netPayLkr: net,
                    epfEmployer12Lkr: epfEmployer12,
                    etfEmployer3Lkr: etfEmployer3,
                    totalCompanyCostLkr: gross + epfEmployer12 + etfEmployer3,
                    paymentDate: sp.paymentDate || '',
                    paymentMethod: sp.paymentMethod || '',
                    paymentReference: sp.paymentReference || '',
                    bankAccount:
                        sp.bankAccountSnapshot ||
                        [emp?.bankName, emp?.bankAccountNumber].filter(Boolean).join(' · '),
                    paidByName: sp.paidByName || '',
                });
            }

            // Include active employees not yet paid for the selected month so Finance sees full monthly liability
            for (const emp of employees) {
                if (!emp.isActive || emp.employmentStatus === 'Resigned') continue;
                if (paidUserIds.has(emp.userId)) continue;

                const basic = Number(emp.basicSalaryLkr || 0);
                const allowances = Number(emp.fixedAllowancesLkr || 0);
                const gross = basic + allowances;
                const epfEmp = emp.epfEligible ? Math.round(basic * 0.08 * 100) / 100 : 0;
                const net = gross - epfEmp;
                const epfEmployer12 = emp.epfEligible ? Math.round(basic * 0.12 * 100) / 100 : 0;
                const etfEmployer3 = emp.epfEligible ? Math.round(basic * 0.03 * 100) / 100 : 0;

                list.push({
                    key: `unpaid-${emp.userId}-${selectedMonth}`,
                    salaryMonth: selectedMonth,
                    employeeCode: emp.employeeCode || '—',
                    employeeName: emp.fullName,
                    department: emp.department || '—',
                    roleLabel: emp.roleLabel || '—',
                    epfNumber: emp.epfNumber || '',
                    epfEligible: emp.epfEligible,
                    status: 'Unpaid',
                    basicSalaryLkr: basic,
                    fixedAllowancesLkr: allowances,
                    additionsLkr: 0,
                    grossAmountLkr: gross,
                    epfEmployee8Lkr: epfEmp,
                    otherDeductionsLkr: 0,
                    netPayLkr: net,
                    epfEmployer12Lkr: epfEmployer12,
                    etfEmployer3Lkr: etfEmployer3,
                    totalCompanyCostLkr: gross + epfEmployer12 + etfEmployer3,
                    paymentDate: '',
                    paymentMethod: '',
                    paymentReference: '',
                    bankAccount: [emp.bankName, emp.bankAccountNumber].filter(Boolean).join(' · '),
                    paidByName: '',
                });
            }
        }

        return list;
    }, [employees, salaryPayments, selectedMonth, viewAllMonths, empByUserId]);

    const filteredRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return rows.filter((r) => {
            if (statusFilter !== 'all' && r.status !== statusFilter) return false;
            if (q) {
                const hay = [
                    r.employeeCode,
                    r.employeeName,
                    r.department,
                    r.roleLabel,
                    r.epfNumber,
                    r.paymentReference,
                    r.bankAccount,
                    r.salaryMonth,
                ]
                    .filter(Boolean)
                    .join(' ')
                    .toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });
    }, [rows, statusFilter, search]);

    const totals = useMemo(() => {
        return filteredRows.reduce(
            (acc, r) => {
                acc.basic += r.basicSalaryLkr;
                acc.allowances += r.fixedAllowancesLkr;
                acc.additions += r.additionsLkr;
                acc.gross += r.grossAmountLkr;
                acc.epfEmp8 += r.epfEmployee8Lkr;
                acc.otherDed += r.otherDeductionsLkr;
                acc.net += r.netPayLkr;
                acc.epfEmpr12 += r.epfEmployer12Lkr;
                acc.etfEmpr3 += r.etfEmployer3Lkr;
                acc.companyCost += r.totalCompanyCostLkr;
                if (r.status === 'Paid') {
                    acc.paidCount += 1;
                    acc.paidNet += r.netPayLkr;
                } else {
                    acc.unpaidCount += 1;
                    acc.unpaidNet += r.netPayLkr;
                }
                return acc;
            },
            {
                basic: 0,
                allowances: 0,
                additions: 0,
                gross: 0,
                epfEmp8: 0,
                otherDed: 0,
                net: 0,
                epfEmpr12: 0,
                etfEmpr3: 0,
                companyCost: 0,
                paidCount: 0,
                unpaidCount: 0,
                paidNet: 0,
                unpaidNet: 0,
            }
        );
    }, [filteredRows]);

    const handleExportCsv = () => {
        const headers = [
            'Salary Month',
            'Employee Code',
            'Employee Name',
            'Department',
            'Role',
            'EPF Number',
            'Status',
            'Basic Salary (LKR)',
            'Fixed Allowances (LKR)',
            'Additions / Bonus (LKR)',
            'Gross Pay (LKR)',
            'EPF Employee 8% (LKR)',
            'Other Deductions (LKR)',
            'Net Pay (LKR)',
            'EPF Employer 12% (LKR)',
            'ETF Employer 3% (LKR)',
            'Total EPF 20% (LKR)',
            'Total Company Cost (LKR)',
            'Payment Date',
            'Payment Method',
            'Payment Reference',
            'Bank Account',
            'Paid By',
        ];
        const escape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
        const dataRows = filteredRows.map((r) => [
            r.salaryMonth,
            r.employeeCode,
            r.employeeName,
            r.department,
            r.roleLabel,
            r.epfNumber,
            r.status,
            r.basicSalaryLkr.toFixed(2),
            r.fixedAllowancesLkr.toFixed(2),
            r.additionsLkr.toFixed(2),
            r.grossAmountLkr.toFixed(2),
            r.epfEmployee8Lkr.toFixed(2),
            r.otherDeductionsLkr.toFixed(2),
            r.netPayLkr.toFixed(2),
            r.epfEmployer12Lkr.toFixed(2),
            r.etfEmployer3Lkr.toFixed(2),
            (r.epfEmployee8Lkr + r.epfEmployer12Lkr).toFixed(2),
            r.totalCompanyCostLkr.toFixed(2),
            r.paymentDate,
            r.paymentMethod,
            r.paymentReference,
            r.bankAccount,
            r.paidByName,
        ]);
        const totalsRow = [
            viewAllMonths ? 'ALL MONTHS' : selectedMonth,
            '',
            'TOTAL',
            '',
            '',
            '',
            `${totals.paidCount} Paid / ${totals.unpaidCount} Unpaid`,
            totals.basic.toFixed(2),
            totals.allowances.toFixed(2),
            totals.additions.toFixed(2),
            totals.gross.toFixed(2),
            totals.epfEmp8.toFixed(2),
            totals.otherDed.toFixed(2),
            totals.net.toFixed(2),
            totals.epfEmpr12.toFixed(2),
            totals.etfEmpr3.toFixed(2),
            (totals.epfEmp8 + totals.epfEmpr12).toFixed(2),
            totals.companyCost.toFixed(2),
            '',
            '',
            '',
            '',
            '',
        ];

        const csv = [
            headers.map(escape).join(','),
            ...dataRows.map((row) => row.map(escape).join(',')),
            totalsRow.map(escape).join(','),
        ].join('\n');

        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `hr-finance-report-${viewAllMonths ? 'all-months' : selectedMonth}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div className="p-6 space-y-5">
            {/* Controls Header */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-[#FAF8F5] border border-[#E5E7EB] rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-[#B3932F]" />
                        <span className="text-xs font-bold uppercase tracking-wider text-[#2B2B2B]">
                            Report Month:
                        </span>
                    </div>
                    <input
                        type="month"
                        value={selectedMonth}
                        disabled={viewAllMonths}
                        onChange={(e) => setSelectedMonth(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-[#D1D5DB] bg-white text-sm font-medium text-[#2B2B2B] disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
                    />
                    <button
                        type="button"
                        onClick={handleLoadReport}
                        disabled={reloading}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2B2B2B] hover:bg-black text-[#D4AF37] text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                        <RefreshCw className={`w-3.5 h-3.5 ${reloading ? 'animate-spin' : ''}`} />
                        {reloading ? 'Loading...' : 'Load Report'}
                    </button>
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-700 cursor-pointer select-none pl-1">
                        <input
                            type="checkbox"
                            checked={viewAllMonths}
                            onChange={(e) => setViewAllMonths(e.target.checked)}
                            className="rounded border-neutral-300 text-[#2B2B2B] focus:ring-[#D4AF37]"
                        />
                        All Paid Months
                    </label>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                    <div className="relative">
                        <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                            type="text"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder="Search employee, dept, ref..."
                            className="pl-8 pr-3 py-2 rounded-xl border border-[#D1D5DB] bg-white text-xs w-52 focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40 focus:border-[#D4AF37]"
                        />
                    </div>
                    {!viewAllMonths && (
                        <select
                            value={statusFilter}
                            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'Paid' | 'Unpaid')}
                            className="px-3 py-2 rounded-xl border border-[#D1D5DB] bg-white text-xs font-medium text-[#2B2B2B] focus:outline-none focus:ring-2 focus:ring-[#D4AF37]/40"
                        >
                            <option value="all">All Statuses</option>
                            <option value="Paid">Paid Only</option>
                            <option value="Unpaid">Unpaid / Scheduled</option>
                        </select>
                    )}
                    <button
                        type="button"
                        onClick={handleExportCsv}
                        disabled={filteredRows.length === 0}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                    >
                        <Download className="w-3.5 h-3.5" />
                        Export CSV
                    </button>
                </div>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-2xl p-4 border border-[#E5E7EB] shadow-xs">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        Total Gross Payroll
                    </p>
                    <p className="text-xl font-bold text-[#2B2B2B] mt-1">{fmtLkr(totals.gross)}</p>
                    <p className="text-[11px] text-neutral-500 mt-1">
                        Basic {fmtLkr(totals.basic)} + Allow. {fmtLkr(totals.allowances)}
                    </p>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-[#E5E7EB] shadow-xs">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        Net Payroll ({totals.paidCount} Paid / {totals.unpaidCount} Unpaid)
                    </p>
                    <p className="text-xl font-bold text-emerald-700 mt-1">{fmtLkr(totals.net)}</p>
                    <p className="text-[11px] text-neutral-500 mt-1">
                        Paid: {fmtLkr(totals.paidNet)} · Pending: {fmtLkr(totals.unpaidNet)}
                    </p>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-[#E5E7EB] shadow-xs">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        Statutory EPF (20%) &amp; ETF (3%)
                    </p>
                    <p className="text-xl font-bold text-amber-800 mt-1">
                        {fmtLkr(totals.epfEmp8 + totals.epfEmpr12 + totals.etfEmpr3)}
                    </p>
                    <p className="text-[11px] text-neutral-500 mt-1">
                        Emp 8%: {fmtLkr(totals.epfEmp8)} · Empr 12%: {fmtLkr(totals.epfEmpr12)} · ETF 3%: {fmtLkr(totals.etfEmpr3)}
                    </p>
                </div>

                <div className="bg-white rounded-2xl p-4 border border-[#E5E7EB] shadow-xs">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                        Total Company Payroll Cost
                    </p>
                    <p className="text-xl font-bold text-[#2B2B2B] mt-1">{fmtLkr(totals.companyCost)}</p>
                    <p className="text-[11px] text-neutral-500 mt-1">
                        Gross + Employer EPF (12%) + ETF (3%)
                    </p>
                </div>
            </div>

            {/* Finance Report Table */}
            <div className="bg-white rounded-2xl border border-[#E5E7EB] overflow-hidden shadow-xs">
                <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                        <thead>
                            <tr className="bg-[#FAF8F5] border-b border-[#E5E7EB] text-[10px] font-bold uppercase tracking-wider text-neutral-600">
                                {viewAllMonths && <th className="py-3 px-3">Month</th>}
                                <th className="py-3 px-3">Employee</th>
                                <th className="py-3 px-3">Status</th>
                                <th className="py-3 px-3 text-right">Basic</th>
                                <th className="py-3 px-3 text-right">Allowances</th>
                                <th className="py-3 px-3 text-right">Additions</th>
                                <th className="py-3 px-3 text-right">Gross</th>
                                <th className="py-3 px-3 text-right">EPF 8%</th>
                                <th className="py-3 px-3 text-right">Other Ded.</th>
                                <th className="py-3 px-3 text-right">Net Pay</th>
                                <th className="py-3 px-3 text-right">EPF 12%</th>
                                <th className="py-3 px-3 text-right">ETF 3%</th>
                                <th className="py-3 px-3 text-right">Company Cost</th>
                                <th className="py-3 px-3">Payment Info</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0EFEA]">
                            {filteredRows.length === 0 ? (
                                <tr>
                                    <td colSpan={viewAllMonths ? 14 : 13} className="py-12 text-center text-neutral-500">
                                        <FileSpreadsheet className="w-8 h-8 mx-auto text-neutral-300 mb-2" />
                                        <p className="font-semibold text-[#2B2B2B]">No HR finance records found for this selection.</p>
                                    </td>
                                </tr>
                            ) : (
                                filteredRows.map((r) => (
                                    <tr key={r.key} className="hover:bg-[#FAF8F5]/70 transition-colors">
                                        {viewAllMonths && (
                                            <td className="py-3 px-3 font-mono font-semibold text-neutral-700 whitespace-nowrap">
                                                {r.salaryMonth}
                                            </td>
                                        )}
                                        <td className="py-3 px-3 whitespace-nowrap">
                                            <div className="font-semibold text-[#2B2B2B]">{r.employeeName}</div>
                                            <div className="text-[10px] text-neutral-500">
                                                {r.employeeCode} · {r.department}
                                                {r.epfNumber ? ` · EPF #${r.epfNumber}` : ''}
                                            </div>
                                        </td>
                                        <td className="py-3 px-3 whitespace-nowrap">
                                            {r.status === 'Paid' ? (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    <CheckCircle2 className="w-3 h-3" />
                                                    Paid
                                                </span>
                                            ) : (
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                                    <Clock className="w-3 h-3" />
                                                    Unpaid
                                                </span>
                                            )}
                                        </td>
                                        <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                                            {r.basicSalaryLkr.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                                            {r.fixedAllowancesLkr.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                                            {r.additionsLkr.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-3 text-right font-mono font-semibold text-[#2B2B2B] whitespace-nowrap">
                                            {r.grossAmountLkr.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-3 text-right font-mono text-rose-700 whitespace-nowrap">
                                            {r.epfEmployee8Lkr.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-3 text-right font-mono text-rose-700 whitespace-nowrap">
                                            {r.otherDeductionsLkr.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700 whitespace-nowrap">
                                            {r.netPayLkr.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-3 text-right font-mono text-amber-800 whitespace-nowrap">
                                            {r.epfEmployer12Lkr.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-3 text-right font-mono text-amber-800 whitespace-nowrap">
                                            {r.etfEmployer3Lkr.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-3 text-right font-mono font-bold text-[#2B2B2B] whitespace-nowrap">
                                            {r.totalCompanyCostLkr.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                        </td>
                                        <td className="py-3 px-3 whitespace-nowrap text-[11px] text-neutral-600">
                                            {r.status === 'Paid' ? (
                                                <div>
                                                    <div className="font-medium text-[#2B2B2B]">
                                                        {r.paymentDate} · {r.paymentMethod}
                                                    </div>
                                                    {r.paymentReference && (
                                                        <div className="text-[10px] text-neutral-500">Ref: {r.paymentReference}</div>
                                                    )}
                                                </div>
                                            ) : (
                                                <span className="text-[10px] text-neutral-400">
                                                    {r.bankAccount || 'Scheduled'}
                                                </span>
                                            )}
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                        {filteredRows.length > 0 && (
                            <tfoot>
                                <tr className="bg-[#FAF8F5] border-t-2 border-[#D4AF37]/50 font-bold text-[#2B2B2B]">
                                    {viewAllMonths && <td className="py-3 px-3" />}
                                    <td className="py-3 px-3" colSpan={2}>
                                        TOTAL ({filteredRows.length} {filteredRows.length === 1 ? 'record' : 'records'})
                                    </td>
                                    <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                                        {totals.basic.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                                        {totals.allowances.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                                        {totals.additions.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                                        {totals.gross.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-3 text-right font-mono text-rose-700 whitespace-nowrap">
                                        {totals.epfEmp8.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-3 text-right font-mono text-rose-700 whitespace-nowrap">
                                        {totals.otherDed.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-3 text-right font-mono text-emerald-700 whitespace-nowrap">
                                        {totals.net.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-3 text-right font-mono text-amber-800 whitespace-nowrap">
                                        {totals.epfEmpr12.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-3 text-right font-mono text-amber-800 whitespace-nowrap">
                                        {totals.etfEmpr3.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                                        {totals.companyCost.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                                    </td>
                                    <td className="py-3 px-3" />
                                </tr>
                            </tfoot>
                        )}
                    </table>
                </div>
            </div>
        </div>
    );
}
