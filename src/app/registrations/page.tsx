"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";

type PrintLayoutMode = "slip" | "list";
type SlipsPerPage = 1 | 2 | 4;

interface RegistrationSlip {
  id: string;
  slip_number: string;
  registration_date: string;
  student_name: string;
  class_name: string;
  father_name: string;
  cnic: string;
  mobile_number: string;
  whatsapp_number: string;
  amount: number | string;
  created_at: string;
}

const CLASS_OPTIONS = [
  "Playgroup",
  "Nursery",
  "Prep",
  "Grade 1",
  "Grade 2",
  "Grade 3",
  "Grade 4",
  "Grade 5",
  "Grade 6",
  "Grade 7",
  "Grade 8",
  "Grade 9",
  "Grade 10",
];

// Yahan apna school ka WhatsApp number likhein (e.g. "923001234567")
const SCHOOL_WHATSAPP_NUMBER = "923473420584";

function getBrowserSupabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY.");
  }
  return createBrowserClient(url, anonKey);
}

function toNum(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const parsed = Number(String(v ?? "").trim());
  return Number.isFinite(parsed) ? parsed : 0;
}

function fmtRs(v: number): string {
  return `Rs. ${Math.round(Math.max(0, v)).toLocaleString("en-PK")}`;
}

function fmtDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

function chunkArray<T>(arr: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    pages.push(arr.slice(i, i + size));
  }
  return pages;
}

function normalizePkWhatsapp(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("92")) return digits;
  if (digits.startsWith("0")) return `92${digits.slice(1)}`;
  return digits;
}

