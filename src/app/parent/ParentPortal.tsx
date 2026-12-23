"use client";

import {
  AlertCircle,
  ArrowUpRight,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CalendarRange,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Eye,
  EyeOff,
  FileText,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Printer,
  ReceiptText,
  UserRound,
  Users,
  Wallet,
  X,
  Bell,
  type LucideIcon,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import ParentLeavePanel from "./ParentLeavePanel";

type Child = {
  id: string;
  admission_number: string;
  first_name: string;
  last_name: string;
  photo_url: string | null;
  student_status: string;
  gender?: string | null;
  date_of_birth?: string | null;
  religion?: string | null;
  blood_group?: string | null;
  admission_date?: string | null;
  address?: string | null;
};

type ParentPortal = {
  profile: {
    id: string;
    full_name: string | null;
    email: string | null;
    profile_photo_url: string | null;
  };
  parent: {
    father_name: string | null;
    mother_name: string | null;
    primary_phone: string;
    secondary_phone: string | null;
    email: string | null;
    address: string | null;
    occupation: string | null;
  };
  children: Child[];
};

type Row = Record<string, unknown>;

type Notification = {
  id: string;
  title: string;
  message: string;
  created_at: string;
  read_at: string | null;
};

const navigation = [
  { id: "overview", label: "Dashboard", icon: LayoutDashboard },
  { id: "children", label: "Linked Children", icon: Users },
  { id: "profile", label: "Child Profile", icon: UserRound },
  { id: "attendance", label: "Attendance History", icon: CalendarCheck },
  { id: "homework", label: "Homework", icon: BookOpen },
  { id: "diary", label: "Daily Diary", icon: ClipboardList },
  { id: "timetable", label: "Timetable", icon: CalendarDays },
  { id: "examinations", label: "Examination Schedule", icon: CalendarRange },
  { id: "results", label: "Published Results", icon: GraduationCap },
  { id: "fees", label: "Fee Details & History", icon: Wallet },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "parent-profile", label: "Parent Profile", icon: UserRound },
  {
    id: "leave",
    label: "Leave Management",
    icon: CalendarDays,
  },
] as const;

function objectValue(value: unknown): Row {
  return typeof value === "object" && value !== null
    ? (value as Row)
    : {};
}

function arrayValue(value: unknown): Row[] {
  return Array.isArray(value) ? value.map(objectValue) : [];
}

function text(value: unknown, fallback = "—") {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return typeof value === "string" && value.trim()
    ? value
    : fallback;
}

function date(value: unknown) {
  if (typeof value !== "string" || !value) return "—";

  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const [, year, month, day] = dateOnly;
    return `${day} ${new Intl.DateTimeFormat(undefined, { month: "short" }).format(
      new Date(Date.UTC(Number(year), Number(month) - 1, 1))
    )} ${year}`;
  }

  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime())
    ? value
    : parsed.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
}

function localDateOnly() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function currency(value: unknown) {
  const amount = Number(value);

  return Number.isFinite(amount)
    ? new Intl.NumberFormat("en-PK", {
        style: "currency",
        currency: "PKR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(amount)
    : "—";
}

function studentInitials(name: string) {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "ST"
  );
}

function monthLabel(value: string) {
  const [year, month] = value.split("-").map(Number);

  if (!year || !month || month > 12) return value;

  return new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });
}

function shiftMonth(value: string, delta: number) {
  const [year, month] = value.split("-").map(Number);
  const next = new Date(year, month - 1 + delta, 1);

  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}`;
}

function Panel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-slate-200/80 bg-white shadow-sm transition-shadow hover:shadow-md ${className}`}
    >
      {children}
    </section>
  );
}

function SectionHeading({
  icon: Icon,
  title,
  description,
  right,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#061D42]">
          <Icon size={20} />
        </span>
        <div className="min-w-0">
          <h3 className="font-extrabold text-[#061D42]">{title}</h3>
          {description && (
            <p className="mt-1 text-xs leading-5 text-slate-500">
              {description}
            </p>
          )}
        </div>
      </div>
      {right}
    </div>
  );
}

