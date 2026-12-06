"use client";

import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  Check,
  Clock3,
  LoaderCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";

type Resource = "subjects" | "periods" | "rooms" | "weekdays";
type Subject = {
  id: string;
  subject_name: string;
  subject_code: string | null;
  created_at: string;
};
type Period = {
  id: string;
  period_name: string;
  period_number: number;
  start_time: string;
  end_time: string;
  is_break: boolean;
  created_at: string;
};
type Room = {
  id: string;
  room_name: string;
  room_type: "classroom" | "lab" | "library" | "hall" | "other";
  capacity: number | null;
  is_active: boolean;
  created_at: string;
};
type Weekday = {
  id: string;
  day_name: string;
  day_order: number;
  is_school_day: boolean;
};
type TableRow = { id: string; cells: ReactNode[] };

const tabs: { id: Resource; label: string; icon: typeof BookOpen }[] = [
  { id: "subjects", label: "Subjects", icon: BookOpen },
  { id: "periods", label: "Periods", icon: Clock3 },
  { id: "rooms", label: "Rooms", icon: CalendarDays },
  { id: "weekdays", label: "Weekdays", icon: Check },
];

const roomTypes: Room["room_type"][] = [
  "classroom",
  "lab",
  "library",
  "hall",
  "other",
];

function emptyForm(resource: Resource): Record<string, string | boolean> {
  switch (resource) {
    case "subjects":
      return { subject_name: "", subject_code: "" };
    case "periods":
      return {
        period_name: "",
        period_number: "",
        start_time: "",
        end_time: "",
        is_break: false,
      };
    case "rooms":
      return {
        room_name: "",
        room_type: "classroom",
        capacity: "",
        is_active: true,
      };
    case "weekdays":
      return { day_name: "", day_order: "", is_school_day: true };
  }
}

function editableForm(
  resource: Resource,
  item: Subject | Period | Room | Weekday
): Record<string, string | boolean> {
  switch (resource) {
    case "subjects": {
      const subject = item as Subject;
      return {
        subject_name: subject.subject_name,
        subject_code: subject.subject_code || "",
      };
    }
    case "periods": {
      const period = item as Period;
      return {
        period_name: period.period_name,
        period_number: String(period.period_number),
        start_time: period.start_time.slice(0, 5),
        end_time: period.end_time.slice(0, 5),
        is_break: period.is_break,
      };
    }
    case "rooms": {
      const room = item as Room;
      return {
        room_name: room.room_name,
        room_type: room.room_type,
        capacity: room.capacity === null ? "" : String(room.capacity),
        is_active: room.is_active,
      };
    }
    case "weekdays": {
      const weekday = item as Weekday;
      return {
        day_name: weekday.day_name,
        day_order: String(weekday.day_order),
        is_school_day: weekday.is_school_day,
      };
    }
  }
}

