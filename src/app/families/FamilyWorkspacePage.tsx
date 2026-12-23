"use client";

import Image from "next/image";
import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  AlertCircle,
  Ban,
  CalendarDays,
  CheckCircle2,
  Download,
  Eye,
  Filter,
  LoaderCircle,
  PencilLine,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";

import FamilyRegistrationForm from "./FamilyRegistrationForm";

type Family = {
  id: string;
  family_id: string;
  photo_url: string | null;
  admission_date: string | null;
  father_name: string | null;
  father_cnic: string | null;
  father_mobile: string | null;
  father_whatsapp: string | null;
  father_email: string | null;
  father_address: string | null;
  father_occupation: string | null;
  mother_name: string | null;
  mother_cnic: string | null;
  mother_mobile: string | null;
  mother_whatsapp: string | null;
  mother_address: string | null;
  mother_occupation: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  total_children?: number;
  active_linked_students?: number;
};

type LinkedStudent = {
  id: string;
  admission_number: string | null;
  student_name: string;
  photo_url: string | null;
  student_status: string | null;
  class_name: string | null;
  section_name: string | null;
};

type LinkedChildrenState = {
  loading: boolean;
  error: string;
  students: LinkedStudent[] | null;
  total_children: number;
  active_linked_students: number;
};

type StatusFilter = "all" | "active" | "inactive";