function Metric({
  label,
  value,
  detail,
  icon: Icon,
  variant = "navy",
}: {
  label: string;
  value: string;
  detail?: string;
  icon?: LucideIcon;
  variant?: "navy" | "green" | "amber";
}) {
  const colors = {
    navy: {
      icon: "bg-blue-50 text-[#061D42]",
      line: "bg-[#061D42]",
    },
    green: {
      icon: "bg-emerald-50 text-emerald-700",
      line: "bg-emerald-500",
    },
    amber: {
      icon: "bg-amber-50 text-amber-700",
      line: "bg-[#FFA928]",
    },
  };

  return (
    <article className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className={`absolute inset-x-0 top-0 h-1 ${colors[variant].line}`} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            {label}
          </p>
          <p className="mt-2 break-words text-xl font-extrabold tracking-tight text-[#061D42] sm:text-2xl">
            {value}
          </p>
          {detail && (
            <p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p>
          )}
        </div>
        {Icon && (
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${colors[variant].icon}`}
          >
            <Icon size={19} />
          </span>
        )}
      </div>
    </article>
  );
}

function ItemCard({
  title,
  subtitle,
  detail,
  status,
}: {
  title: string;
  subtitle?: string;
  detail?: string;
  status?: string;
}) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-4 transition-all hover:border-amber-200 hover:shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="font-bold text-[#061D42]">{title}</h3>
          {subtitle && (
            <p className="mt-1 text-xs text-slate-500">{subtitle}</p>
          )}
          {detail && (
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">
              {detail}
            </p>
          )}
        </div>
        {status && (
          <span className="shrink-0 rounded-full bg-blue-50 px-3 py-1 text-xs font-bold capitalize text-blue-800">
            {status.replaceAll("_", " ")}
          </span>
        )}
      </div>
    </article>
  );
}

function EmptyState({ text: message }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-5 py-9 text-center">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-50 text-slate-300">
        <ClipboardList size={25} />
      </span>
      <p className="mt-3 text-sm font-semibold text-slate-500">{message}</p>
    </div>
  );
}

function FeeStatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase().replaceAll(" ", "_");

  let style = "border-slate-200 bg-slate-50 text-slate-700";
  let label = status.replaceAll("_", " ");

  if (["paid", "completed", "success", "successful"].includes(normalized)) {
    style = "border-emerald-200 bg-emerald-50 text-emerald-800";
    label = "Paid";
  } else if (
    ["partial", "partially_paid", "partially"].includes(normalized)
  ) {
    style = "border-amber-200 bg-amber-50 text-amber-800";
    label = "Partially Paid";
  } else if (["overdue", "late"].includes(normalized)) {
    style = "border-red-200 bg-red-50 text-red-800";
    label = "Overdue";
  } else if (["unpaid", "pending", "due"].includes(normalized)) {
    style = "border-orange-200 bg-orange-50 text-orange-800";
    label = "Unpaid";
  } else if (["cancelled", "canceled", "void"].includes(normalized)) {
    style = "border-slate-200 bg-slate-100 text-slate-600";
    label = "Cancelled";
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${style}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {label}
    </span>
  );
}

function StudentAvatar({
  photoUrl,
  name,
  className,
}: {
  photoUrl: string | null;
  name: string;
  className: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [loadedUrl, setLoadedUrl] = useState<string | null>(null);

  const failed = !photoUrl || failedUrl === photoUrl;
  const imageLoading = Boolean(photoUrl) && loadedUrl !== photoUrl && !failed;

  return (
    <div
      role="img"
      aria-label={`${name || "Student"} photo`}
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#E8EEF7] font-bold text-[#061D42] ${className}`}
    >
      {(!photoUrl || failed) && <span>{studentInitials(name)}</span>}
      {photoUrl && !failed && (
        <>
          {imageLoading && (
            <span className="absolute inset-0 animate-pulse bg-slate-200" />
          )}
          <Image
            src={photoUrl}
            fill
            unoptimized
            alt=""
            loading="lazy"
            decoding="async"
            sizes="80px"
            onLoad={() => setLoadedUrl(photoUrl)}
            onError={() => setFailedUrl(photoUrl)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity ${
              imageLoading ? "opacity-0" : "opacity-100"
            }`}
          />
        </>
      )}
    </div>
  );
}

function StudentCard({
  child,
  onSelect,
}: {
  child: Child;
  onSelect: () => void;
}) {
  const name = [child.first_name, child.last_name].filter(Boolean).join(" ");
  const status = text(child.student_status, "Status unavailable");

  return (
    <article className="group flex min-w-0 items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-amber-200 hover:shadow-md">
      <StudentAvatar
        photoUrl={child.photo_url}
        name={name}
        className="h-16 w-16 text-lg"
      />
      <div className="min-w-0 flex-1">
        <h4 className="truncate font-extrabold text-[#061D42]">
          {name || "Student"}
        </h4>
        <p className="mt-1 truncate text-xs text-slate-500">
          Admission No. {text(child.admission_number)}
        </p>
        <span
          className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold capitalize ${
            status.toLowerCase() === "active"
              ? "bg-emerald-50 text-emerald-800"
              : "bg-slate-100 text-slate-700"
          }`}
        >
          {status.replaceAll("_", " ")}
        </span>
      </div>
      <button
        onClick={onSelect}
        aria-label={`View ${name || "student"} profile`}
        className="flex shrink-0 items-center gap-1 rounded-lg bg-slate-50 px-3 py-2 text-xs font-bold text-[#061D42] transition-colors hover:bg-amber-100"
      >
        <span className="hidden sm:inline">Profile</span>
        <ArrowUpRight size={16} />
      </button>
    </article>
  );
}

function QuickAction({
  icon: Icon,
  label,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className="flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-left text-sm font-semibold text-[#061D42] transition-all hover:border-amber-300 hover:bg-amber-50"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-[#A65B00]">
        <Icon size={18} />
      </span>
      <span>{label}</span>
    </button>
  );
}

function attendanceStatusColor(status: string) {
  switch (status.toLowerCase()) {
    case "present":
      return "bg-emerald-100 text-emerald-800";
    case "absent":
      return "bg-red-100 text-red-800";
    case "late":
      return "bg-amber-100 text-amber-900";
    case "leave":
      return "bg-blue-100 text-blue-800";
    default:
      return "bg-slate-100 text-slate-700";
  }
}

function AttendanceCalendar({
  month,
  records,
  selectedDate,
  onSelectDate,
  onMonthChange,
  showNavigation = true,
}: {
  month: string;
  records: Row[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onMonthChange: (month: string) => void;
  showNavigation?: boolean;
}) {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;

  if (!year || monthIndex < 0 || monthIndex > 11) return null;

  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const recordsByDate = new Map<string, Row[]>();

  for (const record of records) {
    if (typeof record.attendance_date !== "string") continue;

    const dateValue = record.attendance_date;

    recordsByDate.set(dateValue, [
      ...(recordsByDate.get(dateValue) || []),
      record,
    ]);
  }

  const availableStatuses = [
    ...new Set(
      records
        .map((record) => record.attendance_status)
        .filter(
          (status): status is string =>
            typeof status === "string" && status.trim().length > 0
        )
    ),
  ];

  const selectedRecords = recordsByDate.get(selectedDate) || [];
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return (
    <Panel className="p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-[#061D42]">
            Attendance Calendar
          </h3>
          <p className="mt-1 text-xs text-slate-500">{monthLabel(month)}</p>
        </div>

        {showNavigation && (
          <div className="flex items-center gap-1">
            <button
              aria-label="Previous attendance month"
              onClick={() => onMonthChange(shiftMonth(month, -1))}
              className="rounded-lg p-2 text-[#061D42] hover:bg-slate-100"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              aria-label="Next attendance month"
              onClick={() => onMonthChange(shiftMonth(month, 1))}
              className="rounded-lg p-2 text-[#061D42] hover:bg-slate-100"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {weekdays.map((weekday) => (
          <div
            key={weekday}
            className="py-2 font-bold text-slate-400"
          >
            {weekday}
          </div>
        ))}

        {Array.from({ length: firstWeekday }, (_, index) => (
          <div key={`empty-${index}`} aria-hidden="true" />
        ))}

        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = index + 1;
          const dateValue = `${month}-${String(day).padStart(2, "0")}`;
          const dayRecords = recordsByDate.get(dateValue) || [];
          const statusValues = [
            ...new Set(
              dayRecords.map((record) =>
                text(record.attendance_status, "Recorded")
              )
            ),
          ];
          const status = statusValues[0];

          return (
            <button
              key={day}
              type="button"
              aria-pressed={selectedDate === dateValue}
              aria-label={`${monthLabel(month)} ${day}${
                statusValues.length ? `, ${statusValues.join(", ")}` : ", no record"
              }`}
              onClick={() => onSelectDate(dateValue)}
              className={`min-h-12 rounded-lg p-1.5 text-center transition-all sm:min-h-14 sm:p-2 ${
                selectedDate === dateValue
                  ? "ring-2 ring-[#061D42] ring-offset-1"
                  : ""
              } ${
                status
                  ? attendanceStatusColor(status)
                  : "bg-slate-50 text-slate-400 hover:bg-slate-100"
              }`}
            >
              <span className="block font-bold">{day}</span>
              {status && (
                <span className="mt-1 block truncate text-[9px] capitalize sm:text-[10px]">
                  {status.replaceAll("_", " ")}
                  {dayRecords.length > 1 ? ` +${dayRecords.length - 1}` : ""}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-slate-100 pt-3">
        {availableStatuses.length ? (
          availableStatuses.map((status) => (
            <span
              key={status}
              className="inline-flex items-center gap-2 text-xs capitalize text-slate-600"
            >
              <span
                className={`h-2.5 w-2.5 rounded-full ${
                  attendanceStatusColor(status).split(" ")[0]
                }`}
              />
              {status.replaceAll("_", " ")}
            </span>
          ))
        ) : (
          <p className="text-xs text-slate-500">
            No attendance records for this month.
          </p>
        )}
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 p-3">
        <h4 className="text-sm font-bold text-[#061D42]">
          {selectedDate ? date(selectedDate) : "Selected date"}
        </h4>

        {selectedRecords.length ? (
          <div className="mt-2 space-y-2">
            {selectedRecords.map((record, index) => (
              <div
                key={text(record.id, String(index))}
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <span className="font-semibold capitalize text-slate-700">
                  {text(record.attendance_status, "Recorded").replaceAll(
                    "_",
                    " "
                  )}
                </span>
                <span className="text-xs text-slate-500">
                  {text(record.remarks, "No remarks")}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-1 text-sm text-slate-500">
            No attendance record was recorded for this date.
          </p>
        )}
      </div>
    </Panel>
  );
}

function DiaryCalendar({
  month,
  records,
  selectedDate,
  onSelectDate,
  onMonthChange,
}: {
  month: string;
  records: Row[];
  selectedDate: string;
  onSelectDate: (date: string) => void;
  onMonthChange: (month: string) => void;
}) {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;

  if (!year || monthIndex < 0 || monthIndex > 11) return null;

  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const entryDates = new Set(
    records
      .map((record) => record.diary_date)
      .filter(
        (value): value is string =>
          typeof value === "string" && value.startsWith(`${month}-`)
      )
  );

  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  return (
    <Panel className="p-4 sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="font-extrabold text-[#061D42]">
          {monthLabel(month)}
        </h3>

        <div className="flex items-center gap-1">
          <button
            aria-label="Previous diary month"
            onClick={() => onMonthChange(shiftMonth(month, -1))}
            className="rounded-lg p-2 text-[#061D42] hover:bg-slate-100"
          >
            <ChevronLeft size={18} />
          </button>
          <button
            aria-label="Next diary month"
            onClick={() => onMonthChange(shiftMonth(month, 1))}
            className="rounded-lg p-2 text-[#061D42] hover:bg-slate-100"
          >
            <ChevronRight size={18} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {weekdays.map((weekday) => (
          <div
            key={weekday}
            className="py-2 font-bold text-slate-400"
          >
            {weekday}
          </div>
        ))}

        {Array.from({ length: firstWeekday }, (_, index) => (
          <div key={`empty-${index}`} aria-hidden="true" />
        ))}

        {Array.from({ length: daysInMonth }, (_, index) => {
          const day = index + 1;
          const dateValue = `${month}-${String(day).padStart(2, "0")}`;
          const hasEntry = entryDates.has(dateValue);

          return (
            <button
              key={day}
              type="button"
              aria-pressed={selectedDate === dateValue}
              aria-label={`${monthLabel(month)} ${day}${
                hasEntry ? ", diary entry available" : ""
              }`}
              onClick={() => onSelectDate(dateValue)}
              className={`relative min-h-11 rounded-lg p-2 font-semibold transition-colors ${
                selectedDate === dateValue
                  ? "bg-[#061D42] text-white"
                  : "text-slate-700 hover:bg-slate-100"
              }`}
            >
              {day}
              {hasEntry && (
                <span
                  className={`absolute bottom-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full ${
                    selectedDate === dateValue
                      ? "bg-[#FFA928]"
                      : "bg-[#A65B00]"
                  }`}
                />
              )}
            </button>
          );
        })}
      </div>

      <p className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
        <span className="h-2 w-2 rounded-full bg-[#A65B00]" />
        Diary entry available
      </p>
    </Panel>
  );
}

function ItemList({
  rows,
  title,
  detail,
  status,
}: {
  rows: Row[];
  title: (row: Row) => string;
  detail: (row: Row) => string;
  status?: (row: Row) => string;
}) {
  return rows.length ? (
    <div className="space-y-3">
      {rows.map((row, index) => (
        <ItemCard
          key={text(row.id, `${index}`)}
          title={title(row)}
          detail={detail(row)}
          status={status?.(row)}
        />
      ))}
    </div>
  ) : (
    <EmptyState text="No records are available yet." />
  );
}

function FeeInvoiceCard({
  row,
  index,
  expanded,
  onToggle,
}: {
  row: Row;
  index: number;
  expanded: boolean;
  onToggle: () => void;
}) {
  const feeItems = arrayValue(row.items);
  const invoiceTotal = Number(row.total_amount || 0);
  const invoicePaid = Number(row.amount_paid || 0);
  const invoiceProgress =
    invoiceTotal > 0
      ? Math.min(100, Math.max(0, (invoicePaid / invoiceTotal) * 100))
      : 0;

  const status = text(row.invoice_status, "Status unavailable");

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all hover:border-amber-200 hover:shadow-md">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#061D42]">
            <FileText size={19} />
          </span>
          <div className="min-w-0">
            <h4 className="break-all text-sm font-extrabold text-[#061D42]">
              {text(row.invoice_number, `Invoice ${index + 1}`)}
            </h4>
            <p className="mt-1 text-xs text-slate-500">
              {text(row.billing_month, "Billing period not specified")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-right">
            <p className="text-[10px] font-semibold uppercase text-slate-400">
              Invoice Amount
            </p>
            <p className="text-base font-extrabold text-[#061D42]">
              {currency(row.total_amount)}
            </p>
          </div>
          <FeeStatusBadge status={status} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5">
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
          <span className="text-slate-500">
            Due:{" "}
            <strong className="text-slate-700">{date(row.due_date)}</strong>
          </span>
          <span className="text-slate-500">
            Paid:{" "}
            <strong className="text-emerald-700">
              {currency(row.amount_paid)}
            </strong>
          </span>
          <span className="text-slate-500">
            Balance:{" "}
            <strong className="text-amber-700">
              {currency(row.outstanding_balance)}
            </strong>
          </span>
        </div>

        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="inline-flex items-center gap-2 rounded-lg border border-[#061D42]/15 bg-white px-3 py-2 text-xs font-bold text-[#061D42] transition-colors hover:border-[#FFA928] hover:bg-amber-50"
        >
          {expanded ? "Hide Details" : "View Details"}
          <ChevronDown
            size={14}
            className={`transition-transform ${expanded ? "rotate-180" : ""}`}
          />
        </button>
      </div>

      {expanded && (
        <div className="space-y-4 border-t border-slate-100 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold text-slate-500">
                Issue Date
              </p>
              <p className="mt-1 text-sm font-bold text-[#061D42]">
                {date(row.issue_date)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold text-slate-500">
                Paid Amount
              </p>
              <p className="mt-1 text-sm font-bold text-emerald-700">
                {currency(row.amount_paid)}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <p className="text-[11px] font-semibold text-slate-500">
                Remaining Balance
              </p>
              <p className="mt-1 text-sm font-bold text-amber-700">
                {currency(row.outstanding_balance)}
              </p>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-600">
                Payment Progress
              </span>
              <strong className="text-[#061D42]">
                {invoiceProgress.toFixed(1)}%
              </strong>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${invoiceProgress}%` }}
              />
            </div>
          </div>

          {feeItems.length > 0 && (
            <div>
              <h5 className="mb-2 text-sm font-bold text-[#061D42]">
                Fee Breakdown
              </h5>
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full min-w-[400px] text-left text-sm">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-3 font-bold">Description</th>
                      <th className="px-3 py-3 text-right font-bold">
                        Amount
                      </th>
                      <th className="px-3 py-3 text-right font-bold">
                        Discount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {feeItems.map((item, itemIndex) => (
                      <tr key={text(item.id, `${index}-${itemIndex}`)}>
                        <td className="px-3 py-3 font-medium text-slate-700">
                          {text(item.description, "Fee item")}
                        </td>
                        <td className="px-3 py-3 text-right text-slate-700">
                          {currency(item.amount)}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-emerald-700">
                          {currency(item.discount_amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </article>
  );
}

function ReceiptSlip({
  payment,
  childName,
  admissionNumber,
  onClose,
}: {
  payment: Row;
  childName: string;
  admissionNumber: string;
  onClose: () => void;
}) {
  const receipt = objectValue(payment.receipt);
  const allocations = arrayValue(payment.allocations);

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-slate-950/70 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="receipt-title"
    >
      <style>{`
        @media print {
          @page { size: A4; margin: 12mm; }
          body * { visibility: hidden !important; }
          #parent-fee-slip, #parent-fee-slip * { visibility: visible !important; }
          #parent-fee-slip {
            position: absolute !important;
            inset: 0 auto auto 0 !important;
            width: 100% !important;
            max-width: none !important;
            margin: 0 !important;
            border: 0 !important;
            box-shadow: none !important;
            overflow: visible !important;
          }
          .receipt-no-print { display: none !important; }
        }
      `}</style>

      <div className="my-auto w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="receipt-no-print flex items-center justify-between gap-3 bg-[#061D42] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-[#FFA928]">
              <ReceiptText size={21} />
            </span>
            <div>
              <h2 id="receipt-title" className="font-extrabold">
                Payment Receipt
              </h2>
              <p className="text-xs text-blue-100">
                The Creative Schooling System
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="rounded-lg p-2 text-white/80 transition-colors hover:bg-white/10 hover:text-white"
          >
            <X size={21} />
          </button>
        </div>

        <div id="parent-fee-slip" className="max-h-[78vh] overflow-y-auto p-5 sm:p-8">
          <div className="border-b-2 border-dashed border-slate-200 pb-5 text-center">
            <div className="flex items-center justify-center gap-3">
              <Image
                src="/logo.png"
                alt="TCSS Logo"
                width={58}
                height={58}
                className="h-14 w-14 rounded-xl object-contain"
              />
              <div className="text-left">
                <h1 className="text-lg font-black tracking-wide text-[#061D42] sm:text-xl">
                  THE CREATIVE SCHOOLING SYSTEM
                </h1>
                <p className="mt-1 text-[10px] font-bold tracking-[2px] text-[#A65B00]">
                  OFFICIAL PAYMENT RECEIPT
                </p>
              </div>
            </div>
            <div className="mt-5 inline-flex rounded-full bg-emerald-50 px-4 py-2 text-xs font-extrabold uppercase tracking-wider text-emerald-700">
              <CheckCircle2 size={14} className="mr-2" />
              Payment Recorded
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Receipt Number
              </p>
              <p className="mt-2 break-all text-sm font-extrabold text-[#061D42]">
                {text(receipt.receipt_number, "Receipt number unavailable")}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Receipt Issue Date
              </p>
              <p className="mt-2 text-sm font-extrabold text-[#061D42]">
                {date(receipt.issued_at)}
              </p>
            </div>
          </div>

          <div className="mt-6">
            <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#A65B00]">
              Student Information
            </h3>
            <div className="grid gap-3 rounded-xl border border-slate-200 p-4 sm:grid-cols-2">
              <div>
                <p className="text-[11px] text-slate-400">Student Name</p>
                <p className="mt-1 text-sm font-bold text-[#061D42]">
                  {childName}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-400">Admission Number</p>
                <p className="mt-1 text-sm font-bold text-[#061D42]">
                  {admissionNumber}
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6">
            <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#A65B00]">
              Payment Information
            </h3>
            <div className="rounded-xl border border-slate-200 p-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-[11px] text-slate-400">Payment Number</p>
                  <p className="mt-1 break-all text-sm font-bold text-[#061D42]">
                    {text(payment.payment_number, "—")}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Payment Date</p>
                  <p className="mt-1 text-sm font-bold text-[#061D42]">
                    {date(payment.payment_date)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">Payment Method</p>
                  <p className="mt-1 text-sm font-bold capitalize text-[#061D42]">
                    {text(payment.payment_method)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-400">
                    Transaction Reference
                  </p>
                  <p className="mt-1 break-all text-sm font-bold text-[#061D42]">
                    {text(payment.transaction_reference, "Not provided")}
                  </p>
                </div>
              </div>

              <div className="mt-5 rounded-xl bg-emerald-50 p-4">
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  Total Amount Received
                </p>
                <p className="mt-1 text-2xl font-black text-emerald-800">
                  {currency(payment.amount)}
                </p>
              </div>
            </div>
          </div>

          {allocations.length > 0 && (
            <div className="mt-6">
              <h3 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#A65B00]">
                Payment Allocation
              </h3>
              <div className="overflow-hidden rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500">
                    <tr>
                      <th className="px-3 py-3 font-bold">Invoice Number</th>
                      <th className="px-3 py-3 text-right font-bold">
                        Allocated Amount
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allocations.map((allocation, index) => (
                      <tr key={text(allocation.id, String(index))}>
                        <td className="break-all px-3 py-3 font-semibold text-slate-700">
                          {text(allocation.invoice_number, "Invoice")}
                        </td>
                        <td className="px-3 py-3 text-right font-bold text-[#061D42]">
                          {currency(allocation.allocated_amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {typeof payment.remarks === "string" && payment.remarks.trim() && (
            <div className="mt-5 rounded-xl bg-slate-50 p-4">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Remarks
              </p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                {payment.remarks}
              </p>
            </div>
          )}

          <div className="mt-8 border-t border-dashed border-slate-300 pt-5 text-center">
            <p className="text-xs font-bold text-[#061D42]">
              Thank you for your payment.
            </p>
            <p className="mt-1 text-[10px] text-slate-400">
              This receipt displays payment information recorded in the school
              system.
            </p>
            <p className="mt-4 text-[10px] font-extrabold tracking-wider text-[#A65B00]">
              THE CREATIVE SCHOOLING SYSTEM™
            </p>
          </div>
        </div>

        <div className="receipt-no-print flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50 p-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-100"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#0a2b5f]"
          >
            <Printer size={16} />
            Print Slip
          </button>
        </div>
      </div>
    </div>
  );
}

export default function ParentPortal() {
  const router = useRouter();

  const [portal, setPortal] = useState<ParentPortal | null>(null);
  const [selectedChildId, setSelectedChildId] = useState("");
  const [activeModule, setActiveModule] =
    useState<(typeof navigation)[number]["id"]>("overview");
  const [moduleData, setModuleData] = useState<Row | null>(null);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [notificationError, setNotificationError] = useState("");
  const [loading, setLoading] = useState(true);
  const [moduleLoading, setModuleLoading] = useState(false);
  const [error, setError] = useState("");
  const [moduleError, setModuleError] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const [attendanceMonth, setAttendanceMonth] = useState(
    localDateOnly().slice(0, 7)
  );
  const [attendanceSelectedDate, setAttendanceSelectedDate] = useState(
    localDateOnly()
  );
  const [attendanceSessionId, setAttendanceSessionId] = useState("");
  const [attendancePage, setAttendancePage] = useState(1);

  const [diaryMonth, setDiaryMonth] = useState(
    localDateOnly().slice(0, 7)
  );
  const [diarySelectedDate, setDiarySelectedDate] = useState(
    localDateOnly()
  );

  const [quickActionMessage, setQuickActionMessage] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [passwordLoading, setPasswordLoading] = useState(false);

  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(
    null
  );
  const [selectedReceiptPayment, setSelectedReceiptPayment] =
    useState<Row | null>(null);

  const activeItem = navigation.find((item) => item.id === activeModule)!;

  const selectedChild = useMemo(
    () =>
      portal?.children.find((child) => child.id === selectedChildId) || null,
    [portal, selectedChildId]
  );

  useEffect(() => {
    let active = true;

    async function loadPortal() {
      try {
        const response = await fetch("/api/parent", {
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        });

        const result = await response.json();

        if (!active) return;

        if (!response.ok) {
          setError(result.error || "Unable to verify your parent account.");
          return;
        }

        setPortal(result as ParentPortal);
        setSelectedChildId(result.children?.[0]?.id || "");
      } catch {
        if (active) {
          setError(
            "Unable to connect to the parent portal. Please try again."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadPortal();

    return () => {
      active = false;
    };
  }, []);

  const fetchNotifications = useCallback(async () => {
    const response = await fetch("/api/parent/notifications", {
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });

    const result = await response.json();

    if (!response.ok) {
      throw new Error(result.error || "Unable to load notifications.");
    }

    return result.notifications || [];
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const result = await fetchNotifications();
      setNotifications(result);
      setNotificationError("");
    } catch (cause) {
      setNotificationError(
        cause instanceof Error
          ? cause.message
          : "Unable to load notifications."
      );
      throw cause;
    }
  }, [fetchNotifications]);

  useEffect(() => {
    if (!portal) return;

    let active = true;

    void fetchNotifications().then(
      (result) => {
        if (!active) return;
        setNotifications(result);
        setNotificationError("");
      },
      (cause: unknown) => {
        if (!active) return;
        setNotificationError(
          cause instanceof Error
            ? cause.message
            : "Unable to load notifications."
        );
      }
    );

    return () => {
      active = false;
    };
  }, [fetchNotifications, portal]);

  useEffect(() => {
    let active = true;

    if (
      !selectedChildId ||
      activeModule === "parent-profile" ||
      activeModule === "children" ||
      activeModule === "notifications" ||
      activeModule === "leave"
    ) {
      return () => {
        active = false;
      };
    }

    async function loadModule() {
      setModuleLoading(true);
      setModuleError("");

      try {
        const query = new URLSearchParams({
          student_id: selectedChildId,
          module: activeModule,
        });

        if (activeModule === "attendance" || activeModule === "overview") {
          if (attendanceMonth) query.set("month", attendanceMonth);
        }

        if (activeModule === "attendance") {
          if (attendanceSessionId) {
            query.set("academic_session_id", attendanceSessionId);
          }

          query.set("page", String(attendancePage));
        }

        if (activeModule === "diary") {
          query.set("month", diaryMonth);
        }

        const response = await fetch(
          `/api/parent/data?${query.toString()}`,
          {
            credentials: "same-origin",
            cache: "no-store",
            headers: { Accept: "application/json" },
          }
        );

        const result = await response.json();

        if (!active) return;

        if (!response.ok) {
          throw new Error(
            result.error ||
              `Unable to load ${activeItem.label.toLowerCase()}.`
          );
        }

        setModuleData(objectValue(result.data));
      } catch (cause) {
        if (active) {
          setModuleError(
            cause instanceof Error
              ? cause.message
              : "Unable to load this module."
          );
        }
      } finally {
        if (active) setModuleLoading(false);
      }
    }

    void loadModule();

    return () => {
      active = false;
    };
  }, [
    activeItem.label,
    activeModule,
    attendanceMonth,
    attendancePage,
    attendanceSessionId,
    diaryMonth,
    selectedChildId,
  ]);

  async function markAsRead(id: string) {
    setModuleError("");

    try {
      const response = await fetch(
        `/api/parent/notifications/${encodeURIComponent(id)}/read`,
        {
          method: "POST",
          credentials: "same-origin",
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to update notification.");
      }

      await loadNotifications();
    } catch (cause) {
      setModuleError(
        cause instanceof Error
          ? cause.message
          : "Unable to update notification."
      );
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordError("");
    setPasswordMessage("");

    if (newPassword.length < 8) {
      setPasswordError("Use a password with at least 8 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("The password confirmation does not match.");
      return;
    }

    setPasswordLoading(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        setPasswordError(updateError.message);
        return;
      }

      setPasswordMessage("Your password was updated.");
      setNewPassword("");
      setConfirmPassword("");
    } catch {
      setPasswordError("Unable to update your password. Please try again.");
    } finally {
      setPasswordLoading(false);
    }
  }

  const changeModule = (
    moduleId: (typeof navigation)[number]["id"]
  ) => {
    setActiveModule(moduleId);
    setModuleError("");
    setExpandedInvoiceId(null);
    setSelectedReceiptPayment(null);

    if (moduleId === "notifications") {
      setModuleLoading(true);

      void loadNotifications()
        .catch((cause: unknown) => {
          setModuleError(
            cause instanceof Error
              ? cause.message
              : "Unable to load notifications."
          );
        })
        .finally(() => setModuleLoading(false));
    } else {
      setModuleLoading(
        moduleId !== "parent-profile" &&
          moduleId !== "children" &&
          moduleId !== "leave" &&
          Boolean(selectedChildId)
      );
    }

    setMobileOpen(false);
  };

  const fullName = portal?.profile.full_name || "Parent";

  const childName = selectedChild
    ? [selectedChild.first_name, selectedChild.last_name]
        .filter(Boolean)
        .join(" ")
    : "";

  const initials = fullName
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F6FA]">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-[#061D42]" />
          <p className="mt-4 text-sm font-bold text-[#061D42]">
            Verifying parent account…
          </p>
        </div>
      </div>
    );
  }

  if (error || !portal) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#F4F6FA] p-5">
        <section className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-lg">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600">
            <AlertCircle size={30} />
          </span>
          <h1 className="mt-4 text-xl font-extrabold text-[#061D42]">
            Parent Portal Unavailable
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {error || "Your parent account could not be verified."}
          </p>
          <Link
            className="mt-5 inline-flex rounded-xl bg-[#061D42] px-5 py-3 text-sm font-bold text-white hover:bg-[#0a2b5f]"
            href="/login"
          >
            Return to Sign In
          </Link>
        </section>
      </main>
    );
  }

  const verifiedPortal = portal;
  const overview = moduleData || {};
  const attendance = objectValue(overview.attendance);
  const items = arrayValue(moduleData);
  const attendanceEnrollments = arrayValue(moduleData?.enrollments);

  const attendanceSessions = [
    ...new Map(
      attendanceEnrollments.map((enrollment) => [
        enrollment.academic_session_id,
        enrollment,
      ])
    ).values(),
  ];

  const homeworkAssignments = arrayValue(moduleData?.assignments);
  const submissionStatusAvailable =
    moduleData?.submission_status_available === true;

  async function handleLogout() {
    if (loggingOut) return;

    setLoggingOut(true);
    setLogoutError("");

    try {
      const { error: signOutError } = await supabase.auth.signOut();

      if (signOutError) throw signOutError;

      router.replace("/login");
      router.refresh();
    } catch (cause) {
      console.error("Parent portal logout failed:", cause);

      setLogoutError(
        cause instanceof Error
          ? `Unable to sign out: ${cause.message}`
          : "Unable to sign out right now. Please try again."
      );

      setLoggingOut(false);
    }
  }

  function moduleContent() {
    if (activeModule === "leave") {
      return <ParentLeavePanel children={verifiedPortal.children} />;
    }

    if (activeModule === "parent-profile") {
      const parent = verifiedPortal.parent;
      const profilePhoto = verifiedPortal.profile.profile_photo_url;

      const profileFields = [
        {
          label: "Father / Guardian",
          value: text(parent.father_name),
          icon: UserRound,
        },
        {
          label: "Mother",
          value: text(parent.mother_name),
          icon: Users,
        },
        {
          label: "Primary Phone",
          value: text(parent.primary_phone),
          icon: MessageCircle,
        },
        {
          label: "Secondary Phone",
          value: text(parent.secondary_phone),
          icon: MessageCircle,
        },
        {
          label: "Email Address",
          value: text(parent.email || verifiedPortal.profile.email),
          icon: Bell,
        },
        {
          label: "Occupation",
          value: text(parent.occupation),
          icon: GraduationCap,
        },
      ];

      return (
        <div className="space-y-5">
          <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="relative overflow-hidden bg-gradient-to-r from-[#061D42] via-[#0B2D58] to-[#173F70] px-5 py-6 sm:px-7 sm:py-7">
              <div className="pointer-events-none absolute -right-12 -top-20 h-56 w-56 rounded-full border-[30px] border-white/5" />
              <div className="pointer-events-none absolute -bottom-20 right-1/3 h-40 w-40 rounded-full bg-[#FFA928]/10 blur-2xl" />

              <div className="relative flex flex-wrap items-center gap-4 sm:gap-5">
                <div className="relative flex h-[76px] w-[76px] shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-white/30 bg-white/10 text-2xl font-black text-[#FFA928] shadow-lg">
                  {profilePhoto ? (
                    <Image
                      src={profilePhoto}
                      alt={fullName}
                      fill
                      unoptimized
                      sizes="76px"
                      className="object-cover"
                    />
                  ) : (
                    initials
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[9px] font-extrabold tracking-[1.5px] text-amber-300">
                    <CheckCircle2 size={12} />
                    PARENT ACCOUNT
                  </div>

                  <h3 className="mt-2 truncate text-xl font-black tracking-tight text-white sm:text-2xl">
                    {fullName}
                  </h3>

                  <p className="mt-1 truncate text-xs text-blue-100">
                    {text(verifiedPortal.profile.email, "Email not provided")}
                  </p>
                </div>

                <div className="rounded-xl border border-white/15 bg-white/10 px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-blue-100">
                    Account
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    Active
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 divide-x divide-slate-100 border-t border-slate-100 sm:grid-cols-3">
              <div className="px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Linked Children
                </p>
                <p className="mt-1 text-lg font-extrabold text-[#061D42]">
                  {verifiedPortal.children.length}
                </p>
              </div>

              <div className="px-4 py-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Primary Contact
                </p>
                <p className="mt-1 truncate text-sm font-bold text-[#061D42]">
                  {text(parent.primary_phone)}
                </p>
              </div>

              <div className="col-span-2 border-t border-slate-100 px-4 py-3 sm:col-span-1 sm:border-t-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Parent Portal
                </p>
                <p className="mt-1 text-sm font-bold text-[#061D42]">
                  The Creative Schooling System
                </p>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <SectionHeading
              icon={UserRound}
              title="Personal Information"
              description="Your registered parent and guardian details"
            />

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {profileFields.map((field) => {
                const Icon = field.icon;

                return (
                  <article
                    key={field.label}
                    className="group flex min-w-0 items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition-all hover:border-amber-300 hover:shadow-md"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-[#061D42] transition-colors group-hover:bg-amber-50 group-hover:text-amber-700">
                      <Icon size={17} />
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        {field.label}
                      </p>
                      <p className="mt-1 break-words text-sm font-bold leading-5 text-[#061D42]">
                        {field.value}
                      </p>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <LayoutDashboard size={19} />
              </span>

              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-extrabold text-[#061D42]">
                  Residential Address
                </h3>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">
                  {text(parent.address, "No residential address provided.")}
                </p>
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#061D42]">
                <Eye size={19} />
              </span>

              <div>
                <h3 className="text-sm font-extrabold text-[#061D42]">
                  Security & Password
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Keep your parent account secure by updating your password.
                </p>
              </div>
            </div>

            <form
              onSubmit={changePassword}
              className="grid gap-3 sm:grid-cols-2"
            >
              <label className="block text-xs font-bold text-slate-600">
                New Password
                <span className="mt-1 flex rounded-xl border border-slate-300 transition-colors focus-within:border-[#FFA928] focus-within:ring-2 focus-within:ring-amber-100">
                  <input
                    type={showNewPassword ? "text" : "password"}
                    autoComplete="new-password"
                    minLength={8}
                    required
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    className="min-w-0 flex-1 rounded-l-xl bg-transparent px-3 py-2.5 text-sm outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showNewPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowNewPassword((visible) => !visible)}
                    className="px-3 text-slate-500 hover:text-[#061D42]"
                  >
                    {showNewPassword ? (
                      <EyeOff size={17} />
                    ) : (
                      <Eye size={17} />
                    )}
                  </button>
                </span>
              </label>

              <label className="block text-xs font-bold text-slate-600">
                Confirm New Password
                <input
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none transition-colors focus:border-[#FFA928] focus:ring-2 focus:ring-amber-100"
                />
              </label>

              {passwordError && (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 p-3 text-xs font-medium text-red-700 sm:col-span-2"
                >
                  {passwordError}
                </p>
              )}

              {passwordMessage && (
                <p
                  role="status"
                  className="rounded-lg bg-emerald-50 p-3 text-xs font-medium text-emerald-700 sm:col-span-2"
                >
                  {passwordMessage}
                </p>
              )}

              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={passwordLoading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#061D42] px-5 py-2.5 text-xs font-extrabold text-white transition-colors hover:bg-[#0a2b5f] disabled:cursor-wait disabled:opacity-60"
                >
                  <CheckCircle2 size={15} />
                  {passwordLoading ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </section>
        </div>
      );
    }

    if (activeModule === "children") {
      return verifiedPortal.children.length ? (
        <div className="grid gap-4 md:grid-cols-2">
          {verifiedPortal.children.map((child) => (
            <StudentCard
              key={child.id}
              child={child}
              onSelect={() => {
                setSelectedChildId(child.id);
                setAttendanceSessionId("");
                setAttendancePage(1);
                changeModule("profile");
              }}
            />
          ))}
        </div>
      ) : (
        <EmptyState text="No children are linked to this parent account." />
      );
    }

    if (activeModule === "notifications") {
      return notifications.length ? (
        <div className="space-y-3">
          {notifications.map((notification) => (
            <article
              key={notification.id}
              className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="flex min-w-0 flex-1 gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-[#061D42]">
                  <Bell size={18} />
                </span>
                <div className="min-w-0">
                  <h3 className="font-bold text-[#061D42]">
                    {notification.title}
                  </h3>
                  <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-600">
                    {notification.message}
                  </p>
                  <p className="mt-2 text-xs text-slate-400">
                    {date(notification.created_at)}
                  </p>
                </div>
              </div>
              {!notification.read_at && (
                <button
                  onClick={() => void markAsRead(notification.id)}
                  className="rounded-lg border border-[#061D42]/20 px-3 py-2 text-xs font-bold text-[#061D42] hover:bg-blue-50"
                >
                  Mark Read
                </button>
              )}
              {notification.read_at && (
                <span className="rounded-full bg-emerald-50 px-3 py-1 text-[10px] font-bold text-emerald-700">
                  Read
                </span>
              )}
            </article>
          ))}
        </div>
      ) : (
        <EmptyState text="There are no notifications for your account." />
      );
    }

    if (activeModule === "overview") {
      const attendanceRows = arrayValue(attendance.attendance);
      const recentDiary = arrayValue(overview.recent_diary);
      const attendanceTotal = Number(attendance.total || 0);
      const attendanceRate = Number(attendance.attendance_percentage || 0);
      const unreadCount = notifications.filter(
        (item) => !item.read_at
      ).length;

      return (
        <div className="space-y-6">
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Metric
              label="Total Children"
              value={String(verifiedPortal.children.length)}
              detail="Verified guardian links"
              icon={Users}
            />
            <Metric
              label="Attendance Overview"
              value={attendanceTotal ? `${attendanceRate}%` : "No records"}
              detail={
                attendanceTotal
                  ? `${attendanceTotal} attendance records this month`
                  : `No records for ${monthLabel(attendanceMonth)}`
              }
              icon={CalendarCheck}
              variant="green"
            />
            <Metric
              label="Unread Notifications"
              value={String(unreadCount)}
              detail="New school updates"
              icon={Bell}
              variant="amber"
            />
          </section>

          <section className="space-y-3">
            <SectionHeading
              icon={Users}
              title="My Children"
              description="Profiles linked to your parent account"
              right={
                verifiedPortal.children.length > 0 ? (
                  <button
                    onClick={() => changeModule("children")}
                    className="text-xs font-bold text-[#061D42] hover:text-amber-700"
                  >
                    View All <ArrowUpRight size={13} className="inline" />
                  </button>
                ) : undefined
              }
            />

            {verifiedPortal.children.length ? (
              <div className="grid gap-4 md:grid-cols-2">
                {verifiedPortal.children.map((child) => (
                  <StudentCard
                    key={child.id}
                    child={child}
                    onSelect={() => {
                      setSelectedChildId(child.id);
                      changeModule("profile");
                    }}
                  />
                ))}
              </div>
            ) : (
              <EmptyState text="No children are linked to this parent account." />
            )}
          </section>

          <div className="grid gap-4 xl:grid-cols-2">
            <AttendanceCalendar
              month={attendanceMonth}
              records={attendanceRows}
              selectedDate={attendanceSelectedDate}
              onSelectDate={setAttendanceSelectedDate}
              onMonthChange={setAttendanceMonth}
              showNavigation={false}
            />

            <Panel className="p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-[#061D42]">
                    Recent Daily Diary
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {childName || "Select a child"} · recent class entries
                  </p>
                </div>
                <button
                  onClick={() => changeModule("diary")}
                  className="text-xs font-bold text-[#061D42] hover:text-amber-700"
                >
                  View Diary
                </button>
              </div>

              {recentDiary.length ? (
                <div className="space-y-3">
                  {recentDiary.slice(0, 3).map((entry, index) => (
                    <article
                      key={text(entry.id, String(index))}
                      className="border-t border-slate-100 pt-3"
                    >
                      <p className="text-sm font-bold text-slate-800">
                        {date(entry.diary_date)} ·{" "}
                        {text(
                          objectValue(entry.enrollment).class_name,
                          "Class"
                        )}
                      </p>
                      <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-sm leading-5 text-slate-600">
                        {text(
                          entry.diary_text,
                          "No diary text was recorded."
                        )}
                      </p>
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyState text="No recent diary entries are available for this child." />
              )}
            </Panel>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel className="p-4 sm:p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h3 className="font-extrabold text-[#061D42]">
                    Recent Notifications
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Updates for your parent account
                  </p>
                </div>
                <button
                  onClick={() => changeModule("notifications")}
                  className="text-xs font-bold text-[#061D42] hover:text-amber-700"
                >
                  View All
                </button>
              </div>

              {notificationError ? (
                <p
                  role="alert"
                  className="rounded-lg bg-red-50 p-3 text-sm text-red-700"
                >
                  {notificationError}
                </p>
              ) : notifications.length ? (
                <div className="space-y-3">
                  {notifications.slice(0, 3).map((notification) => (
                    <article
                      key={notification.id}
                      className="border-t border-slate-100 pt-3"
                    >
                      <p className="text-sm font-bold text-slate-800">
                        {notification.title}
                      </p>
                      <p className="mt-1 line-clamp-2 text-sm text-slate-600">
                        {notification.message}
                      </p>
                      <p className="mt-1 text-xs text-slate-400">
                        {date(notification.created_at)}
                      </p>
                    </article>
                  ))}
                </div>
              ) : (
                <EmptyState text="There are no notifications for your account." />
              )}
            </Panel>

            <Panel className="p-4 sm:p-5">
              <h3 className="font-extrabold text-[#061D42]">Quick Actions</h3>
              <p className="mt-1 text-xs text-slate-500">
                Quickly access important sections
              </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <QuickAction
                  icon={CalendarCheck}
                  label="Attendance"
                  onClick={() => changeModule("attendance")}
                />
                <QuickAction
                  icon={ClipboardList}
                  label="Daily Diary"
                  onClick={() => changeModule("diary")}
                />
                <QuickAction
                  icon={Bell}
                  label="Notifications"
                  onClick={() => changeModule("notifications")}
                />
                <QuickAction
                  icon={MessageCircle}
                  label="Messages"
                  onClick={() =>
                    setQuickActionMessage(
                      "School messaging is not available in the Parent Portal yet."
                    )
                  }
                />
              </div>

              {quickActionMessage && (
                <p
                  role="status"
                  className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
                >
                  {quickActionMessage}
                </p>
              )}
            </Panel>
          </div>
        </div>
      );
    }

    if (!selectedChild) {
      return <EmptyState text="Select a linked child to view this module." />;
    }

    if (activeModule === "profile") {
      const student = objectValue(moduleData?.student);

      return (
        <div className="space-y-4">
          <Panel className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-4 bg-gradient-to-r from-[#061D42] to-[#123968] p-5 text-white">
              <StudentAvatar
                photoUrl={
                  typeof student.photo_url === "string"
                    ? student.photo_url
                    : null
                }
                name={childName}
                className="h-20 w-20 border-2 border-white/30 text-xl"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-100">
                  Student Profile
                </p>
                <h3 className="mt-1 text-xl font-extrabold">{childName}</h3>
                <p className="mt-1 text-xs text-blue-100">
                  Admission: {text(student.admission_number)}
                </p>
              </div>
            </div>
            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              <Metric
                label="Student Status"
                value={text(student.student_status)}
              />
              <Metric
                label="Date of Birth"
                value={date(student.date_of_birth)}
              />
              <Metric label="Gender" value={text(student.gender)} />
              <Metric label="Religion" value={text(student.religion)} />
              <Metric label="Blood Group" value={text(student.blood_group)} />
              <Metric
                label="Admission Date"
                value={date(student.admission_date)}
              />
              <Metric label="Address" value={text(student.address)} />
            </div>
          </Panel>
        </div>
      );
    }

    if (activeModule === "attendance") {
      const records = arrayValue(moduleData?.attendance);
      const counts = objectValue(moduleData?.summary);
      const attendanceStatuses = Object.keys(counts);

      return (
        <div className="space-y-4">
          <Panel className="flex flex-wrap items-end gap-3 p-4">
            <label className="text-xs font-bold text-slate-600">
              Month
              <input
                type="month"
                value={attendanceMonth}
                onChange={(event) => {
                  setAttendanceMonth(event.target.value);
                  setAttendanceSelectedDate(`${event.target.value}-01`);
                  setAttendancePage(1);
                }}
                className="mt-1 block rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-[#061D42] outline-none focus:border-[#FFA928]"
              />
            </label>

            <label className="text-xs font-bold text-slate-600">
              Academic Session
              <select
                value={attendanceSessionId}
                onChange={(event) => {
                  setAttendanceSessionId(event.target.value);
                  setAttendancePage(1);
                }}
                className="mt-1 block min-w-48 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-[#061D42] outline-none focus:border-[#FFA928]"
              >
                <option value="">All linked sessions</option>
                {attendanceSessions.map((enrollment) => (
                  <option
                    key={text(enrollment.academic_session_id)}
                    value={text(enrollment.academic_session_id, "")}
                  >
                    {text(enrollment.session_name, "Academic session")}
                  </option>
                ))}
              </select>
            </label>
          </Panel>

          {attendanceStatuses.length > 0 && (
            <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {attendanceStatuses.map((status) => (
                <Metric
                  key={status}
                  label={status.replaceAll("_", " ")}
                  value={String(counts[status])}
                />
              ))}
            </section>
          )}

          <AttendanceCalendar
            month={attendanceMonth}
            records={records}
            selectedDate={attendanceSelectedDate}
            onSelectDate={setAttendanceSelectedDate}
            onMonthChange={(month) => {
              setAttendanceMonth(month);
              setAttendanceSelectedDate(`${month}-01`);
              setAttendancePage(1);
            }}
          />

          <section>
            <SectionHeading
              icon={CalendarCheck}
              title="Attendance History"
              description="Your child's recorded attendance"
            />
            <div className="mt-3">
              <ItemList
                rows={records}
                title={(row) =>
                  `${date(row.attendance_date)} · ${text(
                    row.attendance_status
                  )}`
                }
                detail={(row) => text(row.remarks, "No remarks")}
              />
            </div>
          </section>

          <Panel className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
            <span className="text-xs text-slate-500">
              {text(moduleData?.total, "0")} attendance records
            </span>
            <div className="flex items-center gap-3">
              <button
                disabled={Number(moduleData?.page) <= 1}
                onClick={() =>
                  setAttendancePage((page) => Math.max(1, page - 1))
                }
                className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-[#061D42] disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs font-semibold text-slate-600">
                {text(moduleData?.page, "1")} /{" "}
                {text(moduleData?.total_pages, "1")}
              </span>
              <button
                disabled={
                  Number(moduleData?.page) >=
                  Number(moduleData?.total_pages)
                }
                onClick={() => setAttendancePage((page) => page + 1)}
                className="rounded-lg border border-slate-300 px-3 py-2 font-semibold text-[#061D42] disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </Panel>
        </div>
      );
    }

    if (activeModule === "homework") {
      return (
        <div className="space-y-4">
          {!submissionStatusAvailable && (
            <p
              role="status"
              className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
            >
              Homework is available, but submission status is not yet enabled
              for parent accounts.
            </p>
          )}

          <p className="rounded-xl border border-blue-100 bg-blue-50/70 p-4 text-sm leading-6 text-slate-600">
            Assignment attachments are not available to parent accounts until
            a parent-safe storage policy is approved.
          </p>

          <ItemList
            rows={homeworkAssignments}
            title={(row) =>
              `${text(row.title, "Homework")}${
                objectValue(row.subject).subject_name
                  ? ` · ${text(objectValue(row.subject).subject_name)}`
                  : ""
              }`
            }
            detail={(row) =>
              `${text(row.instructions, "No instructions")} · Due ${date(
                row.due_date
              )}`
            }
            status={(row) =>
              submissionStatusAvailable
                ? text(
                    objectValue(row.submission).status,
                    "not submitted"
                  )
                : "status unavailable"
            }
          />
        </div>
      );
    }

    if (activeModule === "diary") {
      const selectedDiaryRows = items.filter(
        (row) => row.diary_date === diarySelectedDate
      );

      return (
        <div className="space-y-4">
          <Panel className="flex flex-wrap items-end justify-between gap-3 p-4">
            <div>
              <h3 className="font-extrabold text-[#061D42]">
                Daily Diary Calendar
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Marked dates have a diary entry for {childName}.
              </p>
            </div>
            <label className="text-xs font-bold text-slate-600">
              Month
              <input
                type="month"
                value={diaryMonth}
                onChange={(event) => {
                  setDiaryMonth(event.target.value);
                  setDiarySelectedDate(`${event.target.value}-01`);
                }}
                className="mt-1 block rounded-xl border border-slate-300 px-3 py-2.5 text-sm text-[#061D42] outline-none focus:border-[#FFA928]"
              />
            </label>
          </Panel>

          <DiaryCalendar
            month={diaryMonth}
            records={items}
            selectedDate={diarySelectedDate}
            onSelectDate={setDiarySelectedDate}
            onMonthChange={(month) => {
              setDiaryMonth(month);
              setDiarySelectedDate(`${month}-01`);
            }}
          />

          <section>
            <SectionHeading
              icon={ClipboardList}
              title="Diary Entries"
              description={`Entries for ${date(diarySelectedDate)}`}
            />
            <div className="mt-3">
              {selectedDiaryRows.length ? (
                <div className="space-y-3">
                  {selectedDiaryRows.map((row, index) => (
                    <ItemCard
                      key={text(row.id, String(index))}
                      title={`${childName} · ${text(
                        objectValue(row.enrollment).class_name,
                        "Class"
                      )}`}
                      subtitle={date(row.diary_date)}
                      detail={text(
                        row.diary_text,
                        "No diary text was recorded."
                      )}
                    />
                  ))}
                </div>
              ) : (
                <EmptyState text="No diary entry exists for this child on the selected date." />
              )}
            </div>
          </section>
        </div>
      );
    }

    if (activeModule === "timetable") {
      return (
        <ItemList
          rows={items}
          title={(row) =>
            `${text(objectValue(row.weekday).day_name)} · ${text(
              objectValue(row.period).period_name
            )}`
          }
          detail={(row) =>
            `${text(objectValue(row.period).start_time)}–${text(
              objectValue(row.period).end_time
            )} · ${text(objectValue(row.subject).subject_name)}`
          }
        />
      );
    }

    if (activeModule === "examinations") {
      return (
        <ItemList
          rows={items}
          title={(row) =>
            `${text(objectValue(row.examination).exam_name)} · ${text(
              objectValue(row.subject).subject_name
            )}`
          }
          detail={(row) =>
            `${date(row.exam_date)} · ${text(row.start_time)}–${text(
              row.end_time
            )}`
          }
        />
      );
    }

    if (activeModule === "results") {
      return (
        <ItemList
          rows={items}
          title={(row) =>
            `${text(objectValue(row.examination).exam_name)} · ${text(
              objectValue(row.subject).subject_name
            )}`
          }
          detail={(row) =>
            `${
              row.is_absent
                ? "Absent"
                : `Marks: ${text(row.obtained_marks)}/${text(
                    row.total_marks
                  )}`
            } · ${text(row.remarks, "No remarks")}`
          }
        />
      );
    }

    if (activeModule === "fees") {
      const invoices = arrayValue(moduleData?.invoices);
      const payments = arrayValue(moduleData?.payments);

      const billed = Number(moduleData?.billed || 0);
      const paid = Number(moduleData?.paid || 0);

      const safeBilled = Number.isFinite(billed) ? billed : 0;
      const safePaid = Number.isFinite(paid) ? paid : 0;

      const paymentProgress =
        safeBilled > 0
          ? Math.min(100, Math.max(0, (safePaid / safeBilled) * 100))
          : 0;

      return (
        <div className="space-y-5">
          <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#061D42] via-[#0b2d58] to-[#123968] p-5 text-white shadow-lg sm:p-7">
            <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full border-[35px] border-white/5" />
            <div className="pointer-events-none absolute -bottom-24 right-32 h-56 w-56 rounded-full bg-[#FFA928]/10 blur-2xl" />

            <div className="relative flex flex-col justify-between gap-5 md:flex-row md:items-center">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-[10px] font-extrabold tracking-wider text-amber-300">
                  <Wallet size={14} />
                  STUDENT FEE ACCOUNT
                </div>
                <h3 className="mt-4 text-2xl font-black tracking-tight sm:text-3xl">
                  Fee Overview
                </h3>
                <p className="mt-2 text-sm text-blue-100">
                  Fee and payment summary for {childName}.
                </p>
                <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-blue-100">
                  <span>
                    Admission No.{" "}
                    <strong className="text-white">
                      {text(selectedChild.admission_number)}
                    </strong>
                  </span>
                  <span>
                    Student Status{" "}
                    <strong className="capitalize text-white">
                      {text(selectedChild.student_status)}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="relative rounded-2xl border border-white/15 bg-white/10 p-5 md:min-w-64">
                <p className="text-[10px] font-bold uppercase tracking-wider text-blue-100">
                  Outstanding Balance
                </p>
                <p className="mt-2 break-words text-2xl font-black text-[#FFA928] sm:text-3xl">
                  {currency(moduleData?.balance)}
                </p>
                <p className="mt-2 text-xs text-blue-100">
                  Remaining amount in fee account
                </p>
              </div>
            </div>
          </section>

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <Metric
              label="Total Invoiced"
              value={currency(moduleData?.billed)}
              detail="Total fee amount billed"
              icon={ClipboardList}
            />
            <Metric
              label="Total Paid"
              value={currency(moduleData?.paid)}
              detail="Payments recorded against fees"
              icon={CheckCircle2}
              variant="green"
            />
            <Metric
              label="Outstanding Balance"
              value={currency(moduleData?.balance)}
              detail="Remaining fee amount"
              icon={Wallet}
              variant="amber"
            />
          </section>

          <Panel className="p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-extrabold text-[#061D42]">
                  Payment Progress
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Paid fees against total invoiced amount
                </p>
              </div>
              <span className="rounded-full bg-blue-50 px-3 py-1.5 text-sm font-extrabold text-[#061D42]">
                {paymentProgress.toFixed(1)}%
              </span>
            </div>

            <div
              className="mt-4 h-3 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label="Fee payment progress"
              aria-valuenow={Math.round(paymentProgress)}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#061D42] to-emerald-500 transition-all duration-500"
                style={{ width: `${paymentProgress}%` }}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-emerald-700">
                Paid: {currency(moduleData?.paid)}
              </span>
              <span className="font-bold text-slate-500">
                Total: {currency(moduleData?.billed)}
              </span>
            </div>
          </Panel>

          <section className="space-y-3">
            <SectionHeading
              icon={FileText}
              title="Invoice & Challan History"
              description="Select an invoice to view its complete breakdown"
              right={
                <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
                  {invoices.length} Records
                </span>
              }
            />

            {invoices.length ? (
              <div className="space-y-3">
                {invoices.map((row, index) => {
                  const invoiceId = text(row.id, `invoice-${index}`);

                  return (
                    <FeeInvoiceCard
                      key={invoiceId}
                      row={row}
                      index={index}
                      expanded={expandedInvoiceId === invoiceId}
                      onToggle={() =>
                        setExpandedInvoiceId((current) =>
                          current === invoiceId ? null : invoiceId
                        )
                      }
                    />
                  );
                })}
              </div>
            ) : (
              <EmptyState text="No invoices are available for this child." />
            )}
          </section>

          <section className="space-y-3">
            <SectionHeading
              icon={ReceiptText}
              title="Payment History & Receipts"
              description="Your child's recorded payments and receipt slips"
              right={
                <span className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-600">
                  {payments.length} Records
                </span>
              }
            />

            {payments.length ? (
              <div className="space-y-3">
                {payments.map((row, index) => {
                  const receipt = objectValue(row.receipt);
                  const hasReceipt = Boolean(receipt.id);

                  return (
                    <article
                      key={text(row.id, `payment-${index}`)}
                      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all hover:border-emerald-200 hover:shadow-md sm:px-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                            <CheckCircle2 size={20} />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                              Payment Reference
                            </p>
                            <h4 className="mt-1 break-all text-sm font-extrabold text-[#061D42]">
                              {text(row.payment_number, "Payment")}
                            </h4>
                            <p className="mt-1 text-xs text-slate-500">
                              {date(row.payment_date)} ·{" "}
                              <span className="capitalize">
                                {text(row.payment_method)}
                              </span>
                            </p>
                          </div>
                        </div>

                        <div className="text-left sm:text-right">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Amount Received
                          </p>
                          <p className="mt-1 text-xl font-black text-emerald-700">
                            {currency(row.amount)}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                            Receipt Number
                          </p>
                          <p className="mt-1 break-all text-xs font-bold text-[#061D42]">
                            {hasReceipt
                              ? text(
                                  receipt.receipt_number,
                                  "Receipt number unavailable"
                                )
                              : "Receipt details unavailable"}
                          </p>
                        </div>

                        {hasReceipt ? (
                          <button
                            type="button"
                            onClick={() => setSelectedReceiptPayment(row)}
                            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#0a2b5f]"
                          >
                            <Eye size={15} />
                            View Slip
                          </button>
                        ) : (
                          <span className="rounded-lg bg-slate-100 px-3 py-2 text-[10px] font-semibold text-slate-500">
                            No receipt available
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <EmptyState text="No payments are available for this child." />
            )}
          </section>

          <div className="flex items-start gap-3 rounded-xl border border-blue-100 bg-blue-50/70 p-4">
            <AlertCircle
              size={18}
              className="mt-0.5 shrink-0 text-blue-700"
            />
            <div>
              <p className="text-sm font-bold text-[#061D42]">
                Fee Information
              </p>
              <p className="mt-1 text-xs leading-5 text-slate-600">
                This section displays fee invoices, recorded payments and
                receipt information available to your parent account. For
                corrections or questions about a fee record, please contact
                the school administration.
              </p>
            </div>
          </div>
        </div>
      );
    }

    return <EmptyState text="No records are available for this module." />;
  }

  const sidebar = (
    <aside className="flex h-full flex-col bg-[#061D42] text-white">
      <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
        <Image
          src="/logo.png"
          alt="TCSS"
          width={44}
          height={44}
          className="h-11 w-11 rounded-xl bg-white object-contain p-1.5"
        />
        <div className="min-w-0">
          <p className="text-sm font-extrabold tracking-wide">TCSS</p>
          <p className="mt-0.5 text-[10px] font-bold tracking-[1.4px] text-amber-300">
            PARENT PORTAL
          </p>
        </div>
        <button
          className="ml-auto rounded-lg p-2 text-white/80 hover:bg-white/10 lg:hidden"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        >
          <X size={18} />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {navigation.map((item) => {
          const Icon = item.icon;
          const selected = activeModule === item.id;

          return (
            <button
              key={item.id}
              onClick={() => changeModule(item.id)}
              className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition-all ${
                selected
                  ? "bg-[#FFA928] font-extrabold text-[#061D42] shadow-md"
                  : "text-blue-100 hover:bg-white/10 hover:text-white"
              }`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
              {selected && (
                <span className="ml-auto h-1.5 w-1.5 rounded-full bg-[#061D42]" />
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-4">
        {logoutError && (
          <p
            role="alert"
            className="mb-3 rounded-lg bg-red-950/60 p-3 text-xs leading-relaxed text-red-100"
          >
            {logoutError}
          </p>
        )}

        <button
          type="button"
          onClick={() => void handleLogout()}
          disabled={loggingOut}
          aria-busy={loggingOut}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#FFA928] px-4 py-3 text-sm font-extrabold text-[#061D42] transition-colors hover:bg-amber-300 disabled:cursor-wait disabled:opacity-70"
        >
          <LogOut size={17} />
          <span>{loggingOut ? "Signing Out…" : "Logout"}</span>
        </button>

        <p className="mt-4 text-center text-[10px] leading-relaxed text-blue-200">
          The Creative Schooling System™
        </p>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-800">
      <div className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64">
        {sidebar}
      </div>

      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation overlay"
          className="fixed inset-0 z-40 bg-slate-950/50 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      <div
        className={`fixed inset-y-0 left-0 z-50 w-72 transition-transform duration-300 lg:hidden ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {sidebar}
      </div>

      <main className="lg:ml-64">
        <header className="sticky top-0 z-30 flex min-h-[72px] items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 shadow-sm backdrop-blur sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-xl p-2 text-[#061D42] hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={21} />
            </button>

            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-[#061D42]">
                {activeItem.label}
              </p>
              <p className="truncate text-xs text-slate-500">
                {selectedChild
                  ? `Viewing ${childName}`
                  : "Family information and school updates"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {portal.children.length > 0 && (
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs transition-colors hover:border-amber-300">
                <span className="hidden text-slate-500 sm:inline">Child</span>
                <select
                  aria-label="Select linked child"
                  value={selectedChildId}
                  onChange={(event) => {
                    setSelectedChildId(event.target.value);
                    setAttendanceSessionId("");
                    setAttendancePage(1);
                    setAttendanceSelectedDate(`${attendanceMonth}-01`);
                    setDiarySelectedDate(`${diaryMonth}-01`);
                    setExpandedInvoiceId(null);
                    setSelectedReceiptPayment(null);
                  }}
                  className="max-w-28 bg-transparent font-bold text-[#061D42] outline-none sm:max-w-40"
                >
                  {portal.children.map((child) => (
                    <option key={child.id} value={child.id}>
                      {[child.first_name, child.last_name]
                        .filter(Boolean)
                        .join(" ")}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="text-slate-400" />
              </label>
            )}

            <button
              onClick={() => changeModule("notifications")}
              className="relative rounded-xl p-2.5 text-[#061D42] transition-colors hover:bg-slate-100"
              aria-label={`Notifications${
                notifications.some((item) => !item.read_at)
                  ? `, ${
                      notifications.filter((item) => !item.read_at).length
                    } unread`
                  : ""
              }`}
            >
              <Bell size={19} />
              {notifications.some((item) => !item.read_at) && (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#FFA928] ring-2 ring-white" />
              )}
            </button>

            <button
              onClick={() => changeModule("parent-profile")}
              className="flex items-center gap-2 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#FFA928]"
              title="Open parent profile"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#061D42] text-xs font-extrabold text-white">
                {initials}
              </span>
              <span className="hidden max-w-36 truncate text-left text-sm font-bold text-[#061D42] xl:block">
                {fullName}
              </span>
            </button>
          </div>
        </header>

        <div className="mx-auto max-w-[1500px] space-y-6 p-4 sm:p-6 xl:p-8">
          {activeModule === "overview" && (
            <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#061D42] via-[#0b2d58] to-[#123968] p-6 text-white shadow-lg sm:p-8">
              <div className="pointer-events-none absolute -right-12 -top-20 h-64 w-64 rounded-full border-[35px] border-white/5" />
              <div className="pointer-events-none absolute -bottom-20 right-1/3 h-48 w-48 rounded-full bg-[#FFA928]/10 blur-2xl" />

              <div className="relative">
                <p className="text-[10px] font-extrabold uppercase tracking-[2px] text-amber-300">
                  The Creative Schooling System
                </p>
                <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
                  Welcome Back, {fullName}
                </h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100">
                  Your children&apos;s school updates, attendance and daily
                  diary — all in one place.
                </p>
                {selectedChild && (
                  <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white">
                    <GraduationCap size={15} className="text-[#FFA928]" />
                    {childName}
                  </div>
                )}
              </div>
            </section>
          )}

          {moduleError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              {moduleError}
            </div>
          )}

          {moduleLoading ? (
            <div
              className="space-y-4"
              aria-label={`Loading ${activeItem.label.toLowerCase()}`}
              role="status"
            >
              <span className="sr-only">
                Loading {activeItem.label.toLowerCase()}…
              </span>
              <div className="grid gap-4 sm:grid-cols-2">
                {[1, 2].map((item) => (
                  <div
                    key={item}
                    className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
                  />
                ))}
              </div>
              <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            </div>
          ) : !moduleError ? (
            <section className="space-y-5">
              {activeModule !== "overview" && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-xl font-black tracking-tight text-[#061D42]">
                      {activeItem.label}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {activeModule === "parent-profile"
                        ? "Your account summary and settings"
                        : selectedChild
                          ? `Records for ${childName}`
                          : "Choose from your linked children"}
                    </p>
                  </div>
                </div>
              )}

              {moduleContent()}
            </section>
          ) : null}

          <footer className="border-t border-slate-200 pt-5 text-center text-[10px] font-semibold tracking-wide text-slate-400">
            THE CREATIVE SCHOOLING SYSTEM™ · PARENT PORTAL
          </footer>
        </div>
      </main>

      {selectedReceiptPayment && selectedChild && (
        <ReceiptSlip
          payment={selectedReceiptPayment}
          childName={childName}
          admissionNumber={text(selectedChild.admission_number)}
          onClose={() => setSelectedReceiptPayment(null)}
        />
      )}
    </div>
  );
}