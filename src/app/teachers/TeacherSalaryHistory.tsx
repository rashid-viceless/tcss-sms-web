"use client";

import Image from "next/image";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, Loader2, Printer } from "lucide-react";

type Payment = {
  id: string;
  payment_number: string;
  payment_date: string;
  amount: number;
  payment_method: string;
};

type SalaryRecord = {
  id: string;
  salary_month: string;
  basic_salary: number;
  allowances: number;
  deductions: number;
  net_salary: number;
  payroll_status: string;
  paid_amount: number;
  remaining_amount: number;
  salary_slip_number: string | null;
  present_days: number;
  absent_days: number;
  leave_days: number;
  late_days: number;
  payments: Payment[];
};

type Props = {
  staffId: string;
  employeeNumber: string;
  employeeName: string;
  designation: string;
  photoUrl: string | null;
};

function subscribe() {
  return () => {};
}

function getSnapshot() {
  return document.body;
}

function getServerSnapshot() {
  return null;
}

function money(value: number) {
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    minimumFractionDigits: 2,
  }).format(value);
}

function monthLabel(value: string) {
  const date = new Date(`${value.slice(0, 7)}-01T00:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-PK", { month: "long", year: "numeric", timeZone: "UTC" }).format(date);
}

function dateLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en-PK", { day: "2-digit", month: "short", year: "numeric" }).format(date);
}

function statusLabel(status: string) {
  return status.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export default function TeacherSalaryHistory({
  staffId,
  employeeNumber,
  employeeName,
  designation,
  photoUrl,
}: Props) {
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [records, setRecords] = useState<SalaryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState("");
  const [printRecord, setPrintRecord] = useState<SalaryRecord | null>(null);
  const printTarget = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      setLoading(true);
      setError("");
      try {
        const response = await fetch(
          `/api/payroll?salary_month=${year}-01&year=${year}`,
          { cache: "no-store", credentials: "same-origin" }
        );
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || "Unable to load salary history.");
        if (active) {
          setRecords(
            (result.year_rows || []).filter(
              (record: SalaryRecord & { staff_id: string }) => record.staff_id === staffId
            )
          );
        }
      } catch (loadError) {
        if (active) {
          setError(loadError instanceof Error ? loadError.message : "Unable to load salary history.");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void loadHistory();
    return () => {
      active = false;
    };
  }, [staffId, year]);

  useEffect(() => {
    if (!printRecord) return;
    const timer = window.setTimeout(() => window.print(), 80);
    return () => window.clearTimeout(timer);
  }, [printRecord]);

  const summary = useMemo(() => {
    return records.reduce(
      (totals, record) => {
        if (record.payroll_status !== "cancelled") {
          totals.basic += record.basic_salary;
          totals.allowances += record.allowances;
          totals.deductions += record.deductions;
          totals.net += record.net_salary;
          totals.paid += record.paid_amount;
          totals.remaining += record.remaining_amount;
        }
        return totals;
      },
      { basic: 0, allowances: 0, deductions: 0, net: 0, paid: 0, remaining: 0 }
    );
  }, [records]);

  const years = Array.from({ length: 16 }, (_, index) =>
    String(new Date().getFullYear() - index)
  );

  return (
    <>
      <section className="sm:col-span-2 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-bold text-[#061D42]">Salary History</h3>
            <p className="mt-1 text-xs text-slate-500">Saved salary records and actual payment history. Attendance is informational only.</p>
          </div>
          <label className="text-xs font-semibold text-slate-600">
            Year
            <select
              className="ml-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
              value={year}
              onChange={(event) => setYear(event.target.value)}
            >
              {years.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
        </div>

        {error && <p role="alert" className="mt-4 flex items-center gap-2 rounded-lg bg-rose-50 p-3 text-sm text-rose-800"><AlertCircle size={16} />{error}</p>}
        {loading ? (
          <p role="status" className="mt-5 flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin" />Loading salary history…</p>
        ) : records.length === 0 ? (
          <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No salary records found for {year}.</p>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs sm:grid-cols-3 lg:grid-cols-6">
              {[
                ["Basic", summary.basic], ["Allowances", summary.allowances],
                ["Deductions", summary.deductions], ["Net", summary.net],
                ["Paid", summary.paid], ["Remaining", summary.remaining],
              ].map(([label, amount]) => (
                <p key={label} className="rounded-lg bg-slate-50 p-3 text-slate-500">
                  {label}<strong className="mt-1 block text-slate-800">{money(Number(amount))}</strong>
                </p>
              ))}
            </div>
            <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full min-w-[900px] text-left text-xs">
                <thead className="bg-[#061D42] text-white">
                  <tr>{["Month", "Basic", "Allowances", "Deductions", "Net", "Paid", "Remaining", "Status", "Details"].map((item) => <th key={item} className="px-3 py-2.5">{item}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {records.map((record) => (
                    <tr key={record.id}>
                      <td className="px-3 py-2.5">{monthLabel(record.salary_month)}</td>
                      <td className="px-3 py-2.5">{money(record.basic_salary)}</td>
                      <td className="px-3 py-2.5">{money(record.allowances)}</td>
                      <td className="px-3 py-2.5">{money(record.deductions)}</td>
                      <td className="px-3 py-2.5 font-bold">{money(record.net_salary)}</td>
                      <td className="px-3 py-2.5">{money(record.paid_amount)}</td>
                      <td className="px-3 py-2.5">{money(record.remaining_amount)}</td>
                      <td className="px-3 py-2.5">{statusLabel(record.payroll_status)}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setExpandedId(expandedId === record.id ? "" : record.id)} className="rounded-md border border-slate-200 px-2 py-1 font-semibold">Payments</button>
                          <button type="button" onClick={() => setPrintRecord(record)} className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 font-semibold"><Printer size={12} />Slip</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {records.map((record) => expandedId === record.id && (
              <div key={`${record.id}-payments`} className="mt-3 rounded-lg bg-slate-50 p-3 text-xs">
                <h4 className="font-bold text-[#061D42]">{monthLabel(record.salary_month)} · Payment history</h4>
                {record.payments.length ? (
                  <ul className="mt-2 space-y-1">
                    {record.payments.map((payment) => <li key={payment.id}>{payment.payment_number} · {dateLabel(payment.payment_date)} · {payment.payment_method} · {money(payment.amount)}</li>)}
                  </ul>
                ) : <p className="mt-2 text-slate-500">No payments recorded.</p>}
              </div>
            ))}
          </>
        )}
      </section>

      {printRecord && printTarget && createPortal(
        <div id="teacher-salary-print">
          <style>{`
            @page { size: A4 portrait; margin: 16mm; }
            #teacher-salary-print { display: none; }
            @media print {
              body * { visibility: hidden !important; }
              #teacher-salary-print, #teacher-salary-print * { visibility: visible !important; }
              #teacher-salary-print { display: block !important; position: fixed; inset: 0; padding: 16mm; background: white; }
            }
          `}</style>
          <article className="mx-auto min-h-[250mm] max-w-[180mm] bg-white p-5 text-slate-900">
            <header className="flex items-center gap-4 border-b-2 border-[#061D42] pb-4">
              <Image src="/logo.png" alt="The Creative Schooling System logo" width={60} height={60} />
              <div>
                <h1 className="text-xl font-black text-[#061D42]">The Creative Schooling System™</h1>
                <p className="text-xs">A Project of RHB Group</p>
                <h2 className="mt-2 font-bold">Official Salary Slip · {monthLabel(printRecord.salary_month)}</h2>
              </div>
            </header>
            <section className="my-6 flex items-center gap-4 border border-slate-200 p-4">
              {photoUrl && <Image src={photoUrl} alt={`${employeeName} profile`} width={72} height={72} unoptimized className="rounded-full object-cover" />}
              <div className="grid flex-1 grid-cols-2 gap-2 text-sm">
                <p><strong>Name:</strong> {employeeName}</p>
                <p><strong>Employee #:</strong> {employeeNumber}</p>
                <p><strong>Designation:</strong> {designation || "—"}</p>
                <p><strong>Salary month:</strong> {monthLabel(printRecord.salary_month)}</p>
                <p><strong>Slip #:</strong> {printRecord.salary_slip_number || "—"}</p>
                <p><strong>Status:</strong> {statusLabel(printRecord.payroll_status)}</p>
              </div>
            </section>
            <table className="w-full border-collapse text-sm">
              <thead><tr><th className="border border-slate-300 bg-slate-100 p-2 text-left">Salary details</th><th className="border border-slate-300 bg-slate-100 p-2 text-right">Amount (PKR)</th></tr></thead>
              <tbody>
                {[
                  ["Basic salary", printRecord.basic_salary],
                  ["Allowances", printRecord.allowances],
                  ["Manual deductions", printRecord.deductions],
                  ["Net salary", printRecord.net_salary],
                  ["Paid amount", printRecord.paid_amount],
                  ["Remaining amount", printRecord.remaining_amount],
                ].map(([label, amount]) => <tr key={label}><td className="border border-slate-300 p-2">{label}</td><td className="border border-slate-300 p-2 text-right">{money(Number(amount))}</td></tr>)}
              </tbody>
            </table>
            <section className="mt-5 border border-slate-300 p-3 text-sm">
              <h3 className="font-bold">Attendance summary · informational only</h3>
              <p className="mt-2">Present: {printRecord.present_days} · Absent: {printRecord.absent_days} · Leave: {printRecord.leave_days} · Late: {printRecord.late_days}</p>
            </section>
            <section className="mt-5 text-sm">
              <h3 className="font-bold">Payment history</h3>
              {printRecord.payments.length ? printRecord.payments.map((payment) => (
                <p key={payment.id} className="mt-2">{payment.payment_number} · {dateLabel(payment.payment_date)} · {payment.payment_method} · {money(payment.amount)}</p>
              )) : <p className="mt-2">No payments recorded.</p>}
            </section>
            <div className="mt-24 grid grid-cols-2 gap-12 text-center text-xs">
              {["Prepared By", "Accountant", "Principal / School Director", "Authorized Signature"].map((item) => <p key={item} className="border-t border-slate-700 pt-2">{item}</p>)}
            </div>
          </article>
        </div>,
        printTarget
      )}
    </>
  );
}