function buildWhatsAppShareUrl(slip: RegistrationSlip): string {
  const phone = normalizePkWhatsapp(slip.whatsapp_number);
  const schoolWa = normalizePkWhatsapp(SCHOOL_WHATSAPP_NUMBER);
  const lines = [
    `Assalam-o-Alaikum ${slip.father_name},`,
    `THE CREATIVE SCHOOLING SYSTEM mein registration mukammal ho gayi hai.`,
    `Slip #: ${slip.slip_number}`,
    `Student: ${slip.student_name} (${slip.class_name})`,
    `Amount: ${fmtRs(toNum(slip.amount))}`,
    `Date: ${fmtDate(slip.registration_date)}`,
  ];
  if (schoolWa.length >= 11 && !schoolWa.includes("X")) {
    lines.push(`School WhatsApp: https://wa.me/${schoolWa}`);
  }
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`;
}

function RegistrationManagementContent() {
  const supabase = useMemo(() => getBrowserSupabase(), []);

  const [records, setRecords] = useState<RegistrationSlip[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [logoError, setLogoError] = useState(false);

  // Form States
  const [studentName, setStudentName] = useState("");
  const [className, setClassName] = useState("Playgroup");
  const [fatherName, setFatherName] = useState("");
  const [cnic, setCnic] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [whatsappNumber, setWhatsappNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [registrationDate, setRegistrationDate] = useState(todayISO());

  // Filter & Print States
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const [viewSlip, setViewSlip] = useState<RegistrationSlip | null>(null);

  const [printMode, setPrintMode] = useState<PrintLayoutMode>("slip");
  const [slipsPerPage, setSlipsPerPage] = useState<SlipsPerPage>(1);
  const [slipIdsForPrint, setSlipIdsForPrint] = useState<string[]>([]);

  const loadRegistrations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: dbErr } = await supabase
        .from("registration_slips")
        .select("*")
        .order("created_at", { ascending: false });

      if (dbErr) throw new Error(dbErr.message);
      setRecords((data ?? []) as RegistrationSlip[]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load registrations.");
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    let active = true;

    async function fetchInitialRegistrations() {
      try {
        const { data, error: dbErr } = await supabase
          .from("registration_slips")
          .select("*")
          .order("created_at", { ascending: false });

        if (!active) return;
        if (dbErr) throw new Error(dbErr.message);

        setRecords((data ?? []) as RegistrationSlip[]);
        setError(null);
      } catch (err: unknown) {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : "Failed to load registrations."
        );
      } finally {
        if (active) setLoading(false);
      }
    }

    void fetchInitialRegistrations();

    return () => {
      active = false;
    };
  }, [supabase]);

  const filteredRecords = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r) => {
      if (classFilter !== "all" && r.class_name !== classFilter) return false;
      if (dateFilter && (r.registration_date || "").slice(0, 10) !== dateFilter) return false;
      if (!q) return true;
      return (
        r.slip_number.toLowerCase().includes(q) ||
        r.student_name.toLowerCase().includes(q) ||
        r.father_name.toLowerCase().includes(q) ||
        r.cnic.toLowerCase().includes(q) ||
        r.mobile_number.toLowerCase().includes(q) ||
        r.whatsapp_number.toLowerCase().includes(q) ||
        r.class_name.toLowerCase().includes(q)
      );
    });
  }, [records, search, classFilter, dateFilter]);

  const reportStats = useMemo(() => {
    const totalCount = filteredRecords.length;
    const totalAmount = filteredRecords.reduce((acc, r) => acc + toNum(r.amount), 0);
    const todayCount = filteredRecords.filter(
      (r) => (r.registration_date || "").slice(0, 10) === todayISO()
    ).length;

    const byClassMap = new Map<string, { count: number; amount: number }>();
    for (const r of filteredRecords) {
      const cur = byClassMap.get(r.class_name) ?? { count: 0, amount: 0 };
      cur.count += 1;
      cur.amount += toNum(r.amount);
      byClassMap.set(r.class_name, cur);
    }

    return {
      totalCount,
      totalAmount,
      todayCount,
      classBreakdown: Array.from(byClassMap.entries()),
    };
  }, [filteredRecords]);

  const slipsToPrint = useMemo(() => {
    if (slipIdsForPrint.length > 0) {
      const idSet = new Set(slipIdsForPrint);
      const matched = records.filter((r) => idSet.has(r.id));
      if (matched.length > 0) return matched;
    }
    return filteredRecords;
  }, [records, filteredRecords, slipIdsForPrint]);

  const slipPages = useMemo(
    () => chunkArray(slipsToPrint, slipsPerPage),
    [slipsToPrint, slipsPerPage]
  );

  async function handleCreateRegistration(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);

    if (
      !studentName.trim() ||
      !fatherName.trim() ||
      !cnic.trim() ||
      !mobileNumber.trim() ||
      !whatsappNumber.trim() ||
      toNum(amount) <= 0
    ) {
      setError("Please fill all required fields with a valid amount.");
      return;
    }

    setSaving(true);
    try {
      const { data, error: insErr } = await supabase
        .from("registration_slips")
        .insert({
          student_name: studentName.trim(),
          class_name: className.trim(),
          father_name: fatherName.trim(),
          cnic: cnic.trim(),
          mobile_number: mobileNumber.trim(),
          whatsapp_number: whatsappNumber.trim(),
          amount: toNum(amount),
          registration_date: registrationDate || todayISO(),
        })
        .select("*")
        .single();

      if (insErr) throw new Error(insErr.message);

      const created = data as RegistrationSlip;
      setRecords((prev) => [created, ...prev]);

      const waUrl = buildWhatsAppShareUrl(created);
      const opened = window.open(waUrl, "_blank", "noopener,noreferrer");

      setSuccessMsg(
        opened
          ? `Registration saved! Slip Number: ${created.slip_number} — WhatsApp open ho gaya hai.`
          : `Registration saved! Slip Number: ${created.slip_number} — Pop-up block ho to WhatsApp button dabayein.`
      );

      setStudentName("");
      setFatherName("");
      setCnic("");
      setMobileNumber("");
      setWhatsappNumber("");
      setAmount("");
      setRegistrationDate(todayISO());

      setViewSlip(created);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save registration.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRegistration(row: RegistrationSlip) {
    setError(null);
    setSuccessMsg(null);
    setDeletingId(row.id);

    try {
      const { error: delErr } = await supabase
        .from("registration_slips")
        .delete()
        .eq("id", row.id);

      if (delErr) throw new Error(delErr.message);

      setRecords((prev) => prev.filter((item) => item.id !== row.id));
      if (viewSlip?.id === row.id) setViewSlip(null);
      setSuccessMsg(`Slip ${row.slip_number} deleted from database.`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete slip.");
    } finally {
      setDeletingId(null);
    }
  }

  function triggerSlipPrint(ids: string[], perPage: SlipsPerPage) {
    setPrintMode("slip");
    setSlipsPerPage(perPage);
    setSlipIdsForPrint(ids);
    setTimeout(() => {
      window.print();
    }, 120);
  }

  function triggerListPrint() {
    setPrintMode("list");
    setTimeout(() => {
      window.print();
    }, 120);
  }

  function renderBrandHeader(badgeText?: string) {
    return (
      <div className="flex items-center justify-between gap-3 border-b-2 border-[#102B59] pb-2.5">
        <div className="flex items-center gap-2.5">
          {!logoError ? (
            <img
              src="/logo.png"
              alt="THE CREATIVE SCHOOLING SYSTEM Logo"
              onError={() => setLogoError(true)}
              className="h-11 w-11 rounded-lg border border-slate-300 object-contain p-1"
            />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-lg border-2 border-[#102B59] bg-[#F4F7FC] text-xs font-black text-[#102B59]">
              TCSS
            </div>
          )}
          <div>
            <p className="text-sm font-black tracking-wide text-[#102B59]">
              THE CREATIVE SCHOOLING SYSTEM
            </p>
            <p className="text-[11px] font-semibold text-slate-600">
              A Project of RHB Group
            </p>
          </div>
        </div>
        {badgeText && (
          <span className="rounded-md bg-[#102B59] px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-white">
            {badgeText}
          </span>
        )}
      </div>
    );
  }

  function renderSlipCard(slip: RegistrationSlip, compact = false) {
    return (
      <div
        key={slip.id}
        className={`flex flex-col justify-between rounded-xl border-2 border-[#102B59] bg-white ${
          compact ? "p-3.5 text-xs" : "p-5 text-sm"
        }`}
      >
        <div>
          {renderBrandHeader("Registration Slip")}

          <div
            className={`mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#F4F7FC] ${
              compact ? "px-2.5 py-1.5" : "px-3.5 py-2"
            }`}
          >
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-500">
                Slip No:
              </span>{" "}
              <span className="font-mono font-black text-[#102B59]">
                {slip.slip_number}
              </span>
            </div>
            <div className="text-[11px] font-bold text-slate-700">
              Date: {fmtDate(slip.registration_date)}
            </div>
          </div>

          <div
            className={`mt-3 grid grid-cols-2 gap-x-4 ${
              compact ? "gap-y-1.5 text-[11px]" : "gap-y-2.5 text-xs"
            }`}
          >
            <div>
              <span className="text-slate-500">Student Name:</span>
              <p className="font-extrabold text-[#102B59]">{slip.student_name}</p>
            </div>
            <div>
              <span className="text-slate-500">Class:</span>
              <p className="font-bold text-[#2864D8]">{slip.class_name}</p>
            </div>
            <div>
              <span className="text-slate-500">Father Name:</span>
              <p className="font-bold text-slate-800">{slip.father_name}</p>
            </div>
            <div>
              <span className="text-slate-500">CNIC:</span>
              <p className="font-mono font-semibold text-slate-800">{slip.cnic}</p>
            </div>
            <div>
              <span className="text-slate-500">Mobile #:</span>
              <p className="font-mono font-semibold text-slate-800">{slip.mobile_number}</p>
            </div>
            <div>
              <span className="text-slate-500">WhatsApp #:</span>
              <p className="font-mono font-semibold text-slate-800">{slip.whatsapp_number}</p>
            </div>
          </div>

          <div
            className={`mt-3 flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 ${
              compact ? "px-3 py-1.5" : "px-4 py-2.5"
            }`}
          >
            <span className="text-xs font-extrabold uppercase text-emerald-900">
              Registration Fee Amount
            </span>
            <span className="text-sm font-black text-emerald-700">
              {fmtRs(toNum(slip.amount))}
            </span>
          </div>
        </div>

        <div
          className={`flex items-end justify-between border-t border-slate-200 ${
            compact ? "mt-3 pt-4 text-[10px]" : "mt-5 pt-6 text-xs"
          }`}
        >
          <div className="w-32 border-t border-slate-600 pt-1 text-center font-bold text-slate-700">
            Accountant Sign
          </div>
          <div className="w-32 border-t border-slate-600 pt-1 text-center font-bold text-slate-700">
            Director Sign
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F7FC] p-4 md:p-7 text-[#102B59] print:bg-white print:p-0">
      <style jsx global>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          body {
            background: #ffffff !important;
            color: #0f172a !important;
          }
          .no-print {
            display: none !important;
          }
          .print-area {
            display: block !important;
          }
          .slip-page {
            page-break-after: always;
            break-after: page;
          }
          .slip-page:last-child {
            page-break-after: auto;
            break-after: auto;
          }
        }
        .print-area {
          display: none;
        }
      `}</style>

      {/* ==================== PRINT AREA (SLIPS 1/2/4 OR FULL LIST) ==================== */}
      <div className="print-area">
        {printMode === "slip" ? (
          <div>
            {slipPages.map((pageSlips, pageIdx) => (
              <div
                key={pageIdx}
                className={`slip-page grid gap-3 ${
                  slipsPerPage === 1
                    ? "grid-cols-1"
                    : slipsPerPage === 2
                    ? "grid-cols-1 grid-rows-2 min-h-[265mm]"
                    : "grid-cols-2 grid-rows-2 min-h-[265mm]"
                }`}
              >
                {pageSlips.map((sl) => renderSlipCard(sl, slipsPerPage > 1))}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            {renderBrandHeader("Registrations Report & List")}

            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <span>
                Total Registrations: <strong>{reportStats.totalCount}</strong> • Total
                Collected: <strong>{fmtRs(reportStats.totalAmount)}</strong>
              </span>
              <span>Printed On: {fmtDate(new Date().toISOString())}</span>
            </div>

            <table className="w-full border-collapse border border-slate-300 text-left text-xs">
              <thead>
                <tr className="bg-slate-100 text-[11px] font-extrabold uppercase text-slate-700">
                  <th className="border border-slate-300 px-2.5 py-2">Slip #</th>
                  <th className="border border-slate-300 px-2.5 py-2">Date</th>
                  <th className="border border-slate-300 px-2.5 py-2">Student Name</th>
                  <th className="border border-slate-300 px-2.5 py-2">Class</th>
                  <th className="border border-slate-300 px-2.5 py-2">Father Name</th>
                  <th className="border border-slate-300 px-2.5 py-2">CNIC</th>
                  <th className="border border-slate-300 px-2.5 py-2">Mobile / WhatsApp</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((r) => (
                  <tr key={r.id}>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono font-bold">
                      {r.slip_number}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5">
                      {fmtDate(r.registration_date)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-bold">
                      {r.student_name}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5">{r.class_name}</td>
                    <td className="border border-slate-300 px-2.5 py-1.5">{r.father_name}</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono">{r.cnic}</td>
                    <td className="border border-slate-300 px-2.5 py-1.5 font-mono">
                      {r.mobile_number} / {r.whatsapp_number}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-1.5 text-right font-bold">
                      {fmtRs(toNum(r.amount))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-10 grid grid-cols-2 gap-12 pt-6">
              <div className="w-52 border-t-2 border-slate-700 pt-1.5 text-xs font-black text-[#102B59]">
                Accountant Signature
              </div>
              <div className="ml-auto w-52 border-t-2 border-slate-700 pt-1.5 text-right text-xs font-black text-[#102B59]">
                Director Signature
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ==================== SCREEN WORKSPACE ==================== */}
      <div className="no-print mx-auto max-w-7xl space-y-6">
        {/* Top Header */}
        <header className="flex flex-col gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3.5">
            {!logoError ? (
              <img
                src="/logo.png"
                alt="THE CREATIVE SCHOOLING SYSTEM Logo"
                onError={() => setLogoError(true)}
                className="h-12 w-12 rounded-xl border border-slate-200 object-contain p-1"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#102B59] text-sm font-black text-white">
                TCSS
              </div>
            )}
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-[#2864D8]">
                THE CREATIVE SCHOOLING SYSTEM • A Project of RHB Group
              </p>
              <h1 className="mt-0.5 text-2xl font-black text-[#102B59]">
                Registration Management
              </h1>
              <p className="text-xs text-slate-500">
                Independent Registration Slips (REG-TCSS-1001+) • Separate from Students &amp; Fee Management
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={slipsPerPage}
              onChange={(e) => setSlipsPerPage(Number(e.target.value) as SlipsPerPage)}
              className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-xs font-bold text-[#102B59]"
            >
              <option value={1}>1 Slip / Page</option>
              <option value={2}>2 Slips / Page</option>
              <option value={4}>4 Slips / Page</option>
            </select>

            <button
              type="button"
              onClick={() =>
                triggerSlipPrint(
                  filteredRecords.map((r) => r.id),
                  slipsPerPage
                )
              }
              className="rounded-xl border border-[#102B59] bg-white px-3.5 py-2 text-xs font-bold text-[#102B59] hover:bg-[#F4F7FC]"
            >
              Print Filtered Slips ({slipsPerPage}/Page)
            </button>

            <button
              type="button"
              onClick={triggerListPrint}
              className="rounded-xl bg-[#102B59] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#1B3F7A]"
            >
              Print Registration List
            </button>
          </div>
        </header>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-800">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-800">
            {successMsg}
          </div>
        )}

        {/* Report Summary Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
            <p className="text-xs font-bold text-slate-500">Total Registrations</p>
            <p className="mt-1.5 text-2xl font-black text-[#102B59]">
              {reportStats.totalCount}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Today: <strong>{reportStats.todayCount}</strong> slips
            </p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
            <p className="text-xs font-bold text-slate-500">Total Registration Amount</p>
            <p className="mt-1.5 text-2xl font-black text-[#119B75]">
              {fmtRs(reportStats.totalAmount)}
            </p>
            <p className="mt-1 text-xs text-slate-500">Slip series: REG-TCSS-1001+</p>
          </div>

          <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
            <p className="text-xs font-bold text-slate-500">Classes Registered</p>
            <p className="mt-1.5 text-2xl font-black text-[#2864D8]">
              {reportStats.classBreakdown.length}
            </p>
            <p className="mt-1 truncate text-xs text-slate-500">
              {reportStats.classBreakdown.length > 0
                ? reportStats.classBreakdown
                    .map(([cls, info]) => `${cls} (${info.count})`)
                    .join(", ")
                : "No registrations yet"}
            </p>
          </div>
        </div>

        {/* Main Grid: Registration Form + Active Slips List */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Registration Form */}
          <form
            onSubmit={handleCreateRegistration}
            className="space-y-3.5 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm lg:col-span-4"
          >
            <div className="border-b border-slate-100 pb-3">
              <h2 className="text-base font-black text-[#102B59]">
                New Registration Slip
              </h2>
              <p className="text-xs text-slate-500">
                Auto Slip No: <span className="font-mono font-bold text-[#2864D8]">REG-TCSS-1001+</span>
              </p>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Student Name *
              </label>
              <input
                type="text"
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="e.g. Ali Raza"
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm text-[#102B59]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Class *
                </label>
                <select
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-semibold text-[#102B59]"
                >
                  {CLASS_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Date
                </label>
                <input
                  type="date"
                  value={registrationDate}
                  onChange={(e) => setRegistrationDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm text-[#102B59]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Father Name *
              </label>
              <input
                type="text"
                required
                value={fatherName}
                onChange={(e) => setFatherName(e.target.value)}
                placeholder="e.g. Muhammad Tariq"
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm text-[#102B59]"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                CNIC *
              </label>
              <input
                type="text"
                required
                value={cnic}
                onChange={(e) => setCnic(e.target.value)}
                placeholder="42101-1234567-1"
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#102B59]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Mobile # *
                </label>
                <input
                  type="text"
                  required
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                  placeholder="0300-1234567"
                  className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#102B59]"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  WhatsApp # *
                </label>
                <input
                  type="text"
                  required
                  value={whatsappNumber}
                  onChange={(e) => setWhatsappNumber(e.target.value)}
                  placeholder="0300-1234567"
                  className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 font-mono text-sm text-[#102B59]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Amount (Rs.) *
              </label>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="2500"
                className="w-full rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-2 text-sm font-bold text-[#102B59]"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-xl bg-[#2864D8] py-2.5 text-xs font-extrabold uppercase tracking-wider text-white shadow-sm transition hover:bg-[#1E4FB0] disabled:opacity-50"
            >
              {saving ? "Generating Slip..." : "Save & Generate Slip"}
            </button>
          </form>

          {/* Active Slips Table & Report */}
          <div className="space-y-4 rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm lg:col-span-8">
            <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-black text-[#102B59]">
                  Active Registration Slips ({filteredRecords.length})
                </h2>
                <p className="text-xs text-slate-500">
                  View slip, send via WhatsApp (free), print 1/2/4 per page, or delete.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Slip #, Name, CNIC, Mobile..."
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-3 py-1.5 text-xs text-[#102B59]"
                />

                <select
                  value={classFilter}
                  onChange={(e) => setClassFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-semibold text-[#102B59]"
                >
                  <option value="all">All Classes</option>
                  {CLASS_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <input
                  type="date"
                  value={dateFilter}
                  onChange={(e) => setDateFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-[#F8FAFC] px-2.5 py-1.5 text-xs text-[#102B59]"
                />
              </div>
            </div>

            {loading ? (
              <div className="py-12 text-center text-xs font-semibold text-slate-500">
                Loading registration slips...
              </div>
            ) : filteredRecords.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 py-12 text-center text-xs text-slate-500">
                No registration slips found. Form se nayi slip banayein.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="min-w-full divide-y divide-slate-200 text-xs">
                  <thead>
                    <tr className="bg-[#F8FAFC] text-left text-[11px] font-extrabold uppercase text-slate-600">
                      <th className="px-3 py-2.5">Slip #</th>
                      <th className="px-3 py-2.5">Student / Father</th>
                      <th className="px-3 py-2.5">Class</th>
                      <th className="px-3 py-2.5">CNIC / Contact</th>
                      <th className="px-3 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRecords.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/80">
                        <td className="px-3 py-2.5 font-mono font-bold text-[#2864D8]">
                          {row.slip_number}
                          <div className="text-[10px] font-normal text-slate-400">
                            {fmtDate(row.registration_date)}
                          </div>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-bold text-[#102B59]">{row.student_name}</div>
                          <div className="text-[11px] text-slate-500">
                            Father: {row.father_name}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 font-semibold text-slate-700">
                          {row.class_name}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[11px] text-slate-700">
                          <div>{row.cnic}</div>
                          <div className="text-slate-500">
                            M: {row.mobile_number} • W: {row.whatsapp_number}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-black text-[#119B75]">
                          {fmtRs(toNum(row.amount))}
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewSlip(row)}
                              className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 hover:bg-blue-100"
                            >
                              View
                            </button>
                            <a
                              href={buildWhatsAppShareUrl(row)}
                              target="_blank"
                              rel="noreferrer"
                              className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                            >
                              WhatsApp
                            </a>
                            <button
                              type="button"
                              onClick={() => triggerSlipPrint([row.id], slipsPerPage)}
                              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
                            >
                              Print
                            </button>
                            <button
                              type="button"
                              disabled={deletingId === row.id}
                              onClick={() => handleDeleteRegistration(row)}
                              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                            >
                              {deletingId === row.id ? "..." : "Delete"}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ==================== VIEW SLIP MODAL ==================== */}
      {viewSlip && (
        <div
          onClick={() => setViewSlip(null)}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"
          >
            {renderSlipCard(viewSlip, false)}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-600">Print Layout:</span>
                <select
                  value={slipsPerPage}
                  onChange={(e) => setSlipsPerPage(Number(e.target.value) as SlipsPerPage)}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-[#102B59]"
                >
                  <option value={1}>1 Slip / Page</option>
                  <option value={2}>2 Slips / Page</option>
                  <option value={4}>4 Slips / Page</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={buildWhatsAppShareUrl(viewSlip)}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-700 hover:bg-emerald-100"
                >
                  WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => triggerSlipPrint([viewSlip.id], slipsPerPage)}
                  className="rounded-xl bg-[#102B59] px-4 py-2 text-xs font-bold text-white hover:bg-[#1B3F7A]"
                >
                  Print Slip ({slipsPerPage}/Page)
                </button>
                <button
                  type="button"
                  onClick={() => setViewSlip(null)}
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RegistrationManagementPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F4F7FC] p-6 text-xs font-bold text-slate-600">
          Loading registrations...
        </div>
      }
    >
      <RegistrationManagementContent />
    </Suspense>
  );
}