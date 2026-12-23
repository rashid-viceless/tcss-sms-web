"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CalendarDays,
  Check,
  ChevronDown,
  FileText,
  LoaderCircle,
  Printer,
  Search,
  Users,
  X,
} from "lucide-react";

type Orientation = "portrait" | "landscape";

type RosterStudent = {
  id: string;
  full_name: string;
  admission_number: string | null;
  first_name: string | null;
  last_name: string | null;
  gender: string | null;
  date_of_birth: string | null;
  blood_group: string | null;
  religion: string | null;
  address: string | null;
  admission_date: string | null;
  photo_url: string | null;
  family_id: string | null;
  student_status: string;
  roll_number: string | null;
  class_id: string;
  class_name: string;
  section_id: string | null;
  section_name: string | null;
  enrollment_date: string | null;
};

type ClassOption = {
  id: string;
  class_id: string;
  section_id: string | null;
  label: string;
};

type AttendanceDay = {
  date: string;
  status: string;
  check_in_time: string | null;
  check_out_time: string | null;
};

type StudentReport = {
  student: RosterStudent & {
    parent_name: string;
    parent_phone: string | null;
    parent_email: string | null;
    parent_photo_url: string | null;
    family_code: string | null;
  };
  attendance: {
    days: AttendanceDay[];
    summary: {
      total_days: number;
      present: number;
      late: number;
      absent: number;
      leave: number;
      not_marked: number;
    };
    attendance_ratio: number | null;
    punctuality_ratio: number | null;
    weekly_trend: Array<{
      label: string;
      total: number;
      attended: number;
      ratio: number;
    }>;
  };
  fees: {
    invoices: Array<{
      id: string;
      invoice_number: string;
      category_name: string;
      billing_period: string | null;
      issue_date: string | null;
      due_date: string | null;
      total_amount: number | string | null;
      paid_amount: number | string | null;
      balance_due: number | string | null;
      status: string | null;
      paid_in_month: number;
    }>;
    payments: Array<{
      id: string;
      receipt_number: string | null;
      invoice_id: string | null;
      amount_paid: number;
      payment_method: string | null;
      payment_date: string | null;
      transaction_reference: string | null;
      invoice_number: string | null;
    }>;
    total_invoiced: number;
    paid_in_month: number;
    payment_ratio: number | null;
  };
  timetable: Array<{
    day_name: string;
    day_order: number;
    period_name: string;
    period_number: number;
    start_time: string;
    end_time: string;
    subject_name: string;
    teacher_name: string;
    room_name: string;
    is_break: boolean;
  }>;
  leaves: Array<{
    id: string;
    leave_type: string | null;
    start_date: string | null;
    end_date: string | null;
    reason: string | null;
    leave_status: string | null;
    admin_remarks: string | null;
    created_at: string;
  }>;
  complaints: Array<{
    id: string;
    parent_id: string;
    student_id: string | null;
    category: string | null;
    subject: string | null;
    message: string | null;
    status: string | null;
    admin_reply: string | null;
    created_at: string;
  }>;
};

function currentMonth() {
  return new Intl.DateTimeFormat("en-CA", {
    month: "2-digit",
    timeZone: "Asia/Karachi",
    year: "numeric",
  }).format(new Date());
}

