"use client";

import Image from "next/image";
import {
  Check,
  ImagePlus,
  LoaderCircle,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

type FamilyForm = {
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

const INITIAL_FORM: FamilyForm = {
  admission_date: new Date().toISOString().slice(0, 10),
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
};

const MAX_PHOTO_SIZE = 2 * 1024 * 1024;

const ALLOWED_PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#17447A] focus:ring-4 focus:ring-blue-50 disabled:bg-slate-50";

export default function FamilyRegistrationForm({
  onClose,
  onRegistered,
}: {
  onClose: () => void;
  onRegistered: () => void;
}) {
  const [form, setForm] = useState<FamilyForm>(INITIAL_FORM);

  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [registeredFamilyId, setRegisteredFamilyId] = useState("");

  const photoInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLElement>(null);
  const photoPreviewUrlRef = useRef("");

  useEffect(() => {
    return () => {
      if (photoPreviewUrlRef.current) {
        URL.revokeObjectURL(photoPreviewUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const activeDialog = dialog;

    const previouslyFocused = document.activeElement as HTMLElement | null;
    const focusableSelector =
      'button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const focusable = dialog.querySelectorAll<HTMLElement>(focusableSelector);
    focusable[0]?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        if (!loading) onClose();
        return;
      }

      if (event.key !== "Tab") return;
      const currentFocusable = activeDialog.querySelectorAll<HTMLElement>(focusableSelector);
      if (!currentFocusable.length) {
        event.preventDefault();
        return;
      }

      const first = currentFocusable[0];
      const last = currentFocusable[currentFocusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [loading, onClose]);

  function updateField(field: keyof FamilyForm, value: string) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  function formatCnic(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 13);

    if (digits.length <= 5) return digits;

    if (digits.length <= 12) {
      return `${digits.slice(0, 5)}-${digits.slice(5)}`;
    }

    return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
  }

  function handlePhotoChange(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const selectedFile = event.target.files?.[0];

    if (!selectedFile) return;

    setError("");

    if (!ALLOWED_PHOTO_TYPES.includes(selectedFile.type)) {
      setError("Only JPG, PNG and WEBP photos are allowed.");

      event.target.value = "";
      return;
    }

    if (selectedFile.size <= 0 || selectedFile.size > MAX_PHOTO_SIZE) {
      setError("Family photo must be smaller than or equal to 2 MB.");

      event.target.value = "";
      return;
    }

    if (photoPreviewUrlRef.current) {
      URL.revokeObjectURL(photoPreviewUrlRef.current);
    }

    photoPreviewUrlRef.current = URL.createObjectURL(selectedFile);
    setPhotoPreview(photoPreviewUrlRef.current);
    setPhoto(selectedFile);
  }

  function removePhoto() {
    setPhoto(null);
    setPhotoPreview("");
    if (photoPreviewUrlRef.current) {
      URL.revokeObjectURL(photoPreviewUrlRef.current);
      photoPreviewUrlRef.current = "";
    }

    if (photoInputRef.current) {
      photoInputRef.current.value = "";
    }
  }

  async function uploadFamilyPhoto(): Promise<string | null> {
    if (!photo) return null;

    const photoData = new FormData();
    photoData.append("photo", photo);

    const response = await fetch("/api/families/photo", {
      method: "POST",
      body: photoData,
    });

    const result = (await response.json()) as {
      error?: string;
      photo_url?: string;
    };

    if (!response.ok) {
      throw new Error(result.error || "Family photo upload failed.");
    }

    if (!result.photo_url) {
      throw new Error("Photo URL was not returned by the server.");
    }

    return result.photo_url;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading || registeredFamilyId) return;

    setError("");

    if (!form.father_name.trim() && !form.mother_name.trim()) {
      setError("Please enter at least Father Name or Mother Name.");
      return;
    }

    setLoading(true);

    try {
      let photoUrl: string | null = null;

      if (photo) {
        photoUrl = await uploadFamilyPhoto();
      }

      const response = await fetch("/api/families", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...form,

          admission_date: form.admission_date || null,

          photo_url: photoUrl,

          father_name: form.father_name.trim(),
          father_cnic: form.father_cnic.trim(),
          father_mobile: form.father_mobile.trim(),
          father_whatsapp: form.father_whatsapp.trim(),
          father_email: form.father_email.trim().toLowerCase(),
          father_address: form.father_address.trim(),
          father_occupation: form.father_occupation.trim(),

          mother_name: form.mother_name.trim(),
          mother_cnic: form.mother_cnic.trim(),
          mother_mobile: form.mother_mobile.trim(),
          mother_whatsapp: form.mother_whatsapp.trim(),
          mother_address: form.mother_address.trim(),
          mother_occupation: form.mother_occupation.trim(),
        }),
      });

      const result = (await response.json()) as {
        error?: string;
        message?: string;
        family?: {
          id: string;
          family_id: string;
        };
      };

      if (!response.ok) {
        throw new Error(result.error || "Family registration failed.");
      }

      if (!result.family?.family_id) {
        throw new Error("Family ID was not returned by the server.");
      }

      setRegisteredFamilyId(result.family.family_id);

      onRegistered();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "An unexpected error occurred."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-2 backdrop-blur-sm sm:p-5">
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="family-registration-title"
        data-prevent-parent-escape
        className="family-action-dialog flex max-h-[96vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-[#F8FAFC] shadow-2xl"
      >
        {/* HEADER */}
        <header className="flex shrink-0 items-start justify-between border-b border-slate-100 bg-white px-5 py-4 sm:px-7">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#17447A]">
              Families · Management
            </p>

            <h2
              id="family-registration-title"
              className="mt-1 text-xl font-bold text-[#061D42]"
            >
              Register a Family
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              Enter the family and parent information.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close family registration"
            className="rounded-full p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
          >
            <X size={19} />
          </button>
        </header>

        <form onSubmit={submit} className="min-h-0 overflow-y-auto">
          <div className="space-y-5 p-5 sm:p-7">

            {/* ERROR MESSAGE */}
            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </p>
            )}

            {/* SUCCESS MESSAGE */}
            {registeredFamilyId && (
              <div
                role="status"
                className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5"
              >
                <div className="flex items-center gap-2 text-emerald-800">
                  <Check size={20} />

                  <p className="font-bold">
                    Family registered successfully!
                  </p>
                </div>

                <p className="mt-3 text-xs text-emerald-700">
                  Generated Family ID
                </p>

                <p className="mt-1 text-2xl font-bold tracking-wide text-[#061D42]">
                  {registeredFamilyId}
                </p>

                <p className="mt-2 text-xs text-emerald-700">
                  Please save this Family ID for future reference.
                </p>
              </div>
            )}

            {!registeredFamilyId && (
              <>
                {/* FAMILY INFORMATION */}
                <section className="rounded-2xl border border-slate-100 bg-white p-4 sm:p-5">
                  <SectionHeading title="Family Information" />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Family ID">
                      <input
                        readOnly
                        value="Auto-generated after registration"
                        className={`${inputClass} bg-slate-50 text-slate-500`}
                      />
                    </Field>

                    <Field label="Admission Date">
                      <input
                        type="date"
                        disabled={loading}
                        value={form.admission_date}
                        max={new Date().toISOString().slice(0, 10)}
                        onChange={(event) =>
                          updateField("admission_date", event.target.value)
                        }
                        className={inputClass}
                      />
                    </Field>
                  </div>
                </section>

                {/* FAMILY PHOTO */}
                <section className="rounded-2xl border border-slate-100 bg-white p-4 sm:p-5">
                  <SectionHeading title="Family Photo" />

                  <div className="flex flex-col gap-5 sm:flex-row sm:items-center">

                    {/* PHOTO PREVIEW */}
                    <div className="flex h-36 w-36 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50">
                      {photoPreview ? (
                        <Image
                          src={photoPreview}
                          alt="Family photo preview"
                          width={144}
                          height={144}
                          unoptimized
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="text-center text-slate-400">
                          <ImagePlus
                            size={35}
                            className="mx-auto"
                          />

                          <p className="mt-2 text-xs font-medium">
                            No Photo
                          </p>
                        </div>
                      )}
                    </div>

                    {/* PHOTO CONTROLS */}
                    <div className="flex-1">
                      <input
                        ref={photoInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={loading}
                        onChange={handlePhotoChange}
                        className="hidden"
                        id="family-photo-upload"
                      />

                      <div className="flex flex-wrap gap-2">
                        <label
                          htmlFor="family-photo-upload"
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#061D42] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#12366D] ${
                            loading
                              ? "pointer-events-none opacity-50"
                              : ""
                          }`}
                        >
                          <Upload size={16} />

                          {photo ? "Change Photo" : "Choose Photo"}
                        </label>

                        {photo && (
                          <button
                            type="button"
                            disabled={loading}
                            onClick={removePhoto}
                            className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                          >
                            <Trash2 size={16} />

                            Remove
                          </button>
                        )}
                      </div>

                      <p className="mt-3 text-xs leading-5 text-slate-500">
                        Supported formats: JPG, PNG and WEBP.
                      </p>

                      <p className="text-xs text-slate-500">
                        Maximum file size: 2 MB.
                      </p>

                      {photo && (
                        <p className="mt-2 break-all text-xs font-medium text-emerald-700">
                          Selected: {photo.name}
                        </p>
                      )}

                      <p className="mt-2 text-xs text-slate-400">
                        Family photo is optional.
                      </p>
                    </div>
                  </div>
                </section>

                {/* FATHER INFORMATION */}
                <section className="rounded-2xl border border-slate-100 bg-white p-4 sm:p-5">
                  <SectionHeading title="Father Information" />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Father Name">
                      <input
                        maxLength={200}
                        disabled={loading}
                        value={form.father_name}
                        onChange={(event) =>
                          updateField("father_name", event.target.value)
                        }
                        placeholder="Enter father name"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Father CNIC">
                      <input
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={15}
                        disabled={loading}
                        value={form.father_cnic}
                        onChange={(event) =>
                          updateField(
                            "father_cnic",
                            formatCnic(event.target.value)
                          )
                        }
                        placeholder="00000-0000000-0"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Father Mobile">
                      <input
                        type="tel"
                        maxLength={30}
                        disabled={loading}
                        value={form.father_mobile}
                        onChange={(event) =>
                          updateField("father_mobile", event.target.value)
                        }
                        placeholder="03XXXXXXXXX"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Father WhatsApp">
                      <input
                        type="tel"
                        maxLength={30}
                        disabled={loading}
                        value={form.father_whatsapp}
                        onChange={(event) =>
                          updateField("father_whatsapp", event.target.value)
                        }
                        placeholder="03XXXXXXXXX"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Father Email (Optional)">
                      <input
                        type="email"
                        maxLength={254}
                        disabled={loading}
                        value={form.father_email}
                        onChange={(event) =>
                          updateField("father_email", event.target.value)
                        }
                        placeholder="father@example.com"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Father Occupation">
                      <input
                        maxLength={150}
                        disabled={loading}
                        value={form.father_occupation}
                        onChange={(event) =>
                          updateField("father_occupation", event.target.value)
                        }
                        placeholder="Enter occupation"
                        className={inputClass}
                      />
                    </Field>

                    <div className="sm:col-span-2">
                      <Field label="Father Address">
                        <textarea
                          rows={2}
                          maxLength={1000}
                          disabled={loading}
                          value={form.father_address}
                          onChange={(event) =>
                            updateField("father_address", event.target.value)
                          }
                          placeholder="Enter father's address"
                          className={`${inputClass} resize-y`}
                        />
                      </Field>
                    </div>
                  </div>
                </section>

                {/* MOTHER INFORMATION */}
                <section className="rounded-2xl border border-slate-100 bg-white p-4 sm:p-5">
                  <SectionHeading title="Mother Information" />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="Mother Name">
                      <input
                        maxLength={200}
                        disabled={loading}
                        value={form.mother_name}
                        onChange={(event) =>
                          updateField("mother_name", event.target.value)
                        }
                        placeholder="Enter mother name"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Mother CNIC">
                      <input
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={15}
                        disabled={loading}
                        value={form.mother_cnic}
                        onChange={(event) =>
                          updateField(
                            "mother_cnic",
                            formatCnic(event.target.value)
                          )
                        }
                        placeholder="00000-0000000-0"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Mother Mobile">
                      <input
                        type="tel"
                        maxLength={30}
                        disabled={loading}
                        value={form.mother_mobile}
                        onChange={(event) =>
                          updateField("mother_mobile", event.target.value)
                        }
                        placeholder="03XXXXXXXXX"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Mother WhatsApp">
                      <input
                        type="tel"
                        maxLength={30}
                        disabled={loading}
                        value={form.mother_whatsapp}
                        onChange={(event) =>
                          updateField("mother_whatsapp", event.target.value)
                        }
                        placeholder="03XXXXXXXXX"
                        className={inputClass}
                      />
                    </Field>

                    <Field label="Mother Occupation">
                      <input
                        maxLength={150}
                        disabled={loading}
                        value={form.mother_occupation}
                        onChange={(event) =>
                          updateField("mother_occupation", event.target.value)
                        }
                        placeholder="Enter occupation"
                        className={inputClass}
                      />
                    </Field>

                    <div className="sm:col-span-2">
                      <Field label="Mother Address">
                        <textarea
                          rows={2}
                          maxLength={1000}
                          disabled={loading}
                          value={form.mother_address}
                          onChange={(event) =>
                            updateField("mother_address", event.target.value)
                          }
                          placeholder="Enter mother's address"
                          className={`${inputClass} resize-y`}
                        />
                      </Field>
                    </div>
                  </div>
                </section>

                <p className="text-xs text-slate-400">
                  At least one parent name is required. Father Email is
                  optional. Mother Email is not included.
                </p>
              </>
            )}
          </div>

          {/* FOOTER */}
          <footer className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-100 bg-white px-5 py-4 sm:px-7">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              {registeredFamilyId ? "Close" : "Cancel"}
            </button>

            {!registeredFamilyId && (
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-2 rounded-xl bg-[#061D42] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#12366D] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? (
                  <LoaderCircle size={16} className="animate-spin" />
                ) : (
                  <Check size={16} />
                )}

                {loading
                  ? photo
                    ? "Uploading & Registering..."
                    : "Registering..."
                  : "Register Family"}
              </button>
            )}
          </footer>
        </form>
      </section>
    </div>
  );
}

function SectionHeading({ title }: { title: string }) {
  return (
    <div className="mb-4 flex items-center gap-2">
      <span className="h-5 w-1 rounded-full bg-[#FFA928]" />

      <h3 className="text-sm font-bold text-[#061D42]">
        {title}
      </h3>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-slate-600">
        {label}
      </span>

      {children}
    </label>
  );
}