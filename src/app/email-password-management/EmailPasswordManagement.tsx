"use client";

import {
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  Mail,
  Save,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useEffect, useState } from "react";

type AccountStatus = "Not Set" | "Active" | "Error";

type CredentialRecord = {
  id: string;
  name: string;
  email: string;
  status: AccountStatus;
  identification?: string[];
  employeeNumber?: string;
};

type DirectoryResponse = {
  parents: CredentialRecord[];
  teachers: CredentialRecord[];
  error?: string;
};

type Section = "Parent" | "Teachers";
type RecordType = "parent" | "teacher";

const statusStyles: Record<AccountStatus, string> = {
  "Not Set": "border-slate-200 bg-slate-50 text-slate-600",
  Active: "border-emerald-200 bg-emerald-50 text-emerald-700",
  Error: "border-red-200 bg-red-50 text-red-700",
};

function rowKey(recordType: RecordType, id: string) {
  return `${recordType}:${id}`;
}

export default function EmailPasswordManagement() {
  const [section, setSection] = useState<Section>("Parent");
  const [parents, setParents] = useState<CredentialRecord[]>([]);
  const [teachers, setTeachers] = useState<CredentialRecord[]>([]);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [passwords, setPasswords] = useState<Record<string, string>>({});
  const [visiblePasswords, setVisiblePasswords] = useState<
    Record<string, boolean>
  >({});
  const [saving, setSaving] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;

    async function loadDirectory() {
      try {
        const response = await fetch("/api/email-password-management", {
          cache: "no-store",
        });
        const payload = (await response.json()) as DirectoryResponse;

        if (!response.ok) {
          throw new Error(payload.error || "Unable to load account records.");
        }
        if (!active) return;

        const parentRecords = payload.parents || [];
        const teacherRecords = payload.teachers || [];
        setParents(parentRecords);
        setTeachers(teacherRecords);
        setEmails(
          Object.fromEntries([
            ...parentRecords.map((record) => [
              rowKey("parent", record.id),
              record.email,
            ]),
            ...teacherRecords.map((record) => [
              rowKey("teacher", record.id),
              record.email,
            ]),
          ])
        );
        setError("");
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Unable to load account records."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadDirectory();
    return () => {
      active = false;
    };
  }, []);

  const recordType: RecordType = section === "Parent" ? "parent" : "teacher";
  const records = section === "Parent" ? parents : teachers;

  async function saveRecord(record: CredentialRecord) {
    const key = rowKey(recordType, record.id);
    const normalizedEmail = (emails[key] || "").trim().toLowerCase();
    const password = passwords[key] || "";

    setSaving(key);
    setError("");
    setNotice("");

    try {
      const response = await fetch("/api/email-password-management", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recordType,
          recordId: record.id,
          email: normalizedEmail,
          password,
        }),
      });
      const payload = (await response.json()) as {
        status?: AccountStatus;
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(payload.error || "Unable to save credentials.");
      }

      const update = (rows: CredentialRecord[]) =>
        rows.map((row) =>
          row.id === record.id
            ? {
                ...row,
                email: normalizedEmail,
                status: "Active" as const,
              }
            : row
        );

      if (recordType === "parent") setParents(update);
      else setTeachers(update);

      setEmails((current) => ({ ...current, [key]: normalizedEmail }));
      setPasswords((current) => ({ ...current, [key]: "" }));
      setNotice(payload.message || "Credentials saved successfully.");
    } catch (saveError) {
      const markError = (rows: CredentialRecord[]) =>
        rows.map((row) =>
          row.id === record.id ? { ...row, status: "Error" as const } : row
        );

      if (recordType === "parent") setParents(markError);
      else setTeachers(markError);

      setError(
        saveError instanceof Error
          ? saveError.message
          : "Unable to save credentials."
      );
    } finally {
      setSaving(null);
    }
  }

  function togglePassword(key: string) {
    setVisiblePasswords((current) => ({
      ...current,
      [key]: !current[key],
    }));
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 text-slate-800 sm:px-7 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <header className="overflow-hidden rounded-2xl bg-[#061D42] px-6 py-7 text-white shadow-lg sm:px-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="rounded-xl bg-[#FFA928] p-3 text-[#061D42]">
                <KeyRound size={23} />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#FFA928]">
                  TCSS · Account Administration
                </p>
                <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">
                  Email &amp; Password Management
                </h1>
                <p className="mt-2 max-w-2xl text-sm text-blue-100">
                  Set secure sign-in credentials for registered parents and teachers.
                  Passwords are sent only to Supabase Auth and are never saved here.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start rounded-lg border border-white/20 px-3 py-2 text-xs font-semibold text-blue-50 sm:self-auto">
              <ShieldCheck size={16} className="text-[#FFA928]" />
              Server-protected
            </div>
          </div>
        </header>

        <nav
          className="mt-6 flex w-full max-w-md gap-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-sm"
          role="tablist"
          aria-label="Credential account type"
        >
          {(["Parent", "Teachers"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={section === tab}
              disabled={saving !== null}
              onClick={() => {
                setSection(tab);
                setError("");
                setNotice("");
              }}
              className={`flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60 ${
                section === tab
                  ? "bg-[#061D42] text-white shadow"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Users size={16} />
              {tab}
            </button>
          ))}
        </nav>

        <section
          className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          role="tabpanel"
          aria-label={`${section} credentials`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-5 sm:px-7">
            <div>
              <h2 className="text-lg font-extrabold text-[#061D42]">
                {section} Accounts
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {section === "Parent"
                  ? "Registered parent records and their linked sign-in accounts."
                  : "Registered staff records and their linked sign-in accounts."}
              </p>
            </div>
            <span className="rounded-full bg-[#FFF4E2] px-3 py-1.5 text-xs font-bold text-[#84500A]">
              {loading ? "Loading…" : `${records.length} records`}
            </span>
          </div>

          {error && (
            <div
              className="mx-5 mt-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700 sm:mx-7"
              role="alert"
            >
              {error}
            </div>
          )}
          {notice && (
            <div
              className="mx-5 mt-5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700 sm:mx-7"
              role="status"
            >
              {notice}
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 px-6 py-16 text-sm font-medium text-slate-500">
              <LoaderCircle size={18} className="animate-spin" />
              Loading registered accounts…
            </div>
          ) : records.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <Users size={28} className="mx-auto text-slate-300" />
              <p className="mt-3 font-bold text-[#061D42]">
                No {section.toLowerCase()} records found
              </p>
              <p className="mt-1 text-sm text-slate-500">
                Registered records will appear here when available.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {records.map((record) => {
                const key = rowKey(recordType, record.id);
                return (
                  <form
                    key={key}
                    onSubmit={(event) => {
                      event.preventDefault();
                      void saveRecord(record);
                    }}
                    className="grid gap-5 px-5 py-6 sm:px-7 xl:grid-cols-[minmax(220px,1fr)_minmax(200px,1.1fr)_minmax(240px,1.2fr)_auto]"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate font-bold text-[#061D42]">
                          {record.name}
                        </h3>
                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-bold ${statusStyles[record.status]}`}
                        >
                          {record.status}
                        </span>
                      </div>
                      {record.employeeNumber ? (
                        <p className="mt-2 text-xs font-semibold text-slate-600">
                          Employee No. {record.employeeNumber}
                        </p>
                      ) : (
                        <ul className="mt-2 space-y-1 text-xs text-slate-500">
                          {record.identification?.map((detail) => (
                            <li key={detail}>{detail}</li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <label className="block text-xs font-bold text-slate-600">
                      <span className="mb-1.5 flex items-center gap-1.5">
                        <Mail size={14} className="text-[#B77712]" />
                        Email
                      </span>
                      <input
                        type="email"
                        required
                        maxLength={254}
                        autoComplete="off"
                        value={emails[key] || ""}
                        onChange={(event) =>
                          setEmails((current) => ({
                            ...current,
                            [key]: event.target.value,
                          }))
                        }
                        className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 outline-none transition focus:border-[#17447A] focus:ring-2 focus:ring-blue-100"
                        placeholder="name@example.com"
                      />
                    </label>

                    <label className="block text-xs font-bold text-slate-600">
                      <span className="mb-1.5 flex items-center gap-1.5">
                        <KeyRound size={14} className="text-[#B77712]" />
                        New password
                      </span>
                      <span className="relative block">
                        <input
                          type={visiblePasswords[key] ? "text" : "password"}
                          required
                          minLength={8}
                          maxLength={128}
                          autoComplete="new-password"
                          value={passwords[key] || ""}
                          onChange={(event) =>
                            setPasswords((current) => ({
                              ...current,
                              [key]: event.target.value,
                            }))
                          }
                          className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 pr-11 text-sm font-medium text-slate-800 outline-none transition focus:border-[#17447A] focus:ring-2 focus:ring-blue-100"
                          placeholder="At least 8 characters"
                        />
                        <button
                          type="button"
                          aria-label={
                            visiblePasswords[key]
                              ? "Hide password"
                              : "Show password"
                          }
                          onClick={() => togglePassword(key)}
                          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-slate-500 hover:text-[#061D42]"
                        >
                          {visiblePasswords[key] ? (
                            <EyeOff size={17} />
                          ) : (
                            <Eye size={17} />
                          )}
                        </button>
                      </span>
                      <span className="mt-1.5 block font-normal text-slate-400">
                        Enter a new password to set or change credentials.
                      </span>
                    </label>

                    <div className="flex items-end xl:justify-end">
                      <button
                        type="submit"
                        disabled={saving === key}
                        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#FFA928] px-4 text-sm font-extrabold text-[#061D42] transition hover:bg-orange-300 disabled:cursor-not-allowed disabled:opacity-50 xl:w-auto"
                      >
                        {saving === key ? (
                          <LoaderCircle size={16} className="animate-spin" />
                        ) : (
                          <Save size={16} />
                        )}
                        Save Credentials
                      </button>
                    </div>
                  </form>
                );
              })}
            </div>
          )}
        </section>

        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
          <ShieldCheck size={14} className="text-[#B77712]" />
          Credentials are managed through Supabase Auth and are not stored in school records.
        </p>
      </div>
    </main>
  );
}