function monthLabel(value: string) {
  if (!value) return "Selected month";
  const date = new Date(`${value}-01T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-PK", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function dateLabel(value: string | null | undefined, includeWeekday = false) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-PK", {
    day: "2-digit",
    month: "short",
    ...(includeWeekday ? { weekday: "short" as const } : {}),
    timeZone: "UTC",
  }).format(date);
}

function timeLabel(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-PK", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Karachi",
  }).format(date);
}

function money(value: number | string | null | undefined) {
  const parsed = Number(value ?? 0);
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    maximumFractionDigits: 0,
  }).format(Number.isFinite(parsed) ? parsed : 0);
}

function shortText(value: string | null | undefined, maxLength = 72) {
  const clean = value?.trim() || "";
  if (!clean) return "—";
  return clean.length > maxLength
    ? `${clean.slice(0, maxLength).trimEnd()}…`
    : clean;
}

function statusName(value: string | null | undefined) {
  const status = value?.trim().toLowerCase().replaceAll("_", " ");
  if (!status) return "Not recorded";
  return status.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function attendanceCode(status: string) {
  const codes: Record<string, string> = {
    present: "P",
    late: "L",
    absent: "A",
    leave: "LV",
    not_marked: "NM",
  };
  return codes[status] || status.slice(0, 2).toUpperCase();
}

function statusClass(value: string) {
  switch (value.toLowerCase()) {
    case "present":
    case "resolved":
    case "approved":
    case "paid":
      return "student-report-status student-report-status-good";
    case "late":
    case "in review":
    case "in_review":
    case "partial":
      return "student-report-status student-report-status-warn";
    case "absent":
    case "rejected":
    case "overdue":
      return "student-report-status student-report-status-bad";
    default:
      return "student-report-status student-report-status-neutral";
  }
}

function RatioCard({
  label,
  value,
  detail,
  color,
}: {
  label: string;
  value: number | null;
  detail: string;
  color: "blue" | "teal" | "coral";
}) {
  const percentage =
    value === null ? 0 : Math.max(0, Math.min(100, Math.round(value)));
  const colorClass = {
    blue: "student-report-ratio-blue",
    teal: "student-report-ratio-teal",
    coral: "student-report-ratio-coral",
  }[color];

  return (
    <div className={`student-report-ratio ${colorClass}`}>
      <div className="flex items-start justify-between gap-2">
        <p className="student-report-label">{label}</p>
        <strong className="student-report-ratio-value">
          {value === null ? "—" : `${percentage}%`}
        </strong>
      </div>
      <div
        className="student-report-progress-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentage}
      >
        <span style={{ width: `${percentage}%` }} />
      </div>
      <p className="student-report-ratio-detail">{detail}</p>
    </div>
  );
}

function ProfilePhoto({ src, label }: { src: string | null; label: string }) {
  return (
    <div className="student-report-photo">
      {src ? (
        <Image
          src={src}
          alt={label}
          width={96}
          height={96}
          unoptimized
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-label={`${label} unavailable`}>—</span>
      )}
    </div>
  );
}

function AttendanceChart({
  trend,
}: {
  trend: StudentReport["attendance"]["weekly_trend"];
}) {
  const maxRatio = Math.max(100, ...trend.map((item) => item.ratio));

  return (
    <div className="student-report-chart">
      <div className="student-report-section-heading">
        <div>
          <p className="student-report-kicker">WEEKLY TREND</p>
          <h3>Attendance activity</h3>
        </div>
        <span className="student-report-chart-legend">
          Attended / scheduled
        </span>
      </div>
      {trend.length ? (
        <svg
          className="student-report-chart-svg"
          viewBox="0 0 300 78"
          role="img"
          aria-label="Weekly attendance ratio chart"
        >
          <line x1="10" y1="56" x2="290" y2="56" stroke="#cbd5e1" />
          {trend.map((week, index) => {
            const x = 28 + index * 58;
            const barHeight = (week.ratio / maxRatio) * 40;
            return (
              <g key={week.label}>
                <rect
                  x={x}
                  y={56 - barHeight}
                  width="25"
                  height={barHeight}
                  rx="5"
                  fill={week.ratio >= 80 ? "#14b8a6" : "#fb7185"}
                />
                <text x={x + 12.5} y="70" textAnchor="middle">
                  {week.label}
                </text>
                <text
                  x={x + 12.5}
                  y={Math.max(9, 51 - barHeight)}
                  textAnchor="middle"
                  className="student-report-chart-value"
                >
                  {Math.round(week.ratio)}%
                </text>
              </g>
            );
          })}
        </svg>
      ) : (
        <div className="student-report-empty-chart">
          No attendance sessions recorded this month.
        </div>
      )}
    </div>
  );
}

function ReportPage({
  report,
  month,
  orientation,
}: {
  report: StudentReport;
  month: string;
  orientation: Orientation;
}) {
  const { student, attendance, fees, timetable, leaves, complaints } = report;
  const timetableByDay = new Map<
    string,
    StudentReport["timetable"]
  >();
  for (const entry of timetable) {
    const entries = timetableByDay.get(entry.day_name) || [];
    entries.push(entry);
    timetableByDay.set(entry.day_name, entries);
  }

  const attendanceSummary = attendance.summary;
  const attendanceDetail =
    attendanceSummary.total_days > 0
      ? `${attendanceSummary.present + attendanceSummary.late} of ${attendanceSummary.total_days} school days`
      : "No sessions recorded";
  const punctualityDetail =
    attendanceSummary.present + attendanceSummary.late > 0
      ? `${attendanceSummary.present} on time · ${attendanceSummary.late} late`
      : "No arrival records";
  const feeDetail =
    fees.total_invoiced > 0
      ? `${money(fees.paid_in_month)} paid of ${money(fees.total_invoiced)} billed`
      : fees.paid_in_month > 0
        ? `${money(fees.paid_in_month)} received this month`
        : "No fee record this month";

  return (
    <article
      className="student-report-page"
      data-orientation={orientation}
      aria-label={`Student report for ${student.full_name}`}
    >
      <Image
        src="/logo.png"
        alt=""
        aria-hidden="true"
        width={360}
        height={278}
        unoptimized
        className="student-report-watermark"
      />
      <div className="student-report-content">
        <header className="student-report-header">
          <Image
            src="/logo.png"
            alt="School logo"
            width={68}
            height={52}
            unoptimized
            className="student-report-school-logo"
          />
          <div className="student-report-school-name">
            <h1>The Creative schooling System®</h1>
            <p>Baldia Town Campus</p>
            <p>A Project of RHB Group</p>
          </div>
          <div className="student-report-title">
            <span>STUDENT REPORT</span>
            <strong>{monthLabel(month)}</strong>
          </div>
        </header>

        <section className="student-report-profile">
          <div className="student-report-photo-group">
            <div>
              <ProfilePhoto src={student.photo_url} label="Student photo" />
              <span>STUDENT</span>
            </div>
            <div>
              <ProfilePhoto
                src={student.parent_photo_url}
                label="Father or parent photo"
              />
              <span>PARENT</span>
            </div>
          </div>
          <div className="student-report-profile-details">
            <div className="student-report-profile-title">
              <div>
                <p className="student-report-kicker">STUDENT PROFILE SUMMARY</p>
                <h2>{student.full_name}</h2>
              </div>
              <span className="student-report-admission-pill">
                {student.admission_number || "No ID"}
              </span>
            </div>
            <div className="student-report-profile-grid">
              <p><b>Class:</b> {student.class_name || "—"}{student.section_name ? ` · ${student.section_name}` : ""}</p>
              <p><b>Roll:</b> {student.roll_number || "—"}</p>
              <p><b>Parent:</b> {student.parent_name}</p>
              <p><b>Phone:</b> {student.parent_phone || "—"}</p>
              <p><b>Gender:</b> {student.gender || "—"}</p>
              <p><b>Birth:</b> {dateLabel(student.date_of_birth)}</p>
              <p><b>Blood:</b> {student.blood_group || "—"}</p>
              <p><b>Family:</b> {student.family_code || "—"}</p>
              <p><b>Admitted:</b> {dateLabel(student.admission_date)}</p>
              <p><b>Religion:</b> {student.religion || "—"}</p>
              <p><b>Parent email:</b> {student.parent_email || "—"}</p>
              <p><b>Address:</b> {shortText(student.address, 38)}</p>
            </div>
          </div>
        </section>

        <section className="student-report-ratios">
          <RatioCard
            label="Attendance Ratio"
            value={attendance.attendance_ratio}
            detail={attendanceDetail}
            color="blue"
          />
          <RatioCard
            label="Punctuality Ratio"
            value={attendance.punctuality_ratio}
            detail={punctualityDetail}
            color="teal"
          />
          <RatioCard
            label="Fee Payment Ratio"
            value={fees.payment_ratio}
            detail={feeDetail}
            color="coral"
          />
        </section>

        <section className="student-report-attendance-section">
          <div className="student-report-section-heading">
            <div>
              <p className="student-report-kicker">MONTHLY ATTENDANCE</p>
              <h3>Daily arrival and departure</h3>
            </div>
            <div className="student-report-attendance-counts">
              <span className="student-report-count-present">P {attendanceSummary.present}</span>
              <span className="student-report-count-late">L {attendanceSummary.late}</span>
              <span className="student-report-count-absent">A {attendanceSummary.absent}</span>
              <span className="student-report-count-leave">LV {attendanceSummary.leave}</span>
            </div>
          </div>
          <div className="student-report-attendance-layout">
            <div className="student-report-attendance-days">
              {attendance.days.length ? (
                attendance.days.map((day) => (
                  <div className="student-report-attendance-day" key={day.date}>
                    <b>{dateLabel(day.date, true)}</b>
                    <span className={statusClass(day.status)}>
                      {attendanceCode(day.status)}
                    </span>
                    <span className="student-report-time">
                      {timeLabel(day.check_in_time)} / {timeLabel(day.check_out_time)}
                    </span>
                  </div>
                ))
              ) : (
                <p className="student-report-empty">
                  No attendance records for this month.
                </p>
              )}
            </div>
            <AttendanceChart trend={attendance.weekly_trend} />
          </div>
          <p className="student-report-attendance-legend">
            In / Out times are shown in Pakistan Standard Time · NM = session not marked
          </p>
        </section>

        <section className="student-report-two-column">
          <div className="student-report-panel student-report-fee-panel">
            <div className="student-report-section-heading">
              <div>
                <p className="student-report-kicker">MONTHLY FEE RECORD</p>
                <h3>Payments & challans</h3>
              </div>
              <strong className="student-report-paid-total">
                {money(fees.paid_in_month)}
              </strong>
            </div>
            {fees.invoices.length ? (
              <div className="student-report-fee-list">
                {fees.invoices.slice(0, 3).map((invoice) => (
                  <div className="student-report-fee-row" key={invoice.id}>
                    <div>
                      <b>{invoice.invoice_number || "Fee challan"}</b>
                      <span>
                        {invoice.category_name}
                        {invoice.billing_period ? ` · ${invoice.billing_period}` : ""}
                        {invoice.due_date ? ` · Due ${dateLabel(invoice.due_date)}` : ""}
                      </span>
                    </div>
                    <div className="student-report-fee-numbers">
                      <span>Paid {money(invoice.paid_in_month)}</span>
                      <span>Balance {money(invoice.balance_due)}</span>
                      <span className={statusClass(invoice.status || "")}>
                        {statusName(invoice.status)}
                      </span>
                    </div>
                  </div>
                ))}
                {fees.invoices.length > 3 && (
                  <p className="student-report-more-records">
                    +{fees.invoices.length - 3} more monthly challans
                  </p>
                )}
              </div>
            ) : fees.payments.length ? (
              <div className="student-report-fee-list">
                {fees.payments.slice(0, 4).map((payment) => (
                  <div className="student-report-fee-row" key={payment.id}>
                    <div>
                      <b>{payment.receipt_number || "Payment receipt"}</b>
                      <span>
                        {dateLabel(payment.payment_date)} · {payment.payment_method || "Payment"}
                      </span>
                    </div>
                    <strong>{money(payment.amount_paid)}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <p className="student-report-empty">No fee payments or challans recorded.</p>
            )}
            {fees.payments.length > 0 && (
              <p className="student-report-receipt-line">
                Receipts this month:{" "}
                {fees.payments.slice(0, 3).map((payment, index) => (
                  <span key={payment.id}>
                    {index ? " · " : ""}
                    {payment.receipt_number || "Receipt"} {money(payment.amount_paid)}
                  </span>
                ))}
                {fees.payments.length > 3 ? ` · +${fees.payments.length - 3} more` : ""}
              </p>
            )}
          </div>

          <div className="student-report-panel">
            <div className="student-report-section-heading">
              <div>
                <p className="student-report-kicker">CLASS TIMETABLE</p>
                <h3>Weekly schedule</h3>
              </div>
            </div>
            {timetable.length ? (
              <div className="student-report-timetable">
                {[...timetableByDay.entries()]
                  .sort(([first], [second]) => {
                    const firstOrder = timetable.find((item) => item.day_name === first)?.day_order || 0;
                    const secondOrder = timetable.find((item) => item.day_name === second)?.day_order || 0;
                    return firstOrder - secondOrder;
                  })
                  .map(([day, entries]) => (
                    <div className="student-report-timetable-day" key={day}>
                      <b>{day}</b>
                      <span>
                        {entries
                          .filter((entry) => !entry.is_break)
                          .map((entry) => (
                            `${entry.period_name} ${entry.start_time.slice(0, 5)} ${entry.subject_name}${entry.teacher_name ? ` (${entry.teacher_name})` : ""}`
                          ))
                          .join(" · ") || "No classes"}
                      </span>
                    </div>
                  ))}
              </div>
            ) : (
              <p className="student-report-empty">No timetable entries found.</p>
            )}
          </div>
        </section>

        <section className="student-report-two-column student-report-records">
          <div className="student-report-panel student-report-leave-panel">
            <div className="student-report-section-heading">
              <div>
                <p className="student-report-kicker">LEAVE RECORD</p>
                <h3>Recent applications</h3>
              </div>
              <span className="student-report-record-count">{leaves.length}</span>
            </div>
            {leaves.length ? (
              <div className="student-report-record-list">
                {leaves.slice(0, 3).map((leave) => (
                  <div className="student-report-record-row" key={leave.id}>
                    <b>{leave.leave_type || "Leave"} · {statusName(leave.leave_status)}</b>
                    <span>
                      {dateLabel(leave.start_date)} – {dateLabel(leave.end_date)}
                      {leave.admin_remarks ? ` · ${shortText(leave.admin_remarks, 48)}` : ""}
                    </span>
                  </div>
                ))}
                {leaves.length > 3 && (
                  <p className="student-report-more-records">
                    +{leaves.length - 3} earlier leave records
                  </p>
                )}
              </div>
            ) : (
              <p className="student-report-empty">No linked leave applications.</p>
            )}
          </div>

          <div className="student-report-panel student-report-complaint-panel">
            <div className="student-report-section-heading">
              <div>
                <p className="student-report-kicker">PARENT COMPLAINTS</p>
                <h3>Concerns & school replies</h3>
              </div>
              <span className="student-report-record-count">{complaints.length}</span>
            </div>
            {complaints.length ? (
              <div className="student-report-record-list">
                {complaints.slice(0, 3).map((complaint) => (
                  <div className="student-report-record-row" key={complaint.id}>
                    <b>
                      {complaint.category || "General"} · {shortText(complaint.subject, 52)}
                      <span className={statusClass(complaint.status || "")}>
                        {statusName(complaint.status)}
                      </span>
                    </b>
                    <span>{shortText(complaint.admin_reply || complaint.message, 78)}</span>
                  </div>
                ))}
                {complaints.length > 3 && (
                  <p className="student-report-more-records">
                    +{complaints.length - 3} earlier complaints
                  </p>
                )}
              </div>
            ) : (
              <p className="student-report-empty">No linked parent complaints.</p>
            )}
          </div>
        </section>

        <footer className="student-report-footer">
          <span>
            {student.full_name} · {student.admission_number || student.id}
          </span>
          <span>Confidential student record · {monthLabel(month)}</span>
        </footer>
      </div>
    </article>
  );
}

export default function StudentReportWorkspace() {
  const [roster, setRoster] = useState<RosterStudent[]>([]);
  const [classOptions, setClassOptions] = useState<ClassOption[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const [month, setMonth] = useState(currentMonth);
  const [orientation, setOrientation] = useState<Orientation>("portrait");
  const [reports, setReports] = useState<StudentReport[]>([]);
  const [rosterLoading, setRosterLoading] = useState(true);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [autoPrint, setAutoPrint] = useState(false);
  const [error, setError] = useState("");
  const reportPreviewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/student-report?mode=students", {
      cache: "no-store",
      credentials: "same-origin",
      headers: { Accept: "application/json" },
    })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(payload.error || "Unable to load students.");
        }
        return payload;
      })
      .then((payload) => {
        if (!active) return;
        setRoster(Array.isArray(payload.students) ? payload.students : []);
        setClassOptions(Array.isArray(payload.classes) ? payload.classes : []);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load students.",
        );
      })
      .finally(() => {
        if (active) setRosterLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!autoPrint || reports.length === 0) return;
    const timer = window.setTimeout(() => {
      window.print();
      setAutoPrint(false);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [autoPrint, reports]);

  const filteredStudents = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    return roster.filter((student) => {
      const classKey = `${student.class_id}:${student.section_id || ""}`;
      if (classFilter !== "all" && classKey !== classFilter) return false;
      if (!term) return true;
      return [
        student.full_name,
        student.admission_number,
        student.roll_number,
        student.class_name,
        student.section_name,
        student.family_id,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase().includes(term));
    });
  }, [classFilter, roster, search]);

  const allFilteredSelected =
    filteredStudents.length > 0 &&
    filteredStudents.every((student) => selectedIds.includes(student.id));

  const loadReports = useCallback(
    async (studentIds: string[], printAfterLoad: boolean) => {
      const ids = [...new Set(studentIds)];
      if (!ids.length) return;

      setError("");
      setReports([]);
      setAutoPrint(false);
      setReportsLoading(true);

      try {
        const loadedReports: StudentReport[] = [];
        for (let offset = 0; offset < ids.length; offset += 25) {
          const batch = ids.slice(offset, offset + 25);
          const query = new URLSearchParams({
            mode: "reports",
            month,
            studentIds: batch.join(","),
          });
          const response = await fetch(`/api/student-report?${query}`, {
            cache: "no-store",
            credentials: "same-origin",
            headers: { Accept: "application/json" },
          });
          const payload = await response.json().catch(() => ({}));
          if (!response.ok) {
            throw new Error(payload.error || "Unable to load student reports.");
          }
          if (Array.isArray(payload.reports)) {
            loadedReports.push(...payload.reports);
          }
        }

        setReports(loadedReports);
        setAutoPrint(printAfterLoad);
        if (!printAfterLoad) {
          window.setTimeout(
            () => reportPreviewRef.current?.scrollIntoView({ behavior: "smooth" }),
            0,
          );
        }
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load student reports.",
        );
      } finally {
        setReportsLoading(false);
      }
    },
    [month],
  );

  const toggleStudent = (studentId: string) => {
    setSelectedIds((current) =>
      current.includes(studentId)
        ? current.filter((id) => id !== studentId)
        : [...current, studentId],
    );
  };

  const toggleAllFiltered = () => {
    const filteredIds = new Set(filteredStudents.map((student) => student.id));
    setSelectedIds((current) =>
      allFilteredSelected
        ? current.filter((id) => !filteredIds.has(id))
        : [...new Set([...current, ...filteredIds])],
    );
  };

  const handleMonthChange = (value: string) => {
    setMonth(value);
    setReports([]);
    setAutoPrint(false);
  };

  const clearSelection = () => {
    setSelectedIds([]);
    setReports([]);
    setAutoPrint(false);
  };

  return (
    <main className="student-report-print-root min-h-screen bg-[#eef3fb] px-4 py-6 sm:px-7">
      <style>{`@page { size: A4 ${orientation}; margin: 0; }`}</style>

      <div className="student-report-no-print mx-auto mb-6 max-w-7xl">
        <header className="student-report-control-header">
          <div className="flex items-start gap-4">
            <div className="student-report-header-icon">
              <FileText size={25} />
            </div>
            <div>
              <p className="text-xs font-black uppercase tracking-[0.22em] text-amber-300">
                TCSS RHB · Academic records
              </p>
              <h1 className="mt-1 text-2xl font-black sm:text-3xl">
                Student Report
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-blue-100">
                Build a colorful monthly student profile with attendance,
                payments, timetable, leave, and parent feedback.
              </p>
            </div>
          </div>
          <div className="student-report-orientation">
            <span>Print orientation</span>
            <div role="group" aria-label="Print orientation">
              {(["portrait", "landscape"] as const).map((value) => (
                <button
                  className={orientation === value ? "is-selected" : ""}
                  key={value}
                  onClick={() => setOrientation(value)}
                  type="button"
                >
                  {value === "portrait" ? "Portrait" : "Landscape"}
                </button>
              ))}
            </div>
          </div>
        </header>

        <section className="student-report-selector">
          <div className="student-report-filter-grid">
            <label>
              <span>Search students</span>
              <div className="student-report-input-wrap">
                <Search size={17} />
                <input
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Name, student ID, roll, class or section"
                  type="search"
                  value={search}
                />
              </div>
            </label>
            <label>
              <span>Class / Section</span>
              <div className="student-report-select-wrap">
                <select
                  onChange={(event) => setClassFilter(event.target.value)}
                  value={classFilter}
                >
                  <option value="all">All classes and sections</option>
                  {classOptions.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={17} />
              </div>
            </label>
            <label>
              <span>Report month</span>
              <div className="student-report-input-wrap">
                <CalendarDays size={17} />
                <input
                  onChange={(event) => handleMonthChange(event.target.value)}
                  type="month"
                  value={month}
                />
              </div>
            </label>
          </div>

          <div className="student-report-selection-heading">
            <div>
              <h2>
                Student selection
                <span>{filteredStudents.length} found</span>
              </h2>
              <p>
                Search matches student name, admission ID, roll number, class,
                section, and family code.
              </p>
            </div>
            <label className="student-report-select-all">
              <input
                checked={allFilteredSelected}
                onChange={toggleAllFiltered}
                type="checkbox"
              />
              Select all filtered
            </label>
          </div>

          {error && (
            <div className="student-report-error" role="alert">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {rosterLoading ? (
            <div className="student-report-loading">
              <LoaderCircle className="animate-spin" size={22} />
              Loading active students…
            </div>
          ) : filteredStudents.length ? (
            <div className="student-report-student-list">
              {filteredStudents.map((student) => {
                const checked = selectedIds.includes(student.id);
                return (
                  <div
                    className={`student-report-student-row ${checked ? "is-selected" : ""}`}
                    key={student.id}
                  >
                    <label className="student-report-student-check">
                      <input
                        checked={checked}
                        onChange={() => toggleStudent(student.id)}
                        type="checkbox"
                      />
                      <span className="student-report-check-icon">
                        {checked && <Check size={13} />}
                      </span>
                      <span className="min-w-0">
                        <strong>{student.full_name}</strong>
                        <small>
                          ID {student.admission_number || "—"} · Roll{" "}
                          {student.roll_number || "—"} · {student.class_name}
                          {student.section_name ? ` / ${student.section_name}` : ""}
                        </small>
                      </span>
                    </label>
                    <button
                      className="student-report-single-print"
                      disabled={reportsLoading}
                      onClick={() => void loadReports([student.id], true)}
                      type="button"
                    >
                      <Printer size={15} />
                      Print
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="student-report-empty-state">
              <Users size={25} />
              <p>
                {roster.length
                  ? "No students match these filters."
                  : "No active students are enrolled in the active academic session."}
              </p>
            </div>
          )}

          <div className="student-report-action-bar">
            <div className="student-report-selected-count">
              <Users size={17} />
              <strong>{selectedIds.length}</strong> selected
              {selectedIds.length > 0 && (
                <button onClick={clearSelection} type="button">
                  <X size={14} /> Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                className="student-report-preview-button"
                disabled={!selectedIds.length || reportsLoading}
                onClick={() => void loadReports(selectedIds, false)}
                type="button"
              >
                {reportsLoading ? (
                  <LoaderCircle className="animate-spin" size={17} />
                ) : (
                  <FileText size={17} />
                )}
                Preview selected
              </button>
              <button
                className="student-report-batch-button"
                disabled={!selectedIds.length || reportsLoading}
                onClick={() => void loadReports(selectedIds, true)}
                type="button"
              >
                <Printer size={17} />
                Print selected ({selectedIds.length})
              </button>
              <button
                className="student-report-all-button"
                disabled={!filteredStudents.length || reportsLoading}
                onClick={() =>
                  void loadReports(
                    filteredStudents.map((student) => student.id),
                    true,
                  )
                }
                type="button"
              >
                <Printer size={17} />
                Print all filtered ({filteredStudents.length})
              </button>
            </div>
          </div>
          <p className="student-report-print-hint">
            Each selected student prints on a separate A4 page. Use your print
            dialog&apos;s “Background graphics” option for the full color palette.
          </p>
        </section>
      </div>

      <div
        className="student-report-preview-list mx-auto"
        ref={reportPreviewRef}
      >
        {reportsLoading && (
          <div className="student-report-no-print student-report-loading student-report-preview-loading">
            <LoaderCircle className="animate-spin" size={22} />
            Preparing {selectedIds.length || 1} report
            {selectedIds.length === 1 ? "" : "s"} for {monthLabel(month)}…
          </div>
        )}
        {reports.map((report) => (
          <ReportPage
            key={`${report.student.id}:${month}`}
            month={month}
            orientation={orientation}
            report={report}
          />
        ))}
      </div>
    </main>
  );
}
