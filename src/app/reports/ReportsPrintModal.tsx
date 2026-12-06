"use client";

import React, { useState } from "react";
import Image from "next/image";
import { Download, FileSpreadsheet, Printer, X, LayoutTemplate } from "lucide-react";
import type { ReportColumn, ReportResultPayload } from "@/lib/reports-types";

type PrintModalProps = {
  isOpen: boolean;
  onClose: () => void;
  reportData: ReportResultPayload;
  selectedRows?: Set<string>;
  allMatchingRows?: Record<string, unknown>[];
  schoolName?: string;
  campusName?: string;
};

export default function ReportsPrintModal({
  isOpen,
  onClose,
  reportData,
  selectedRows,
  allMatchingRows,
  schoolName = "The Creative Schooling System™",
  campusName = "Main Campus",
}: PrintModalProps) {
  const [orientation, setOrientation] = useState<"portrait" | "landscape">(
    reportData.columns.length > 7 ? "landscape" : "portrait"
  );

  if (!isOpen) return null;

  // Print all matching rows if available, or current page rows, filtered by selection if any
  const baseRows = allMatchingRows && allMatchingRows.length > 0 ? allMatchingRows : reportData.rows;
  const printableRows = selectedRows && selectedRows.size > 0
    ? baseRows.filter((r) => selectedRows.has(String(r.id)))
    : baseRows;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadCsv = () => {
    const headers = reportData.columns.map((c) => c.label);
    const keys = reportData.columns.map((c) => c.key);

    const escapeCsv = (val: unknown) => {
      let str = val === null || val === undefined ? "" : String(val);
      if (/^[=+\-@]/.test(str)) str = `'${str}`;
      return `"${str.replaceAll('"', '""')}"`;
    };

    const csvContent = [
      headers.map(escapeCsv).join(","),
      ...printableRows.map((row) => keys.map((k) => escapeCsv(row[k])).join(",")),
    ].join("\r\n");

    const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reportData.title.toLowerCase().replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadExcel = () => {
    // Generate native Excel XML / HTML Spreadsheet
    const headers = reportData.columns.map((c) => `<th>${c.label}</th>`).join("");
    const bodyRows = printableRows
      .map(
        (r) =>
          `<tr>${reportData.columns
            .map((c) => {
              const val = r[c.key] ?? "-";
              const isNum = typeof val === "number" || (typeof val === "string" && val.startsWith("PKR"));
              return `<td style="${isNum ? "text-align: right;" : ""}">${val}</td>`;
            })
            .join("")}</tr>`
      )
      .join("");

    const excelTemplate = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
        <x:Name>${reportData.title.slice(0, 30)}</x:Name>
        <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
        </x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
        <meta http-equiv="content-type" content="text/plain; charset=UTF-8"/>
        <style>
          body { font-family: Calibri, sans-serif; }
          table { border-collapse: collapse; width: 100%; }
          th { background-color: #061D42; color: #FFA928; font-weight: bold; border: 1px solid #CBD5E1; padding: 8px 12px; }
          td { border: 1px solid #CBD5E1; padding: 6px 12px; }
          .header-title { font-size: 16pt; font-weight: bold; color: #061D42; }
          .header-sub { font-size: 11pt; color: #64748B; }
        </style>
      </head>
      <body>
        <div class="header-title">${schoolName}</div>
        <div class="header-sub">${reportData.title} &mdash; Generated ${new Date().toLocaleString()}</div>
        <br/>
        <table>
          <thead><tr>${headers}</tr></thead>
          <tbody>${bodyRows}</tbody>
        </table>
      </body>
      </html>
    `;

    const blob = new Blob([excelTemplate], { type: "application/vnd.ms-excel;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reportData.title.toLowerCase().replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm print:p-0 print:bg-white">
      {/* Modal Toolbar (hidden during actual print) */}
      <div className="flex h-[92vh] w-full max-w-6xl flex-col rounded-2xl bg-slate-100 shadow-2xl overflow-hidden print:h-auto print:max-w-none print:bg-white print:shadow-none">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-4 print:hidden">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#061D42] text-[#FFA928]">
              <Printer className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-800">Print Preview &amp; Export</h2>
              <p className="text-xs text-slate-400">
                {reportData.title} &bull; {printableRows.length} record{printableRows.length !== 1 ? "s" : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* Orientation Toggle */}
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setOrientation("portrait")}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition ${
                  orientation === "portrait"
                    ? "bg-[#061D42] text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <LayoutTemplate className="h-3.5 w-3.5 rotate-90" />
                Portrait
              </button>
              <button
                type="button"
                onClick={() => setOrientation("landscape")}
                className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition ${
                  orientation === "landscape"
                    ? "bg-[#061D42] text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <LayoutTemplate className="h-3.5 w-3.5" />
                Landscape
              </button>
            </div>

            {/* Export Actions */}
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              CSV
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-emerald-700 shadow-sm transition hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              Excel
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="flex items-center gap-1.5 rounded-xl bg-[#061D42] px-4 py-2 text-xs font-bold text-white shadow-md transition hover:bg-[#0a2c63]"
            >
              <Printer className="h-3.5 w-3.5 text-[#FFA928]" />
              Print / Save PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        {/* Scrollable A4 Document Area */}
        <div className="flex-1 overflow-y-auto p-8 print:p-0">
          <div
            className={`mx-auto bg-white p-10 shadow-lg print:m-0 print:p-0 print:shadow-none ${
              orientation === "landscape" ? "max-w-[1100px]" : "max-w-[800px]"
            }`}
          >
            {/* School Header */}
            <div className="border-b-2 border-[#061D42] pb-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <Image
                    src="/logo.png"
                    alt="TCSS Logo"
                    width={72}
                    height={72}
                    unoptimized
                    className="h-16 w-16 object-contain"
                  />
                  <div>
                    <h1 className="text-xl font-black uppercase tracking-wide text-[#061D42]">
                      {schoolName}
                    </h1>
                    <p className="text-xs font-semibold tracking-wider text-[#FFA928] uppercase">
                      A Project of RHB Group &bull; {campusName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Playgroup to Matric &bull; Academic Excellence &amp; Character Building
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <span className="inline-block rounded-full bg-[#061D42]/10 px-3 py-1 text-xs font-bold text-[#061D42] uppercase tracking-wider">
                    Official Report
                  </span>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Generated: {new Date().toLocaleString("en-PK")}
                  </p>
                </div>
              </div>
            </div>

            {/* Report Meta Details */}
            <div className="my-5 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-800">{reportData.title}</h2>
                  <p className="text-xs text-slate-500">{reportData.description}</p>
                </div>
                <div className="flex items-center gap-6 text-xs">
                  <div>
                    <span className="text-slate-400">Records:</span>{" "}
                    <strong className="text-slate-800">{printableRows.length}</strong>
                  </div>
                  {reportData.summary &&
                    Object.entries(reportData.summary).map(([k, v]) => (
                      <div key={k}>
                        <span className="text-slate-400">{k}:</span>{" "}
                        <strong className="text-[#061D42] font-semibold">{v}</strong>
                      </div>
                    ))}
                </div>
              </div>
            </div>

            {/* Printable Data Table */}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b-2 border-slate-300 bg-slate-100 text-slate-700">
                    <th className="py-2.5 px-3 font-bold uppercase tracking-wider text-[10px] text-slate-500 w-8">
                      #
                    </th>
                    {reportData.columns.map((col) => (
                      <th
                        key={col.key}
                        className={`py-2.5 px-3 font-bold uppercase tracking-wider text-[10px] text-slate-600 ${
                          col.align === "right"
                            ? "text-right"
                            : col.align === "center"
                            ? "text-center"
                            : "text-left"
                        }`}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {printableRows.length === 0 ? (
                    <tr>
                      <td colSpan={reportData.columns.length + 1} className="py-8 text-center text-slate-400">
                        No records match the requested report criteria.
                      </td>
                    </tr>
                  ) : (
                    printableRows.map((row, idx) => (
                      <tr key={idx} className={idx % 2 === 1 ? "bg-slate-50/60" : "bg-white"}>
                        <td className="py-2.5 px-3 font-mono text-[10px] text-slate-400">{idx + 1}</td>
                        {reportData.columns.map((col) => (
                          <td
                            key={col.key}
                            className={`py-2 px-3 text-slate-700 ${
                              col.align === "right"
                                ? "text-right font-mono"
                                : col.align === "center"
                                ? "text-center"
                                : "text-left"
                            }`}
                          >
                            {renderCellValue(row[col.key], col)}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Official Footer & Signatures */}
            <div className="mt-12 border-t border-slate-200 pt-8">
              <div className="grid grid-cols-3 gap-8 text-center text-xs text-slate-500">
                <div>
                  <div className="mx-auto mb-2 h-10 w-36 border-b border-slate-300" />
                  <span className="font-semibold text-slate-700">Prepared By</span>
                  <p className="text-[10px] text-slate-400">Reports Officer</p>
                </div>
                <div>
                  <div className="mx-auto mb-2 h-10 w-36 border-b border-slate-300" />
                  <span className="font-semibold text-slate-700">Verified By</span>
                  <p className="text-[10px] text-slate-400">Accounts &amp; Administration</p>
                </div>
                <div>
                  <div className="mx-auto mb-2 h-10 w-36 border-b border-slate-300" />
                  <span className="font-semibold text-slate-700">Principal / Director</span>
                  <p className="text-[10px] text-slate-400">The Creative Schooling System™</p>
                </div>
              </div>

              <div className="mt-8 flex items-center justify-between text-[10px] text-slate-400 border-t border-slate-100 pt-3">
                <span>The Creative Schooling System™ &bull; Computer Generated Document &bull; Valid Without Physical Stamp</span>
                <span>Page 1 of 1</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function renderCellValue(val: unknown, col: ReportColumn) {
  if (val === null || val === undefined || val === "") return "-";
  if (col.format === "badge") {
    const s = String(val).toLowerCase();
    let badgeClass = "bg-slate-100 text-slate-700";
    if (["active", "paid", "present", "satisfactory", "completed", "sent", "delivered"].includes(s)) {
      badgeClass = "bg-emerald-100 text-emerald-800";
    } else if (["inactive", "unpaid", "absent", "defaulter", "failed", "cancelled"].includes(s)) {
      badgeClass = "bg-rose-100 text-rose-800";
    } else if (["late", "partial", "pending", "queued"].includes(s)) {
      badgeClass = "bg-amber-100 text-amber-800";
    }
    return (
      <span className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${badgeClass}`}>
        {String(val)}
      </span>
    );
  }
  return String(val);
}
