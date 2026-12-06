"use client";

import Image from "next/image";
import { createPortal } from "react-dom";
import { useSyncExternalStore } from "react";
import { calculateAge } from "@/lib/teacher-details";

type PrintableTeacher = {
  full_name: string;
  photo_url: string | null;
  father_husband_name?: string | null;
  gender: string;
  date_of_birth?: string | null;
  cnic_number?: string | null;
  education?: string | null;
  phone: string;
  whatsapp_number?: string | null;
  email: string | null;
  address?: string | null;
  employee_number: string;
  department_name: string;
  designation_name: string;
  joining_date: string | null;
  employment_type: string;
  employment_status: string;
  base_salary?: number | string | null;
  account_is_active: boolean;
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

function printDateLabel(date: string) {
  if (!date) return "";
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? date
    : new Intl.DateTimeFormat("en", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(parsed);
}

function displayLabel(value: string) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat("en", {
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(date);
}

function PrintField({ label, value }: { label: string; value: string }) {
  return (
    <div className="print-field">
      <dt>{label}</dt>
      <dd>{value || "—"}</dd>
    </div>
  );
}

function PrintSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="print-section">
      <h2>{title}</h2>
      <dl>{children}</dl>
    </section>
  );
}

export default function TeacherPrintProfile({
  teacher,
  printDate,
}: {
  teacher: PrintableTeacher;
  printDate: string;
}) {
  const printTarget = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot
  );

  if (!printTarget) return null;

  return createPortal(
    <article id="teacher-print-profile" aria-hidden="true">
      <header className="print-school-header">
        <Image
          src="/logo.png"
          alt=""
          width={58}
          height={58}
          unoptimized
          className="print-school-logo"
        />
        <div>
          <p className="print-school-kicker">Official staff record</p>
          <h1>The Creative Schooling System™</h1>
          <p>Human Resources · Teacher Profile</p>
        </div>
        <div className="print-date">
          <span>Print date</span>
          <strong>{printDateLabel(printDate)}</strong>
        </div>
      </header>

      <section className="print-employee-intro">
        {teacher.photo_url ? (
          <Image
            src={teacher.photo_url}
            alt={`${teacher.full_name} profile`}
            width={96}
            height={96}
            unoptimized
            className="print-teacher-photo"
          />
        ) : (
          <div className="print-teacher-photo print-teacher-initials">
            {teacher.full_name
              .split(/\s+/)
              .map((part) => part[0])
              .slice(0, 2)
              .join("")
              .toUpperCase()}
          </div>
        )}
        <div className="print-employee-heading">
          <h2>{teacher.full_name}</h2>
          <p>
            {teacher.designation_name} · {teacher.department_name}
          </p>
          <p>
            Employee No. <strong>{teacher.employee_number}</strong>
          </p>
        </div>
        <div className="print-status">
          <span>{displayLabel(teacher.employment_status)}</span>
          <small>{displayLabel(teacher.employment_type)}</small>
        </div>
      </section>

      <PrintSection title="Personal Information">
        <PrintField
          label="Father / Husband Name"
          value={teacher.father_husband_name || "—"}
        />
        <PrintField label="Gender" value={displayLabel(teacher.gender)} />
        <PrintField
          label="Date of Birth"
          value={formatDate(teacher.date_of_birth)}
        />
        <PrintField
          label="Age"
          value={
            calculateAge(teacher.date_of_birth) === null
              ? "—"
              : `${calculateAge(teacher.date_of_birth)} years`
          }
        />
        <PrintField label="CNIC Number" value={teacher.cnic_number || "—"} />
        <PrintField label="Education" value={teacher.education || "—"} />
      </PrintSection>

      <PrintSection title="Contact Information">
        <PrintField label="Phone Number" value={teacher.phone} />
        <PrintField
          label="WhatsApp Number"
          value={teacher.whatsapp_number || "—"}
        />
        <PrintField label="Email" value={teacher.email || "—"} />
        <PrintField label="Address" value={teacher.address || "—"} />
      </PrintSection>

      <PrintSection title="Employment Information">
        <PrintField label="Employee Number" value={teacher.employee_number} />
        <PrintField label="Department" value={teacher.department_name} />
        <PrintField label="Designation" value={teacher.designation_name} />
        <PrintField
          label="Joining Date"
          value={formatDate(teacher.joining_date)}
        />
        <PrintField
          label="Employment Type"
          value={displayLabel(teacher.employment_type)}
        />
        <PrintField
          label="Employment Status"
          value={displayLabel(teacher.employment_status)}
        />
        <PrintField
          label="Base Salary"
          value={
            teacher.base_salary === null ||
            teacher.base_salary === undefined
              ? "—"
              : `PKR ${Number(teacher.base_salary).toLocaleString()}`
          }
        />
        <PrintField
          label="Account Status"
          value={teacher.account_is_active ? "Active" : "Inactive"}
        />
      </PrintSection>

      <footer className="print-record-footer">
        <span>Confidential · For authorized school administration</span>
        <span>The Creative Schooling System™</span>
      </footer>
    </article>,
    printTarget
  );
}