export default function AcademicMastersWorkspace() {
  const [resource, setResource] = useState<Resource>("subjects");
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [periods, setPeriods] = useState<Period[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [weekdays, setWeekdays] = useState<Weekday[]>([]);
  const [canManage, setCanManage] = useState<Record<Resource, boolean>>({
    subjects: false,
    periods: false,
    rooms: false,
    weekdays: false,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string | boolean>>({});
  const [deleteCandidate, setDeleteCandidate] = useState<Subject | null>(null);

  const loadItems = useCallback(async (selected: Resource) => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch(`/api/academic-masters/${selected}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json" },
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Unable to load ${selected}.`);

      switch (selected) {
        case "subjects":
          setSubjects(Array.isArray(result.items) ? result.items : []);
          break;
        case "periods":
          setPeriods(Array.isArray(result.items) ? result.items : []);
          break;
        case "rooms":
          setRooms(Array.isArray(result.items) ? result.items : []);
          break;
        case "weekdays":
          setWeekdays(Array.isArray(result.items) ? result.items : []);
          break;
      }
      setCanManage((current) => ({ ...current, [selected]: result.can_manage === true }));
    } catch (loadError) {
      console.error(`Academic master ${selected} loading error:`, loadError);
      setError(
        loadError instanceof Error
          ? loadError.message
          : `Unable to load ${selected}.`
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return loadItems(resource);
      return undefined;
    });
    return () => {
      active = false;
    };
  }, [loadItems, resource]);

  const startEdit = useCallback(
    (item: Subject | Period | Room | Weekday) => {
      setEditingId(item.id);
      setForm(editableForm(resource, item));
      setError("");
      setSuccess("");
    },
    [resource]
  );

  const rows = useMemo<TableRow[]>(() => {
    const term = search.trim().toLocaleLowerCase();
    if (resource === "subjects") {
      return subjects
        .filter((item) =>
          `${item.subject_name} ${item.subject_code || ""}`.toLocaleLowerCase().includes(term)
        )
        .map((item) => ({
          id: item.id,
          cells: [
            item.subject_name,
            item.subject_code || "—",
            canManage ? (
              <div className="flex justify-end gap-2" key="actions">
                <button onClick={() => startEdit(item)} className="row-action" aria-label="Edit subject">
                  <Pencil size={16} />
                </button>
                <button onClick={() => setDeleteCandidate(item)} className="row-action text-rose-600 hover:bg-rose-50" aria-label="Delete subject">
                  <Trash2 size={16} />
                </button>
              </div>
            ) : null,
          ],
        }));
    }
    if (resource === "periods") {
      return periods
        .filter((item) => `${item.period_name} ${item.period_number}`.toLocaleLowerCase().includes(term))
        .map((item) => ({
          id: item.id,
          cells: [
            <span className="font-bold" key="number">{item.period_number}</span>,
            item.period_name,
            `${item.start_time.slice(0, 5)} – ${item.end_time.slice(0, 5)}`,
            <span
              key="break"
              className={`rounded-full px-3 py-1 text-xs font-bold ${item.is_break ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}
            >
              {item.is_break ? "Break" : "Class"}
            </span>,
            canManage ? (
              <div className="flex justify-end" key="actions">
                <button onClick={() => startEdit(item)} className="row-action" aria-label="Edit period">
                  <Pencil size={16} />
                </button>
              </div>
            ) : null,
          ],
        }));
    }
    if (resource === "rooms") {
      return rooms
        .filter((item) => `${item.room_name} ${item.room_type}`.toLocaleLowerCase().includes(term))
        .map((item) => ({
          id: item.id,
          cells: [
            item.room_name,
            item.room_type,
            item.capacity ?? "—",
            <span
              key="status"
              className={`rounded-full px-3 py-1 text-xs font-bold ${item.is_active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
            >
              {item.is_active ? "Active" : "Inactive"}
            </span>,
            canManage ? (
              <div className="flex justify-end" key="actions">
                <button onClick={() => startEdit(item)} className="row-action" aria-label="Edit room">
                  <Pencil size={16} />
                </button>
              </div>
            ) : null,
          ],
        }));
    }
    return weekdays
      .filter((item) => `${item.day_name} ${item.day_order}`.toLocaleLowerCase().includes(term))
      .map((item) => ({
        id: item.id,
        cells: [
          item.day_order,
          item.day_name,
          <span
            key="status"
            className={`rounded-full px-3 py-1 text-xs font-bold ${item.is_school_day ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"}`}
          >
            {item.is_school_day ? "School day" : "Non-school day"}
          </span>,
          canManage ? (
            <div className="flex justify-end" key="actions">
              <button onClick={() => startEdit(item)} className="row-action" aria-label="Edit weekday">
                <Pencil size={16} />
              </button>
            </div>
          ) : null,
        ],
      }));
  }, [resource, search, subjects, periods, rooms, weekdays, canManage, startEdit]);

  function beginCreate() {
    setEditingId(null);
    setForm(emptyForm(resource));
    setError("");
    setSuccess("");
  }

  function closeForm() {
    setEditingId(null);
    setForm({});
    setError("");
  }

  function setValue(name: string, value: string | boolean) {
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    setSuccess("");

    const payload: Record<string, string | number | boolean | null> = {};
    for (const [key, value] of Object.entries(form)) {
      if (key === "period_number" || key === "day_order") {
        payload[key] = Number(value);
      } else if (key === "capacity") {
        payload[key] = value === "" ? null : Number(value);
      } else {
        payload[key] = value as string | boolean;
      }
    }
    if (editingId) payload.id = editingId;

    try {
      const response = await fetch(`/api/academic-masters/${resource}`, {
        method: editingId ? "PATCH" : "POST",
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to save changes.");

      closeForm();
      setSuccess(`${tabLabel(resource)} ${editingId ? "updated" : "added"} successfully.`);
      await loadItems(resource);
    } catch (saveError) {
      console.error(`Academic master ${resource} save error:`, saveError);
      setError(saveError instanceof Error ? saveError.message : "Unable to save changes.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteSelectedSubject() {
    if (!deleteCandidate || saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const response = await fetch("/api/academic-masters/subjects", {
        method: "DELETE",
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id: deleteCandidate.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Unable to delete subject.");

      setDeleteCandidate(null);
      setSuccess("Subject deleted successfully.");
      await loadItems("subjects");
    } catch (deleteError) {
      console.error("Academic master subject deletion error:", deleteError);
      setError(deleteError instanceof Error ? deleteError.message : "Unable to delete subject.");
      setDeleteCandidate(null);
    } finally {
      setSaving(false);
    }
  }

  function tabLabel(selected: Resource) {
    return tabs.find((tab) => tab.id === selected)?.label || selected;
  }

  function renderField(
    name: string,
    label: string,
    options: { type?: string; required?: boolean; min?: number; max?: number } = {}
  ) {
    return (
      <label className="block" key={name}>
        <span className="mb-2 block text-sm font-semibold text-slate-700">{label}</span>
        <input
          type={options.type || "text"}
          value={String(form[name] ?? "")}
          required={options.required}
          min={options.min}
          max={options.max}
          onChange={(event) => setValue(name, event.target.value)}
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none transition focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
        />
      </label>
    );
  }

  function renderToggle(name: string, label: string) {
    return (
      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4" key={name}>
        <input
          type="checkbox"
          checked={form[name] === true}
          onChange={(event) => setValue(name, event.target.checked)}
          className="h-4 w-4 accent-amber-500"
        />
        <span className="text-sm font-semibold text-slate-700">{label}</span>
      </label>
    );
  }

  function renderFormFields() {
    if (resource === "subjects") {
      return (
        <>
          {renderField("subject_name", "Subject Name", { required: true })}
          {renderField("subject_code", "Subject Code")}
        </>
      );
    }
    if (resource === "periods") {
      return (
        <>
          {renderField("period_name", "Period Name", { required: true })}
          {renderField("period_number", "Period Number", { type: "number", min: 1, required: true })}
          {renderField("start_time", "Start Time", { type: "time", required: true })}
          {renderField("end_time", "End Time", { type: "time", required: true })}
          {renderToggle("is_break", "This is a break period")}
        </>
      );
    }
    if (resource === "rooms") {
      return (
        <>
          {renderField("room_name", "Room Name", { required: true })}
          <label className="block">
            <span className="mb-2 block text-sm font-semibold text-slate-700">Room Type</span>
            <select
              value={String(form.room_type)}
              onChange={(event) => setValue("room_type", event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none focus:border-amber-500 focus:ring-4 focus:ring-amber-500/10"
            >
              {roomTypes.map((type) => <option value={type} key={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}
            </select>
          </label>
          {renderField("capacity", "Capacity (optional)", { type: "number", min: 1 })}
          {renderToggle("is_active", "Room is active")}
        </>
      );
    }
    return (
      <>
        {renderField("day_name", "Weekday Name", { required: true })}
        {renderField("day_order", "Display Order (1–7)", { type: "number", min: 1, max: 7, required: true })}
        {renderToggle("is_school_day", "This is a school day")}
      </>
    );
  }

  let headings: string[];
  switch (resource) {
    case "subjects":
      headings = ["Subject Name", "Subject Code", "Actions"];
      break;
    case "periods":
      headings = ["No.", "Period Name", "Time", "Type", "Actions"];
      break;
    case "rooms":
      headings = ["Room Name", "Room Type", "Capacity", "Status", "Actions"];
      break;
    case "weekdays":
      headings = ["Order", "Weekday", "Schedule", "Actions"];
      break;
  }

  return (
    <main className="min-h-screen bg-[#F4F6FA] px-4 py-6 sm:px-7 lg:px-10 lg:py-9">
      <div className="mx-auto max-w-7xl">
        <header className="mb-7">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-amber-600">Academic Setup</p>
          <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-extrabold text-[#061D42] sm:text-3xl">Academic Master Setup</h1>
              <p className="mt-2 text-sm text-slate-500">Manage subjects, periods, rooms, and school weekdays.</p>
            </div>
            {canManage[resource] && (
              <button
                type="button"
                onClick={beginCreate}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#061D42] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#0b2b5b]"
              >
                <Plus size={17} /> Add {resource === "weekdays" ? "Weekday" : resource.slice(0, -1)}
              </button>
            )}
          </div>
        </header>

        <div className="mb-6 flex gap-2 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setResource(id);
                setSearch("");
                setError("");
                setSuccess("");
                closeForm();
              }}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold transition ${
                resource === id ? "bg-[#061D42] text-white" : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Icon size={17} /> {label}
            </button>
          ))}
        </div>

        {success && (
          <div role="status" className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800">
            <Check size={18} /> {success}
          </div>
        )}
        {error && !editingId && (
          <div role="alert" className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm font-medium text-rose-800">
            <AlertCircle size={18} /> {error}
          </div>
        )}
        {!canManage[resource] && !loading && (
          <div className="mb-4 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-900">
            You can view this list, but your account does not have permission to change {resource}.
          </div>
        )}

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div>
              <h2 className="font-bold text-[#061D42]">{tabLabel(resource)}</h2>
              <p className="mt-1 text-xs text-slate-500">{rows.length} record{rows.length === 1 ? "" : "s"}</p>
            </div>
            {(resource === "subjects" || resource === "rooms") && (
              <label className="relative block w-full sm:max-w-xs">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  placeholder={resource === "subjects" ? "Search subjects or codes" : "Search rooms"}
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm outline-none focus:border-amber-500"
                />
              </label>
            )}
          </div>
          {loading ? (
            <div className="flex items-center justify-center gap-3 p-14 text-sm text-slate-500">
              <LoaderCircle className="animate-spin" size={19} /> Loading {resource}…
            </div>
          ) : error && !editingId ? (
            <div role="alert" className="p-8 text-center text-sm text-rose-700">{error}</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>{headings.map((heading) => <th key={heading} className="px-5 py-4 font-bold">{heading}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((row) => (
                    <tr key={row.id} className="text-slate-700">
                      {row.cells.map((cell, index) => (
                        <td key={index} className={`px-5 py-4 ${index === row.cells.length - 1 ? "text-right" : ""}`}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr><td colSpan={headings.length} className="px-5 py-14 text-center text-slate-500">
                      {search ? "No matching records." : `No ${resource} have been added yet.`}
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {editingId !== null || Object.keys(form).length > 0 ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="master-form-title" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-5">
              <div>
                <h2 id="master-form-title" className="text-lg font-extrabold text-[#061D42]">{editingId ? "Edit" : "Add"} {resource === "weekdays" ? "Weekday" : resource.slice(0, -1)}</h2>
                <p className="mt-1 text-xs text-slate-500">Enter the details below, then save your changes.</p>
              </div>
              <button type="button" className="row-action" onClick={closeForm} aria-label="Close form"><X size={19} /></button>
            </div>
            <form onSubmit={save} className="space-y-4 p-6">
              <div className="grid gap-4 sm:grid-cols-2">{renderFormFields()}</div>
              {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button type="button" onClick={closeForm} disabled={saving} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">Cancel</button>
                <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#0b2b5b] disabled:opacity-60">
                  {saving && <LoaderCircle className="animate-spin" size={16} />} Save
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : null}

      {deleteCandidate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="delete-subject-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <h2 id="delete-subject-title" className="text-lg font-extrabold text-[#061D42]">Delete subject?</h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              Delete <span className="font-bold">{deleteCandidate.subject_name}</span>? If it is used elsewhere, the database will prevent deletion and show an error.
            </p>
            {error && <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" onClick={() => { setDeleteCandidate(null); setError(""); }} disabled={saving} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-600">Cancel</button>
              <button type="button" onClick={deleteSelectedSubject} disabled={saving} className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-60">{saving ? "Deleting…" : "Delete subject"}</button>
            </div>
          </section>
        </div>
      )}
      <style jsx>{`.row-action { display:inline-flex; align-items:center; justify-content:center; border-radius:.6rem; padding:.55rem; color:#475569; transition:background .15s,color .15s; } .row-action:hover { background:#f1f5f9; color:#061D42; }`}</style>
    </main>
  );
}