function StudentPhoto({ student }: { student: LinkedStudent }) {
  const [failed, setFailed] = useState(false);
  const initials = student.student_name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  if (!student.photo_url || failed) {
    return (
      <div
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-bold text-[#17447A]"
        aria-label={`${student.student_name} photo unavailable`}
      >
        {initials || <Users size={18} />}
      </div>
    );
  }

  return (
    <Image
      src={student.photo_url}
      alt={`${student.student_name} photo`}
      width={44}
      height={44}
      unoptimized
      onError={() => setFailed(true)}
      className="h-11 w-11 shrink-0 rounded-full border border-slate-200 object-cover"
    />
  );
}

function LinkedChildrenPanel({
  family,
  state,
  onRefresh,
}: {
  family: Family;
  state: LinkedChildrenState | undefined;
  onRefresh: () => void;
}) {
  const totalChildren = state?.total_children ?? family.total_children ?? 0;
  const activeChildren =
    state?.active_linked_students ?? family.active_linked_students ?? 0;

  return (
    <section className="rounded-xl border border-slate-100 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="text-sm font-extrabold uppercase tracking-[0.18em] text-[#061D42]">
            Linked Children
          </h4>
          <p className="mt-1 text-xs text-slate-500">
            Students are linked through Student Management.
          </p>
        </div>
        <div className="flex gap-2">
          <span className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-bold text-[#17447A]">
            Total Children: {totalChildren}
          </span>
          <span className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-700">
            Active: {activeChildren}
          </span>
          <button
            type="button"
            onClick={onRefresh}
            disabled={state?.loading}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#061D42] hover:bg-slate-50 disabled:opacity-50"
          >
            {state?.loading ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {!state || (state.loading && !state.students) ? (
        <div
          className="mt-4 animate-pulse space-y-3"
          role="status"
          aria-label="Loading linked students"
        >
          {[0, 1].map((row) => (
            <div key={row} className="h-12 rounded-lg bg-slate-100" />
          ))}
        </div>
      ) : state?.error ? (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {state.error}
        </p>
      ) : !state?.students?.length ? (
        <p className="mt-4 rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
          No students linked to this family yet.
        </p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-lg border border-slate-100">
          <table className="w-full min-w-[720px] text-left">
            <thead className="bg-slate-50">
              <tr>
                {[
                  "Student Photo",
                  "Student Name",
                  "Student ID / Admission Number",
                  "Class",
                  "Section",
                  "Student Status",
                ].map((heading) => (
                  <th
                    key={heading}
                    className="px-4 py-3 text-xs font-bold uppercase tracking-wide text-slate-500"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {state.students.map((student) => (
                <tr key={student.id}>
                  <td className="px-4 py-3">
                    <StudentPhoto student={student} />
                  </td>
                  <td className="px-4 py-3 text-sm font-semibold text-slate-800">
                    {displayValue(student.student_name)}
                  </td>
                  <td className="px-4 py-3 text-sm font-medium text-slate-600">
                    {displayValue(student.admission_number)}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {displayValue(student.class_name)}
                  </td>
                  <td className="px-4 py-3 text-sm text-slate-600">
                    {displayValue(student.section_name)}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-700">
                      {displayValue(student.student_status).replaceAll("_", " ")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function subscribeToPrintTarget() {
  return () => {};
}

function getPrintTarget() {
  return document.body;
}

function getServerPrintTarget() {
  return null;
}

type FamilyDraft = {
  photo_url: string | null;
  admission_date: string;
  father_name: string;
  father_cnic: string;
  father_mobile: string;
  father_whatsapp: string;
  father_email: string;
  father_address: string;
  father_occupation: string;
  mother_name: string;
  mother_cnic: string;
  mother_mobile: string;
  mother_whatsapp: string;
  mother_address: string;
  mother_occupation: string;
};

const emptyDraft = (): FamilyDraft => ({
  photo_url: null,
  admission_date: "",
  father_name: "",
  father_cnic: "",
  father_mobile: "",
  father_whatsapp: "",
  father_email: "",
  father_address: "",
  father_occupation: "",
  mother_name: "",
  mother_cnic: "",
  mother_mobile: "",
  mother_whatsapp: "",
  mother_address: "",
  mother_occupation: "",
});

const mapFamilyToDraft = (family: Family): FamilyDraft => ({
  photo_url: family.photo_url ?? null,
  admission_date: family.admission_date ?? "",
  father_name: family.father_name ?? "",
  father_cnic: family.father_cnic ?? "",
  father_mobile: family.father_mobile ?? "",
  father_whatsapp: family.father_whatsapp ?? "",
  father_email: family.father_email ?? "",
  father_address: family.father_address ?? "",
  father_occupation: family.father_occupation ?? "",
  mother_name: family.mother_name ?? "",
  mother_cnic: family.mother_cnic ?? "",
  mother_mobile: family.mother_mobile ?? "",
  mother_whatsapp: family.mother_whatsapp ?? "",
  mother_address: family.mother_address ?? "",
  mother_occupation: family.mother_occupation ?? "",
});

const displayValue = (value: string | null | undefined) => {
  const cleanValue = value?.trim();
  return cleanValue ? cleanValue : "—";
};

const formatDate = (value: string | null | undefined) => {
  if (!value) return "—";

  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-PK", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatPrintDate = (value: string | null | undefined) => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
};

const csvSafe = (value: unknown) => {
  if (value === null || value === undefined) return '""';

  const rawValue = String(value);
  const safeValue = /^[\s]*[=+\-@]/.test(rawValue) ? `'${rawValue}` : rawValue;
  const cleanValue = safeValue.replace(/"/g, '""');
  return `"${cleanValue}"`;
};

function formatPakistanWhatsApp(rawPhone: string | null | undefined): string {
  let digits = String(rawPhone ?? "").replace(/\D/g, "");
  if (digits.startsWith("0092")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = "92" + digits.slice(1);
  else if (digits.length === 10 && digits.startsWith("3")) digits = "92" + digits;
  return digits;
}

function buildFamilyWhatsAppUrl(family: Family): string | null {
  const raw =
    family.father_whatsapp ||
    family.father_mobile ||
    family.mother_whatsapp ||
    family.mother_mobile;
  const phone = formatPakistanWhatsApp(raw);
  if (!/^923\d{9}$/.test(phone)) return null;

  const text =
    `Assalam-o-Alaikum!\n\n` +
    `The Creative Schooling System (TCSS)\n` +
    `Family ID: ${family.family_id}\n` +
    `Father: ${displayValue(family.father_name)}\n` +
    `Mother: ${displayValue(family.mother_name)}\n` +
    `Status: ${family.is_active ? "Active" : "Inactive"}`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export default function FamiliesWorkspace() {
  const [showRegistration, setShowRegistration] = useState(false);
  const [selectedFamily, setSelectedFamily] = useState<Family | null>(null);
  const [editingFamily, setEditingFamily] = useState<Family | null>(null);
  const [statusTarget, setStatusTarget] = useState<Family | null>(null);
  const [printFamily, setPrintFamily] = useState<Family | null>(null);
  const [printChildren, setPrintChildren] = useState<LinkedStudent[]>([]);
  const [directoryPreview, setDirectoryPreview] = useState<Family[]>([]);
  const [draft, setDraft] = useState<FamilyDraft>(emptyDraft());
  const [editPhotoFile, setEditPhotoFile] = useState<File | null>(null);
  const [editPhotoPreview, setEditPhotoPreview] = useState("");
  const editPhotoInputRef = useRef<HTMLInputElement>(null);
  const editPhotoPreviewUrlRef = useRef("");

  const [families, setFamilies] = useState<Family[]>([]);
  const [childrenByFamilyId, setChildrenByFamilyId] = useState<
    Record<string, LinkedChildrenState>
  >({});
  const [totalFamilies, setTotalFamilies] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [savingStatus, setSavingStatus] = useState(false);
  const [accessDenied, setAccessDenied] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const printTarget = useSyncExternalStore(
    subscribeToPrintTarget,
    getPrintTarget,
    getServerPrintTarget
  );

  const fetchFamilies = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError("");
    setAccessDenied("");

    try {
      const response = await fetch("/api/families", {
        method: "GET",
        cache: "no-store",
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          setAccessDenied(result.error || "Only Super Admin can manage families.");
          setFamilies([]);
          setTotalFamilies(0);
          return;
        }
        throw new Error(result.error || "Could not load family records.");
      }

      const familyList = Array.isArray(result.families) ? result.families : [];
      setFamilies(familyList);
      setTotalFamilies(Number(result.count ?? familyList.length));
    } catch (err) {
      console.error("Family directory error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading families."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadLinkedChildren = async (familyId: string) => {
    setChildrenByFamilyId((previous) => ({
      ...previous,
      [familyId]: {
        loading: true,
        error: "",
        students: previous[familyId]?.students ?? null,
        total_children: previous[familyId]?.total_children ?? 0,
        active_linked_students:
          previous[familyId]?.active_linked_students ?? 0,
      },
    }));

    try {
      const response = await fetch(
        `/api/families?family_record_id=${encodeURIComponent(familyId)}`,
        { method: "GET", cache: "no-store" }
      );
      const result = (await response.json()) as {
        error?: string;
        family_record_id?: string;
        total_children?: number;
        active_linked_students?: number;
        students?: LinkedStudent[];
      };

      if (!response.ok || result.family_record_id !== familyId) {
        throw new Error(result.error || "Could not load linked students.");
      }

      const students = Array.isArray(result.students) ? result.students : [];
      const linkedChildren = {
        students,
        total_children: Number(result.total_children ?? students.length),
        active_linked_students: Number(result.active_linked_students ?? 0),
      };

      setChildrenByFamilyId((previous) => ({
        ...previous,
        [familyId]: { ...linkedChildren, loading: false, error: "" },
      }));
      setFamilies((previous) =>
        previous.map((family) =>
          family.id === familyId
            ? {
                ...family,
                total_children: linkedChildren.total_children,
                active_linked_students: linkedChildren.active_linked_students,
              }
            : family
        )
      );
      setSelectedFamily((previous) =>
        previous?.id === familyId
          ? {
              ...previous,
              total_children: linkedChildren.total_children,
              active_linked_students: linkedChildren.active_linked_students,
            }
          : previous
      );
      setEditingFamily((previous) =>
        previous?.id === familyId
          ? {
              ...previous,
              total_children: linkedChildren.total_children,
              active_linked_students: linkedChildren.active_linked_students,
            }
          : previous
      );

      return linkedChildren;
    } catch (childrenError) {
      console.error("Family linked-student load failed:", childrenError);
      setChildrenByFamilyId((previous) => ({
        ...previous,
        [familyId]: {
          loading: false,
          error:
            childrenError instanceof Error
              ? childrenError.message
              : "Could not load linked students.",
          students: previous[familyId]?.students ?? null,
          total_children: previous[familyId]?.total_children ?? 0,
          active_linked_students:
            previous[familyId]?.active_linked_students ?? 0,
        },
      }));
      return null;
    }
  };

  useEffect(() => {
    let isMounted = true;

    const fetchInitialFamilies = async () => {
      try {
        const response = await fetch("/api/families", {
          method: "GET",
          cache: "no-store",
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            if (isMounted) {
              setAccessDenied(
                result.error || "Only Super Admin can manage families."
              );
              setFamilies([]);
              setTotalFamilies(0);
            }
            return;
          }
          throw new Error(result.error || "Could not load family records.");
        }

        const familyList = Array.isArray(result.families) ? result.families : [];

        if (isMounted) {
          setAccessDenied("");
          setFamilies(familyList);
          setTotalFamilies(Number(result.count ?? familyList.length));
        }
      } catch (err) {
        console.error("Family directory error:", err);

        if (isMounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Something went wrong while loading families."
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    };

    void fetchInitialFamilies();

    return () => {
      isMounted = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setCurrentTime(Date.now()), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    return () => {
      if (editPhotoPreviewUrlRef.current) {
        URL.revokeObjectURL(editPhotoPreviewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!notice) return;

    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!editingFamily && !statusTarget && !selectedFamily) return;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusableSelector =
      'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const dialogs = document.querySelectorAll<HTMLElement>(".family-action-dialog");
    const activeDialog = dialogs[dialogs.length - 1];
    const firstFocusable = activeDialog?.querySelector<HTMLElement>(focusableSelector);
    firstFocusable?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (savingEdit || savingStatus) return;
        if (editingFamily) {
          if (editPhotoPreviewUrlRef.current) {
            URL.revokeObjectURL(editPhotoPreviewUrlRef.current);
            editPhotoPreviewUrlRef.current = "";
          }
          setEditingFamily(null);
          setDraft(emptyDraft());
          setEditPhotoFile(null);
          setEditPhotoPreview("");
        } else if (statusTarget) setStatusTarget(null);
        else setSelectedFamily(null);
      }

      if (event.key === "Tab") {
        const dialog = document.querySelectorAll(".family-action-dialog");
        const activeDialogEl = dialog[dialog.length - 1];
        const focusable = activeDialogEl?.querySelectorAll<HTMLElement>(focusableSelector);
        if (!focusable?.length) {
          event.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [editingFamily, selectedFamily, savingEdit, savingStatus, statusTarget]);

  const handleRegistered = () => {
    setShowRegistration(false);
    setNotice("Family registered successfully.");
    fetchFamilies(true);
  };

  const filteredFamilies = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return families.filter((family) => {
      const matchesSearch =
        !normalizedSearch ||
        [
          family.family_id,
          family.father_name,
          family.mother_name,
          family.father_cnic,
          family.mother_cnic,
          family.father_mobile,
          family.mother_mobile,
          family.father_email,
        ]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(normalizedSearch));

      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && family.is_active) ||
        (statusFilter === "inactive" && !family.is_active);

      return matchesSearch && matchesStatus;
    });
  }, [families, search, statusFilter]);

  const activeFamilies = families.filter((family) => family.is_active).length;
  const inactiveFamilies = families.filter((family) => !family.is_active).length;
  const recentlyRegisteredFamilies = families.filter((family) => {
    const createdAt = new Date(family.created_at).getTime();
    const ageInDays = (currentTime - createdAt) / (1000 * 60 * 60 * 24);
    return Number.isFinite(createdAt) && ageInDays >= 0 && ageInDays <= 30;
  }).length;

  const openProfile = (family: Family) => {
    setSelectedFamily(family);
    void loadLinkedChildren(family.id);
  };

  const openEdit = (family: Family) => {
    setError("");
    setEditingFamily(family);
    setDraft(mapFamilyToDraft(family));
    setEditPhotoFile(null);
    setEditPhotoPreview("");
    void loadLinkedChildren(family.id);
  };

  const closeEdit = () => {
    if (editPhotoPreviewUrlRef.current) {
      URL.revokeObjectURL(editPhotoPreviewUrlRef.current);
      editPhotoPreviewUrlRef.current = "";
    }
    setEditingFamily(null);
    setDraft(emptyDraft());
    setEditPhotoFile(null);
    setEditPhotoPreview("");
  };

  const updateDraftField = (field: keyof FamilyDraft, value: string | null) => {
    setDraft((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const handleEditPhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Only JPG, PNG and WEBP photos are allowed.");
      event.target.value = "";
      return;
    }
    if (file.size <= 0 || file.size > 2 * 1024 * 1024) {
      setError("Family photo must be smaller than or equal to 2 MB.");
      event.target.value = "";
      return;
    }

    if (editPhotoPreviewUrlRef.current) {
      URL.revokeObjectURL(editPhotoPreviewUrlRef.current);
    }
    editPhotoPreviewUrlRef.current = URL.createObjectURL(file);
    setEditPhotoPreview(editPhotoPreviewUrlRef.current);
    setEditPhotoFile(file);
  };

  const removeEditPhoto = () => {
    if (editPhotoPreviewUrlRef.current) {
      URL.revokeObjectURL(editPhotoPreviewUrlRef.current);
      editPhotoPreviewUrlRef.current = "";
    }
    setEditPhotoFile(null);
    setEditPhotoPreview("");
    setDraft((current) => ({ ...current, photo_url: null }));
    if (editPhotoInputRef.current) {
      editPhotoInputRef.current.value = "";
    }
  };

  const saveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!editingFamily || savingEdit) return;
    setError("");

    if (!draft.father_name.trim() && !draft.mother_name.trim()) {
      setError("Enter at least a Father Name or Mother Name.");
      return;
    }

    setSavingEdit(true);
    try {
      let photoUrl = draft.photo_url;
      if (editPhotoFile) {
        const photoData = new FormData();
        photoData.append("photo", editPhotoFile);
        const photoResponse = await fetch("/api/families/photo", {
          method: "POST",
          body: photoData,
        });
        const photoResult = await photoResponse.json();
        if (!photoResponse.ok || !photoResult.photo_url) {
          throw new Error(photoResult.error || "Family photo upload failed.");
        }
        photoUrl = photoResult.photo_url;
      }

      const response = await fetch("/api/families", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingFamily.id,
          admission_date: draft.admission_date || null,
          photo_url: photoUrl,
          father_name: draft.father_name,
          father_cnic: draft.father_cnic,
          father_mobile: draft.father_mobile,
          father_whatsapp: draft.father_whatsapp,
          father_email: draft.father_email,
          father_address: draft.father_address,
          father_occupation: draft.father_occupation,
          mother_name: draft.mother_name,
          mother_cnic: draft.mother_cnic,
          mother_mobile: draft.mother_mobile,
          mother_whatsapp: draft.mother_whatsapp,
          mother_address: draft.mother_address,
          mother_occupation: draft.mother_occupation,
        }),
      });
      const result = await response.json();

      if (!response.ok || !result.family) {
        throw new Error(result.error || "Could not update the family record.");
      }

      const updatedFamily = {
        ...(result.family as Family),
        total_children: editingFamily.total_children ?? 0,
        active_linked_students: editingFamily.active_linked_students ?? 0,
      };
      if (updatedFamily.photo_url !== photoUrl) {
        throw new Error("The family photo was not saved to the family record.");
      }

      setFamilies((previous) =>
        previous.map((family) =>
          family.id === updatedFamily.id ? updatedFamily : family
        )
      );
      if (selectedFamily?.id === updatedFamily.id) {
        setSelectedFamily(updatedFamily);
      }
      setNotice(`${updatedFamily.family_id} was updated successfully.`);
      closeEdit();
    } catch (saveError) {
      console.error("Family update failed:", saveError);
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not update the family record."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const openStatusDialog = (family: Family) => {
    setError("");
    setStatusTarget(family);
  };

  const confirmStatusChange = async () => {
    if (!statusTarget || savingStatus) return;

    setError("");
    setSavingStatus(true);
    try {
      const response = await fetch("/api/families", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: statusTarget.id,
          is_active: !statusTarget.is_active,
        }),
      });
      const result = await response.json();

      if (!response.ok || !result.family) {
        throw new Error(result.error || "Could not update family status.");
      }

      const updatedFamily = {
        ...(result.family as Family),
        total_children: statusTarget.total_children ?? 0,
        active_linked_students: statusTarget.active_linked_students ?? 0,
      };
      setFamilies((previous) =>
        previous.map((family) =>
          family.id === updatedFamily.id ? updatedFamily : family
        )
      );
      if (selectedFamily?.id === updatedFamily.id) {
        setSelectedFamily(updatedFamily);
      }
      setNotice(
        `${updatedFamily.family_id} is now ${
          updatedFamily.is_active ? "active" : "inactive"
        }.`
      );
      setStatusTarget(null);
    } catch (statusError) {
      console.error("Family status update failed:", statusError);
      setError(
        statusError instanceof Error
          ? statusError.message
          : "Could not update family status."
      );
    } finally {
      setSavingStatus(false);
    }
  };

  const exportCsv = () => {
    const rows = filteredFamilies;

    const headers = [
      "Family ID",
      "Admission Date",
      "Father Name",
      "Father CNIC",
      "Father Mobile",
      "Father WhatsApp",
      "Father Email",
      "Father Address",
      "Father Occupation",
      "Mother Name",
      "Mother CNIC",
      "Mother Mobile",
      "Mother WhatsApp",
      "Mother Address",
      "Mother Occupation",
      "Status",
    ];

    const csvContent = [
      headers.join(","),
      ...rows.map((family) =>
        [
          family.family_id,
          family.admission_date ?? "",
          family.father_name ?? "",
          family.father_cnic ?? "",
          family.father_mobile ?? "",
          family.father_whatsapp ?? "",
          family.father_email ?? "",
          family.father_address ?? "",
          family.father_occupation ?? "",
          family.mother_name ?? "",
          family.mother_cnic ?? "",
          family.mother_mobile ?? "",
          family.mother_whatsapp ?? "",
          family.mother_address ?? "",
          family.mother_occupation ?? "",
          family.is_active ? "Active" : "Inactive",
        ]
          .map(csvSafe)
          .join(",")
      ),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "family-directory.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNotice(
      `Exported ${rows.length} family record${rows.length === 1 ? "" : "s"} to CSV.`
    );
  };

  const printSelectedFamily = async (family: Family) => {
    const linkedChildren = await loadLinkedChildren(family.id);
    if (!linkedChildren) {
      setError(
        "Could not load linked students. The print preview was not opened."
      );
      return;
    }

    setPrintFamily({
      ...family,
      total_children: linkedChildren.total_children,
      active_linked_students: linkedChildren.active_linked_students,
    });
    setPrintChildren(linkedChildren.students);
    document.body.classList.add("printing-family-profile");

    const cleanup = () => {
      document.body.classList.remove("printing-family-profile");
      setPrintFamily(null);
      setPrintChildren([]);
    };

    window.setTimeout(() => window.print(), 80);
    window.addEventListener("afterprint", cleanup, { once: true });
  };

  const printDirectory = () => {
    if (filteredFamilies.length === 0) {
      setNotice("There are no family records to print.");
      return;
    }

    setDirectoryPreview(filteredFamilies);
    document.body.classList.add("printing-family-directory");

    const cleanup = () => {
      document.body.classList.remove("printing-family-directory");
      setDirectoryPreview([]);
    };

    window.setTimeout(() => window.print(), 80);
    window.addEventListener("afterprint", cleanup, { once: true });
  };

  const selectedProfileWhatsAppUrl = selectedFamily
    ? buildFamilyWhatsAppUrl(selectedFamily)
    : null;

  return (
    <div className="min-h-screen bg-[#F4F6FA] p-4 sm:p-7">
      <div className="mx-auto max-w-7xl space-y-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-orange-500">
              TCSS / FAMILY MANAGEMENT
            </p>

            <h1 className="mt-2 text-2xl font-extrabold text-[#061D42]">
              Parent &amp; Family Management
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Register and manage parent and family records.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setNotice("");
              setShowRegistration(true);
            }}
            className="flex items-center justify-center gap-2 rounded-lg bg-[#061D42] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-blue-900"
          >
            <Plus size={18} />
            Register New Family
          </button>
        </div>

        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700"
          >
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="Dismiss notification"
              className="font-bold"
            >
              ×
            </button>
          </div>
        )}

        {accessDenied && (
          <div
            role="alert"
            className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <AlertCircle size={19} className="shrink-0 text-amber-700" />
            <div>
              <p className="font-bold">Access Restricted</p>
              <p>{accessDenied}</p>
            </div>
          </div>
        )}

        {error && !editingFamily && !statusTarget && (
          <div className="flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            <AlertCircle size={19} />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500">Total Families</p>
              <div className="rounded-lg bg-blue-50 p-3 text-blue-600">
                <Users size={22} />
              </div>
            </div>
            <h2 className="mt-4 text-3xl font-extrabold text-[#061D42]">
              {loading ? "..." : totalFamilies}
            </h2>
            <p className="mt-1 text-xs text-slate-400">Registered family records</p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500">Active Families</p>
              <div className="rounded-lg bg-emerald-50 p-3 text-emerald-600">
                <Users size={22} />
              </div>
            </div>
            <h2 className="mt-4 text-3xl font-extrabold text-emerald-600">
              {loading ? "..." : activeFamilies}
            </h2>
            <p className="mt-1 text-xs text-slate-400">Currently active records</p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500">Inactive Families</p>
              <div className="rounded-lg bg-red-50 p-3 text-red-600">
                <Users size={22} />
              </div>
            </div>
            <h2 className="mt-4 text-3xl font-extrabold text-red-600">
              {loading ? "..." : inactiveFamilies}
            </h2>
            <p className="mt-1 text-xs text-slate-400">Deactivated records</p>
          </div>

          <div className="rounded-xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-500">
                Recently Registered
              </p>
              <div className="rounded-lg bg-orange-50 p-3 text-orange-600">
                <CalendarDays size={22} />
              </div>
            </div>
            <h2 className="mt-4 text-3xl font-extrabold text-[#061D42]">
              {loading ? "..." : recentlyRegisteredFamilies}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Registered in the last 30 days
            </p>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-100 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-extrabold text-[#061D42]">Family Directory</h2>
              <p className="mt-1 text-xs text-slate-400">
                Search and review registered family records.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => fetchFamilies(true)}
                disabled={refreshing || loading}
                className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-[#061D42] transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RefreshCw
                  size={14}
                  className={refreshing ? "animate-spin" : ""}
                />
                {refreshing ? "Refreshing..." : "Refresh"}
              </button>

              <button
                type="button"
                onClick={printDirectory}
                className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-[#061D42] transition hover:bg-slate-50"
              >
                <Printer size={14} />
                Print Directory
              </button>

              <button
                type="button"
                onClick={exportCsv}
                className="flex items-center justify-center gap-2 rounded-lg bg-[#061D42] px-4 py-2 text-xs font-semibold text-white transition hover:bg-blue-900"
              >
                <Download size={14} />
                Export CSV
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-b border-slate-100 p-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex w-full items-center gap-3 rounded-lg border border-slate-200 px-4 py-3 lg:max-w-md">
              <Search size={17} className="shrink-0 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                aria-label="Search family records"
                placeholder="Search Family ID, parent name, CNIC, mobile..."
                className="w-full bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Filter size={16} className="text-slate-400" />

              <button
                type="button"
                onClick={() => setStatusFilter("all")}
                aria-pressed={statusFilter === "all"}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                  statusFilter === "all"
                    ? "bg-[#061D42] text-white"
                    : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                All
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter("active")}
                aria-pressed={statusFilter === "active"}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                  statusFilter === "active"
                    ? "bg-emerald-600 text-white"
                    : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                Active
              </button>

              <button
                type="button"
                onClick={() => setStatusFilter("inactive")}
                aria-pressed={statusFilter === "inactive"}
                className={`rounded-lg px-4 py-2 text-xs font-bold transition ${
                  statusFilter === "inactive"
                    ? "bg-red-600 text-white"
                    : "border border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                Inactive
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1 border-b border-slate-100 bg-slate-50/70 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs font-semibold text-slate-600">
              Showing {filteredFamilies.length} of {totalFamilies} families
            </p>
            <p className="text-xs text-slate-400">
              {search || statusFilter !== "all"
                ? "Filtered results"
                : "All registered records"}
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1240px] text-left">
              <thead className="bg-[#F8FAFC]">
                <tr className="border-b border-slate-100">
                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Family
                  </th>
                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Family ID
                  </th>
                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Father
                  </th>
                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Mother
                  </th>
                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Total Children
                  </th>
                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Active Linked Students
                  </th>
                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Admission Date
                  </th>
                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Status
                  </th>
                  <th className="px-5 py-4 text-xs font-bold uppercase tracking-wide text-slate-500">
                    Action
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-5 py-7"
                      role="status"
                      aria-label="Loading family records"
                    >
                      <div className="animate-pulse space-y-4">
                        {[0, 1, 2].map((row) => (
                          <div
                            key={row}
                            className="grid grid-cols-9 items-center gap-5"
                          >
                            <div className="h-10 w-32 rounded-lg bg-slate-100" />
                            <div className="h-6 w-20 rounded-md bg-slate-100" />
                            <div className="h-8 w-28 rounded-md bg-slate-100" />
                            <div className="h-8 w-28 rounded-md bg-slate-100" />
                            <div className="h-6 w-12 rounded-md bg-slate-100" />
                            <div className="h-6 w-12 rounded-md bg-slate-100" />
                            <div className="h-6 w-24 rounded-md bg-slate-100" />
                            <div className="h-6 w-16 rounded-full bg-slate-100" />
                            <div className="h-8 w-24 rounded-md bg-slate-100" />
                          </div>
                        ))}
                      </div>
                    </td>
                  </tr>
                ) : filteredFamilies.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-5 py-16 text-center">
                      <Users size={38} className="mx-auto text-slate-300" />
                      <h3 className="mt-4 font-bold text-[#061D42]">
                        {accessDenied ? "Access Restricted" : "No Families Found"}
                      </h3>
                      <p className="mt-2 text-sm text-slate-400">
                        {accessDenied
                          ? accessDenied
                          : search || statusFilter !== "all"
                          ? "Try changing your search or filter."
                          : "No family records have been registered yet."}
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredFamilies.map((family) => {
                    const waUrl = buildFamilyWhatsAppUrl(family);
                    return (
                      <tr key={family.id} className="transition hover:bg-slate-50">
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="relative">
                              {family.photo_url ? (
                                <Image
                                  src={family.photo_url}
                                  alt="Family record"
                                  width={44}
                                  height={44}
                                  unoptimized
                                  className="h-11 w-11 rounded-full border border-slate-200 object-cover"
                                />
                              ) : (
                                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-[#17447A]">
                                  <Users size={20} />
                                </div>
                              )}
                            </div>

                            <div>
                              <p className="text-sm font-bold text-[#061D42]">
                                Family Record
                              </p>
                              <p className="text-xs text-slate-400">
                                Registered family
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          <span className="rounded-md bg-blue-50 px-3 py-1.5 text-xs font-extrabold text-[#17447A]">
                            {family.family_id}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <p className="text-sm font-semibold text-slate-700">
                            {displayValue(family.father_name)}
                          </p>
                          <p className="mt-1 text-xs text-slate-400">
                            {displayValue(family.father_mobile)}
                          </p>
                          {family.father_email && (
                            <p className="mt-1 max-w-48 truncate text-xs text-slate-400">
                              {family.father_email}
                            </p>
                          )}
                        </td>

                        <td className="px-5 py-4">
                          <p className="text-sm font-semibold text-slate-700">
                            {displayValue(family.mother_name)}
                          </p>
                          <p className="mt-1 text-xs text-slate-400">
                            {displayValue(family.mother_mobile)}
                          </p>
                        </td>

                        <td className="px-5 py-4">
                          <span className="inline-flex min-w-10 justify-center rounded-full bg-blue-50 px-3 py-1 text-sm font-bold text-[#17447A]">
                            {family.total_children ?? 0}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <span className="inline-flex min-w-10 justify-center rounded-full bg-emerald-50 px-3 py-1 text-sm font-bold text-emerald-700">
                            {family.active_linked_students ?? 0}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex items-center gap-2 text-sm text-slate-600">
                            <CalendarDays size={15} className="text-slate-400" />
                            {formatDate(family.admission_date)}
                          </div>
                        </td>

                        <td className="px-5 py-4">
                          <span
                            className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${
                              family.is_active
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-red-50 text-red-700"
                            }`}
                          >
                            {family.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>

                        <td className="px-5 py-4">
                          <div className="flex flex-wrap gap-2">
                            {waUrl && (
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                              >
                                WhatsApp
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => openProfile(family)}
                              className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Eye size={14} />
                              View
                            </button>

                            <button
                              type="button"
                              onClick={() => openEdit(family)}
                              className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <PencilLine size={14} />
                              Edit
                            </button>

                            <button
                              type="button"
                              onClick={() => openStatusDialog(family)}
                              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold ${
                                family.is_active
                                  ? "border border-amber-200 bg-amber-50 text-amber-800"
                                  : "border border-emerald-200 bg-emerald-50 text-emerald-800"
                              }`}
                            >
                              {family.is_active ? (
                                <Ban size={14} />
                              ) : (
                                <CheckCircle2 size={14} />
                              )}
                              {family.is_active ? "Deactivate" : "Activate"}
                            </button>

                            <button
                              type="button"
                              onClick={() => printSelectedFamily(family)}
                              className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-[#061D42] hover:bg-slate-50"
                            >
                              <Printer size={14} />
                              Print
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-5 py-4">
            <p className="text-xs text-slate-500">
              Total Records:{" "}
              <span className="font-bold text-[#061D42]">{totalFamilies}</span>
            </p>
            <p className="text-xs font-semibold text-[#17447A]">
              TCSS Family Management
            </p>
          </div>
        </div>
      </div>

      {showRegistration && (
        <FamilyRegistrationForm
          onClose={() => setShowRegistration(false)}
          onRegistered={handleRegistered}
        />
      )}

      {selectedFamily && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-2 backdrop-blur-sm sm:p-4">
          <div
            className="family-action-dialog relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="family-profile-title"
            data-prevent-parent-escape
          >
            <div className="flex items-start justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-500">
                  Family Profile
                </p>
                <h3
                  id="family-profile-title"
                  className="mt-2 text-2xl font-extrabold text-[#061D42]"
                >
                  {selectedFamily.family_id}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setSelectedFamily(null)}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close profile"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid gap-5 p-6 md:grid-cols-[180px_1fr]">
              <div className="flex items-center justify-center">
                <div className="relative">
                  {selectedFamily.photo_url ? (
                    <Image
                      src={selectedFamily.photo_url}
                      alt={`${selectedFamily.family_id} family profile`}
                      width={160}
                      height={160}
                      unoptimized
                      className="h-40 w-40 rounded-full border border-slate-200 object-cover shadow-sm"
                    />
                  ) : (
                    <div className="flex h-40 w-40 items-center justify-center rounded-full bg-blue-50 text-3xl font-extrabold text-[#17447A]">
                      {selectedFamily.family_id.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-6">
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                        Status
                      </p>
                      <p
                        className={`mt-2 inline-flex rounded-full px-3 py-1 text-xs font-bold ${
                          selectedFamily.is_active
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {selectedFamily.is_active ? "Active" : "Inactive"}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                        Admission Date
                      </p>
                      <p className="mt-2 text-sm font-bold text-slate-700">
                        {formatDate(selectedFamily.admission_date)}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-100 p-4">
                    <h4 className="text-sm font-extrabold uppercase tracking-[0.18em] text-[#061D42]">
                      Father Details
                    </h4>
                    <dl className="mt-3 space-y-3 text-sm text-slate-600">
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Name
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.father_name)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          CNIC
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.father_cnic)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Mobile
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.father_mobile)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          WhatsApp
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.father_whatsapp)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Email
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.father_email)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Occupation
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.father_occupation)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Address
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.father_address)}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded-xl border border-slate-100 p-4">
                    <h4 className="text-sm font-extrabold uppercase tracking-[0.18em] text-[#061D42]">
                      Mother Details
                    </h4>
                    <dl className="mt-3 space-y-3 text-sm text-slate-600">
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Name
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.mother_name)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          CNIC
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.mother_cnic)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Mobile
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.mother_mobile)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          WhatsApp
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.mother_whatsapp)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Occupation
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.mother_occupation)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                          Address
                        </dt>
                        <dd className="mt-1 font-medium text-slate-800">
                          {displayValue(selectedFamily.mother_address)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 pb-6">
              <LinkedChildrenPanel
                family={selectedFamily}
                state={childrenByFamilyId[selectedFamily.id]}
                onRefresh={() => void loadLinkedChildren(selectedFamily.id)}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50 px-6 py-4">
              <div className="text-sm text-slate-500">
                Record was last updated on {formatDate(selectedFamily.updated_at)}
              </div>

              <div className="flex flex-wrap gap-2">
                {selectedProfileWhatsAppUrl && (
                  <a
                    href={selectedProfileWhatsAppUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    WhatsApp
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => openEdit(selectedFamily)}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#061D42]"
                >
                  <PencilLine size={14} />
                  Edit Profile
                </button>
                <button
                  type="button"
                  onClick={() => printSelectedFamily(selectedFamily)}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-[#061D42]"
                >
                  <Printer size={14} />
                  Print Profile
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedFamily(null)}
                  className="rounded-lg bg-[#061D42] px-4 py-2 text-xs font-semibold text-white"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {editingFamily && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-2 backdrop-blur-sm sm:p-4">
          <div
            className="family-action-dialog relative max-h-[94vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="family-edit-title"
            data-prevent-parent-escape
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-orange-500">
                  Edit Record
                </p>
                <h3
                  id="family-edit-title"
                  className="mt-2 text-2xl font-extrabold text-[#061D42]"
                >
                  {editingFamily.family_id}
                </h3>
              </div>

              <button
                type="button"
                onClick={closeEdit}
                disabled={savingEdit}
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
                aria-label="Close edit form"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={saveEdit} className="space-y-6 p-5 sm:p-6">
              <div className="rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm text-blue-800">
                Changes are saved to this family record. Family ID remains
                system-generated and cannot be changed.
              </div>
              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
                >
                  {error}
                </p>
              )}

              <LinkedChildrenPanel
                family={editingFamily}
                state={childrenByFamilyId[editingFamily.id]}
                onRefresh={() => void loadLinkedChildren(editingFamily.id)}
              />

              <section className="flex flex-col gap-4 rounded-xl border border-slate-100 bg-slate-50 p-4 sm:flex-row sm:items-center">
                {editPhotoPreview || draft.photo_url ? (
                  <Image
                    src={editPhotoPreview || draft.photo_url || ""}
                    alt={`${editingFamily.family_id} family photo`}
                    width={112}
                    height={112}
                    unoptimized
                    className="h-28 w-28 rounded-xl border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="flex h-28 w-28 items-center justify-center rounded-xl bg-blue-50 text-[#17447A]">
                    <Users size={32} />
                  </div>
                )}
                <div className="flex-1 space-y-2 text-sm font-medium text-slate-600">
                  <label htmlFor="edit-family-photo-upload">Family Photo</label>
                  <input
                    ref={editPhotoInputRef}
                    id="edit-family-photo-upload"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={savingEdit}
                    onChange={handleEditPhotoChange}
                    className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-[#061D42] file:px-4 file:py-2 file:text-xs file:font-bold file:text-white hover:file:bg-blue-900"
                  />
                  <span className="block text-xs font-normal text-slate-400">
                    JPG, PNG or WEBP · max 2 MB
                  </span>
                  {editPhotoPreview || draft.photo_url ? (
                    <button
                      type="button"
                      onClick={removeEditPhoto}
                      disabled={savingEdit}
                      className="rounded-md border border-red-200 px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      Remove Family Photo
                    </button>
                  ) : null}
                  <span className="block text-xs font-normal text-slate-400">
                    Changes are saved with Save Changes. Existing photo files are
                    retained.
                  </span>
                </div>
              </section>

              <fieldset disabled={savingEdit} className="grid gap-4 md:grid-cols-2">
                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Admission Date</span>
                  <input
                    type="date"
                    max={new Date().toISOString().slice(0, 10)}
                    disabled={savingEdit}
                    value={draft.admission_date}
                    onChange={(event) =>
                      updateDraftField("admission_date", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Father Name</span>
                  <input
                    value={draft.father_name}
                    onChange={(event) =>
                      updateDraftField("father_name", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Father CNIC</span>
                  <input
                    value={draft.father_cnic}
                    onChange={(event) =>
                      updateDraftField("father_cnic", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Father Mobile</span>
                  <input
                    value={draft.father_mobile}
                    onChange={(event) =>
                      updateDraftField("father_mobile", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Father WhatsApp</span>
                  <input
                    value={draft.father_whatsapp}
                    onChange={(event) =>
                      updateDraftField("father_whatsapp", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Father Email</span>
                  <input
                    type="email"
                    value={draft.father_email}
                    onChange={(event) =>
                      updateDraftField("father_email", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600 md:col-span-2">
                  <span>Father Address</span>
                  <textarea
                    value={draft.father_address}
                    onChange={(event) =>
                      updateDraftField("father_address", event.target.value)
                    }
                    className="min-h-24 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Father Occupation</span>
                  <input
                    value={draft.father_occupation}
                    onChange={(event) =>
                      updateDraftField("father_occupation", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Mother Name</span>
                  <input
                    value={draft.mother_name}
                    onChange={(event) =>
                      updateDraftField("mother_name", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Mother CNIC</span>
                  <input
                    value={draft.mother_cnic}
                    onChange={(event) =>
                      updateDraftField("mother_cnic", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Mother Mobile</span>
                  <input
                    value={draft.mother_mobile}
                    onChange={(event) =>
                      updateDraftField("mother_mobile", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Mother WhatsApp</span>
                  <input
                    value={draft.mother_whatsapp}
                    onChange={(event) =>
                      updateDraftField("mother_whatsapp", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600">
                  <span>Mother Occupation</span>
                  <input
                    value={draft.mother_occupation}
                    onChange={(event) =>
                      updateDraftField("mother_occupation", event.target.value)
                    }
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>

                <label className="space-y-2 text-sm font-medium text-slate-600 md:col-span-2">
                  <span>Mother Address</span>
                  <textarea
                    value={draft.mother_address}
                    onChange={(event) =>
                      updateDraftField("mother_address", event.target.value)
                    }
                    className="min-h-24 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-[#17447A] focus:ring-4 focus:ring-blue-50"
                  />
                </label>
              </fieldset>

              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={closeEdit}
                  disabled={savingEdit}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-70"
                >
                  {savingEdit && <LoaderCircle size={16} className="animate-spin" />}
                  {savingEdit ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {statusTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm">
          <div
            className="family-action-dialog w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="family-status-title"
            data-prevent-parent-escape
          >
            <div className="flex items-start gap-3">
              <div className="rounded-full bg-amber-100 p-2 text-amber-700">
                <AlertCircle size={20} />
              </div>
              <div className="flex-1">
                <h3
                  id="family-status-title"
                  className="text-xl font-extrabold text-[#061D42]"
                >
                  {statusTarget.is_active ? "Deactivate family" : "Activate family"}
                </h3>
                <p className="mt-2 text-sm text-slate-600">
                  {statusTarget.is_active
                    ? `Do you want to mark ${statusTarget.family_id} as inactive?`
                    : `Do you want to mark ${statusTarget.family_id} as active?`}
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-xl border border-slate-100 bg-slate-50 p-4 text-sm">
              <p className="font-bold text-[#061D42]">{statusTarget.family_id}</p>
              <p className="mt-1 text-slate-600">
                {displayValue(statusTarget.father_name)} ·{" "}
                {displayValue(statusTarget.mother_name)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Admission date: {formatDate(statusTarget.admission_date)}
              </p>
            </div>

            <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
              The account status will be updated in the family directory after
              confirmation.
            </div>
            {error && (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </p>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                disabled={savingStatus}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmStatusChange}
                disabled={savingStatus}
                className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-70 ${
                  statusTarget.is_active
                    ? "bg-amber-600 hover:bg-amber-500"
                    : "bg-emerald-600 hover:bg-emerald-500"
                }`}
              >
                {savingStatus && (
                  <LoaderCircle size={16} className="animate-spin" />
                )}
                {savingStatus
                  ? "Updating..."
                  : statusTarget.is_active
                  ? "Confirm Deactivate"
                  : "Confirm Activate"}
              </button>
            </div>
          </div>
        </div>
      )}

      {printTarget &&
        printFamily &&
        createPortal(
          <article id="family-print-profile" aria-hidden="true">
            <header className="print-family-header">
              <Image
                src="/logo.png"
                alt=""
                width={58}
                height={58}
                unoptimized
                className="print-family-logo"
              />
              <div>
                <p className="print-family-kicker">Official family record</p>
                <h1>The Creative Schooling System™</h1>
                <p>Parent &amp; Family Management</p>
              </div>
              <div className="print-family-date">
                <span>Print date</span>
                <strong>{formatPrintDate(new Date().toISOString())}</strong>
              </div>
            </header>

            <section className="print-family-card">
              {printFamily.photo_url ? (
                <Image
                  src={printFamily.photo_url}
                  alt={`${printFamily.family_id} family`}
                  width={94}
                  height={94}
                  unoptimized
                  className="print-family-photo"
                />
              ) : (
                <div className="print-family-photo print-family-initials">
                  {printFamily.family_id.slice(0, 2).toUpperCase()}
                </div>
              )}

              <div className="print-family-intro">
                <h2>{printFamily.family_id}</h2>
                <p>
                  {printFamily.is_active
                    ? "Active family record"
                    : "Inactive family record"}
                </p>
                <p>
                  Admission date:{" "}
                  <strong>{formatDate(printFamily.admission_date)}</strong>
                </p>
                <p>
                  Total children:{" "}
                  <strong>
                    {printFamily.total_children ?? printChildren.length}
                  </strong>
                </p>
              </div>
              <div className="print-family-status">
                <span>{printFamily.is_active ? "Active" : "Inactive"}</span>
                <small>{formatDate(printFamily.updated_at)}</small>
              </div>
            </section>

            <div className="print-family-grid">
              <section className="print-section">
                <h3>Father Details</h3>
                <dl>
                  <div className="print-field">
                    <dt>Name</dt>
                    <dd>{displayValue(printFamily.father_name)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>CNIC</dt>
                    <dd>{displayValue(printFamily.father_cnic)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>Mobile</dt>
                    <dd>{displayValue(printFamily.father_mobile)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>WhatsApp</dt>
                    <dd>{displayValue(printFamily.father_whatsapp)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>Email</dt>
                    <dd>{displayValue(printFamily.father_email)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>Occupation</dt>
                    <dd>{displayValue(printFamily.father_occupation)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>Address</dt>
                    <dd>{displayValue(printFamily.father_address)}</dd>
                  </div>
                </dl>
              </section>

              <section className="print-section">
                <h3>Mother Details</h3>
                <dl>
                  <div className="print-field">
                    <dt>Name</dt>
                    <dd>{displayValue(printFamily.mother_name)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>CNIC</dt>
                    <dd>{displayValue(printFamily.mother_cnic)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>Mobile</dt>
                    <dd>{displayValue(printFamily.mother_mobile)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>WhatsApp</dt>
                    <dd>{displayValue(printFamily.mother_whatsapp)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>Occupation</dt>
                    <dd>{displayValue(printFamily.mother_occupation)}</dd>
                  </div>
                  <div className="print-field">
                    <dt>Address</dt>
                    <dd>{displayValue(printFamily.mother_address)}</dd>
                  </div>
                </dl>
              </section>
            </div>

            <section className="print-family-children">
              <h3>Linked Children</h3>
              <table className="print-family-children-table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Student ID</th>
                    <th>Student Name</th>
                    <th>Class</th>
                    <th>Section</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {printChildren.length === 0 ? (
                    <tr>
                      <td colSpan={6}>
                        No students linked to this family yet.
                      </td>
                    </tr>
                  ) : (
                    printChildren.map((student, index) => (
                      <tr key={student.id}>
                        <td>{index + 1}</td>
                        <td>{displayValue(student.admission_number)}</td>
                        <td>{displayValue(student.student_name)}</td>
                        <td>{displayValue(student.class_name)}</td>
                        <td>{displayValue(student.section_name)}</td>
                        <td>
                          {displayValue(student.student_status).replaceAll(
                            "_",
                            " "
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>

            <footer className="print-family-signatures">
              <div>
                <span>Father / Guardian Signature</span>
                <i />
              </div>
              <div>
                <span>Mother / Guardian Signature</span>
                <i />
              </div>
              <div>
                <span>School Representative</span>
                <i />
              </div>
            </footer>
          </article>,
          printTarget
        )}

      {printTarget &&
        directoryPreview.length > 0 &&
        createPortal(
          <article id="family-directory-print" aria-hidden="true">
            <header className="print-directory-header">
              <Image
                src="/logo.png"
                alt=""
                width={58}
                height={58}
                unoptimized
                className="print-family-logo"
              />
              <div>
                <p className="print-family-kicker">Family directory</p>
                <h1>The Creative Schooling System™</h1>
                <p>Parent &amp; Family Management</p>
              </div>
              <div className="print-family-date">
                <span>Generated</span>
                <strong>{formatPrintDate(new Date().toISOString())}</strong>
              </div>
            </header>

            <table className="print-directory-table">
              <thead>
                <tr>
                  <th>Photo</th>
                  <th>Family ID</th>
                  <th>Father</th>
                  <th>Mother</th>
                  <th>Admission</th>
                  <th>Contact</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {directoryPreview.map((family) => (
                  <tr key={family.id}>
                    <td>
                      {family.photo_url ? (
                        <Image
                          src={family.photo_url}
                          alt=""
                          width={38}
                          height={38}
                          unoptimized
                          className="print-directory-photo"
                        />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{family.family_id}</td>
                    <td>{displayValue(family.father_name)}</td>
                    <td>{displayValue(family.mother_name)}</td>
                    <td>{formatDate(family.admission_date)}</td>
                    <td>
                      Father: {displayValue(family.father_mobile)}
                      <br />
                      Mother: {displayValue(family.mother_mobile)}
                      {family.father_email && (
                        <>
                          <br />
                          {family.father_email}
                        </>
                      )}
                    </td>
                    <td>{family.is_active ? "Active" : "Inactive"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>,
          printTarget
        )}
    </div>
  );
}