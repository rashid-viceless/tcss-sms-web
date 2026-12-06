
"use client";

import {
  Camera,
  Check,
  Eye,
  EyeOff,
  LoaderCircle,
  X,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useState, type FormEvent } from "react";
import {
  calculateAge,
  formatCnicInput,
  normalizePakistaniCnic,
  normalizePakistaniMobile,
} from "@/lib/teacher-details";

type TeacherForm = {
  employee_number: string;
  first_name: string;
  last_name: string;
  father_husband_name: string;
  gender: string;
  date_of_birth: string;
  phone: string;
  whatsapp_number: string;
  cnic_number: string;
  education: string;
  education_other: string;
  email: string;
  password: string;
  address: string;
  joining_date: string;
  employment_type: string;
  base_salary: string;
};

const MAX_PHOTO_SIZE = 2 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-[#17447A] focus:ring-4 focus:ring-blue-50";

export default function TeachersRegistrationForm({
  onClose,
  onRegistered,
}: {
  onClose: () => void;
  onRegistered: () => void;
}) {
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [today] = useState(() => new Date().toISOString().slice(0, 10));
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [education, setEducation] = useState("");
  const [registered, setRegistered] = useState(false);
  const [registeredUserId, setRegisteredUserId] = useState("");

  // Only update age when date of birth changes.
  // Ordinary typing does not trigger a React render.
  const age = calculateAge(dateOfBirth);

  useEffect(() => {
    return () => {
      if (photoPreview) {
        URL.revokeObjectURL(photoPreview);
      }
    };
  }, [photoPreview]);

  function selectPhoto(file: File | null) {
    setError("");

    if (!file) {
      setPhotoPreview("");
      setPhoto(null);
      return;
    }

    if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
      setPhotoPreview("");
      setPhoto(null);
      setError("Only JPG, PNG and WEBP photos are allowed.");
      return;
    }

    if (file.size <= 0 || file.size > MAX_PHOTO_SIZE) {
      setPhotoPreview("");
      setPhoto(null);
      setError("Photo must be smaller than 2 MB.");
      return;
    }

    setPhotoPreview(URL.createObjectURL(file));
    setPhoto(file);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading || registered) return;

    setMessage("");
    setError("");

    // Read all fields directly from the form.
    // No React state update is needed for every keystroke.
    const data = new FormData(event.currentTarget);
    const read = (name: string) => String(data.get(name) ?? "");

    const form: TeacherForm = {
      employee_number: read("employee_number"),
      first_name: read("first_name"),
      last_name: read("last_name"),
      father_husband_name: read("father_husband_name"),
      gender: read("gender"),
      date_of_birth: read("date_of_birth"),
      phone: read("phone"),
      whatsapp_number: read("whatsapp_number"),
      cnic_number: read("cnic_number"),
      education: read("education"),
      education_other: read("education_other"),
      email: read("email"),
      password: read("password"),
      address: read("address"),
      joining_date: read("joining_date"),
      employment_type: read("employment_type"),
      base_salary: read("base_salary"),
    };

    const employeeNumber = form.employee_number.trim();
    const firstName = form.first_name.trim();
    const lastName = form.last_name.trim();
    const fatherHusbandName = form.father_husband_name.trim();
    const phone = form.phone.trim();
    const email = form.email.trim().toLowerCase();
    const address = form.address.trim();

    if (
      !employeeNumber ||
      !firstName ||
      !fatherHusbandName ||
      !form.gender ||
      !phone ||
      !email ||
      !form.password
    ) {
      setError("Complete all required fields before registering.");
      return;
    }

    if (form.password.length < 8) {
      setError("Initial password must contain at least 8 characters.");
      return;
    }

    if (form.password.length > 72) {
      setError("Initial password cannot exceed 72 characters.");
      return;
    }

    if (fatherHusbandName.length > 200) {
      setError("Father / Husband Name cannot exceed 200 characters.");
      return;
    }

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      phone.replace(/\D/g, "").length < 7
    ) {
      setError("Enter a valid email address and phone number.");
      return;
    }

    if (
      form.whatsapp_number.trim() &&
      !normalizePakistaniMobile(form.whatsapp_number)
    ) {
      setError("Enter a valid Pakistani WhatsApp mobile number.");
      return;
    }

    if (
      form.cnic_number.trim() &&
      !normalizePakistaniCnic(form.cnic_number)
    ) {
      setError("CNIC must be in 00000-0000000-0 format.");
      return;
    }

    const normalizedEducation =
      form.education === "Other"
        ? form.education_other.trim()
        : form.education;

    if (normalizedEducation.length > 100) {
      setError("Education qualification cannot exceed 100 characters.");
      return;
    }

    if (form.date_of_birth > today || form.joining_date > today) {
      setError("Dates cannot be in the future.");
      return;
    }

    const salaryText = form.base_salary.trim();
    const salary = Number(salaryText);

    if (
      !/^\d+(\.\d{1,2})?$/.test(salaryText) ||
      !Number.isFinite(salary) ||
      salary < 0 ||
      salary > 1_000_000_000
    ) {
      setError("Enter a valid salary with no more than two decimal places.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/teachers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          employee_number: employeeNumber,
          first_name: firstName,
          last_name: lastName,
          father_husband_name: fatherHusbandName,
          phone,
          whatsapp_number: form.whatsapp_number.trim()
            ? normalizePakistaniMobile(form.whatsapp_number)
            : null,
          cnic_number: form.cnic_number.trim()
            ? normalizePakistaniCnic(form.cnic_number)
            : null,
          education: normalizedEducation || null,
          email,
          address,
          date_of_birth: form.date_of_birth || null,
          joining_date: form.joining_date || null,
          base_salary: salary,
        }),
      });

      const result = (await response.json()) as {
        error?: string;
        message?: string;
        user_id?: string;
      };

      if (!response.ok) {
        throw new Error(result.error || "Teacher registration failed.");
      }

      if (!result.user_id) {
        throw new Error("The new teacher account ID was not returned.");
      }

      setRegistered(true);
      setRegisteredUserId(result.user_id);

      if (photo) {
        const photoData = new FormData();
        photoData.append("user_id", result.user_id);
        photoData.append("photo", photo);

        const photoResponse = await fetch("/api/teachers/photo", {
          method: "POST",
          body: photoData,
        });

        const photoResult = (await photoResponse.json()) as {
          error?: string;
        };

        if (!photoResponse.ok) {
          setMessage(
            "Teacher account and registration succeeded; profile photo upload needs attention."
          );
          setError(
            photoResult.error || "The profile photo could not be uploaded."
          );
          onRegistered();
          return;
        }
      }

      setMessage(result.message || "Teacher account created successfully.");

      onRegistered();
      onClose();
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

  async function retryPhotoUpload() {
    if (!registeredUserId || !photo || loading) return;

    setLoading(true);
    setError("");

    try {
      const photoData = new FormData();
      photoData.append("user_id", registeredUserId);
      photoData.append("photo", photo);

      const response = await fetch("/api/teachers/photo", {
        method: "POST",
        body: photoData,
      });

      const result = (await response.json()) as {
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          result.error || "The profile photo could not be uploaded."
        );
      }

      setMessage("Teacher profile photo uploaded successfully.");
      onRegistered();
      onClose();
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "The profile photo could not be uploaded."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/60 p-2 sm:p-5">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="registration-title"
        className="flex max-h-[96dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl bg-[#F8FAFC] shadow-2xl"
      >
        <header className="flex shrink-0 items-start justify-between border-b border-slate-100 bg-white px-5 py-4 sm:px-7">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#17447A]">
              People · Directory
            </p>
            <h2
              id="registration-title"
              className="mt-1 text-xl font-bold text-[#061D42]"
            >
              Add a teacher
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Enter personal, contact, login and employment information.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            aria-label="Close registration form"
            className="rounded-full p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-40"
          >
            <X size={19} />
          </button>
        </header>

        <form
          onSubmit={submit}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          <div className="space-y-5 p-5 sm:p-7">
            {message && (
              <p
                role="status"
                className="rounded-xl border border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800"
              >
                {message}
              </p>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700"
              >
                {error}
              </p>
            )}

            {/* Personal information */}
            <section className="rounded-2xl border border-slate-100 bg-white p-4 sm:p-5">
              <div className="mb-4 flex items-center gap-2">
                <span className="h-5 w-1 rounded-full bg-[#FFA928]" />
                <h3 className="text-sm font-bold text-[#061D42]">
                  Personal information
                </h3>
              </div>

              <div className="mb-5 flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 p-4">
                <div className="flex h-16 w-16 items-center justify-center overflow-hidden rounded-full bg-white text-slate-400 ring-1 ring-slate-200">
                  {photoPreview ? (
                    <Image
                      src={photoPreview}
                      alt="Selected teacher profile"
                      width={64}
                      height={64}
                      unoptimized
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <Camera size={22} />
                  )}
                </div>

                <div className="min-w-[180px] flex-1">
                  <p className="text-xs font-semibold text-slate-700">
                    Profile photo
                  </p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    JPG, PNG or WEBP · max 2 MB
                  </p>
                </div>

                <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  Choose photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={loading || registered}
                    className="sr-only"
                    onChange={(event) => {
                      selectPhoto(event.target.files?.[0] || null);
                      event.currentTarget.value = "";
                    }}
                  />
                </label>

                {photo && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhoto(null);
                      setPhotoPreview("");
                    }}
                    disabled={loading}
                    className="rounded-lg px-2 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
                  >
                    Remove
                  </button>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Employee number *">
                  <input
                    name="employee_number"
                    required
                    maxLength={50}
                    disabled={loading || registered}
                    defaultValue=""
                    placeholder="TCSS-T-001"
                    className={inputClass}
                  />
                </Field>

                <Field label="First name *">
                  <input
                    name="first_name"
                    required
                    maxLength={100}
                    disabled={loading || registered}
                    defaultValue=""
                    className={inputClass}
                  />
                </Field>

                <Field label="Last name">
                  <input
                    name="last_name"
                    maxLength={100}
                    disabled={loading || registered}
                    defaultValue=""
                    className={inputClass}
                  />
                </Field>

                <Field label="Father / Husband Name *">
                  <input
                    name="father_husband_name"
                    required
                    maxLength={200}
                    disabled={loading || registered}
                    defaultValue=""
                    className={inputClass}
                  />
                </Field>

                <Field label="Gender *">
                  <select
                    name="gender"
                    required
                    disabled={loading || registered}
                    defaultValue=""
                    className={inputClass}
                  >
                    <option value="">Select gender</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="other">Other</option>
                  </select>
                </Field>

                <Field label="Date of birth">
                  <input
                    name="date_of_birth"
                    type="date"
                    max={today || undefined}
                    disabled={loading || registered}
                    defaultValue=""
                    onChange={(event) =>
                      setDateOfBirth(event.target.value)
                    }
                    className={inputClass}
                  />
                </Field>

                <Field label="Age (automatic)">
                  <input
                    readOnly
                    value={age === null ? "" : `${age} years`}
                    placeholder="Calculated from date of birth"
                    aria-label="Age automatically calculated from date of birth"
                    className={`${inputClass} bg-slate-50 text-slate-500`}
                  />
                </Field>

                <Field label="CNIC Number">
                  <input
                    name="cnic_number"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={15}
                    disabled={loading || registered}
                    defaultValue=""
                    onChange={(event) => {
                      const formatted = formatCnicInput(
                        event.target.value
                      );
                      event.target.value = formatted;
                    }}
                    placeholder="00000-0000000-0"
                    className={inputClass}
                  />
                </Field>

                <Field label="Education">
                  <select
                    name="education"
                    disabled={loading || registered}
                    defaultValue=""
                    onChange={(event) =>
                      setEducation(event.target.value)
                    }
                    className={inputClass}
                  >
                    <option value="">Select qualification</option>
                    <option value="Matric">Matric</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Bachelor">Bachelor</option>
                    <option value="Master">Master</option>
                    <option value="MPhil">MPhil</option>
                    <option value="PhD">PhD</option>
                    <option value="Other">Other</option>
                  </select>
                </Field>

                <div className={education === "Other" ? "" : "hidden"}>
                  <Field label="Other qualification">
                    <input
                      name="education_other"
                      required={education === "Other"}
                      maxLength={100}
                      disabled={loading || registered}
                      defaultValue=""
                      placeholder="Enter qualification"
                      className={inputClass}
                    />
                  </Field>
                </div>
              </div>
            </section>

            {/* Contact information */}
            <section className="rounded-2xl border border-slate-100 bg-white p-4 sm:p-5">
              <div className="mb-4 flex items-center gap-2">
                <span className="h-5 w-1 rounded-full bg-[#FFA928]" />
                <h3 className="text-sm font-bold text-[#061D42]">
                  Contact information
                </h3>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Phone number *">
                  <input
                    name="phone"
                    required
                    type="tel"
                    maxLength={30}
                    disabled={loading || registered}
                    defaultValue=""
                    placeholder="03XXXXXXXXX"
                    className={inputClass}
                  />
                </Field>

                <Field label="WhatsApp Number">
                  <input
                    name="whatsapp_number"
                    type="tel"
                    maxLength={30}
                    disabled={loading || registered}
                    defaultValue=""
                    placeholder="03XXXXXXXXX or +923XXXXXXXXX"
                    className={inputClass}
                  />
                </Field>

                <Field label="Email address *">
                  <input
                    name="email"
                    required
                    type="email"
                    maxLength={254}
                    disabled={loading || registered}
                    defaultValue=""
                    placeholder="teacher@example.com"
                    className={inputClass}
                  />
                </Field>

                <div className="sm:col-span-2">
                  <Field label="Residential address">
                    <textarea
                      name="address"
                      rows={2}
                      maxLength={1000}
                      disabled={loading || registered}
                      defaultValue=""
                      className={`${inputClass} resize-y`}
                    />
                  </Field>
                </div>
              </div>
            </section>

            {/* Login credentials */}
            <section className="rounded-2xl border border-blue-100 bg-white p-4 sm:p-5">
              <div className="mb-2 flex items-center gap-2">
                <span className="h-5 w-1 rounded-full bg-[#FFA928]" />
                <h3 className="text-sm font-bold text-[#061D42]">
                  Teacher login credentials
                </h3>
              </div>

              <p className="mb-4 text-xs leading-5 text-slate-500">
                Super Admin will create the teacher&apos;s login password.
                The teacher can change this password later.
              </p>

              <Field label="Initial Password *">
                <div className="relative">
                  <input
                    name="password"
                    required
                    type={showPassword ? "text" : "password"}
                    minLength={8}
                    maxLength={72}
                    autoComplete="new-password"
                    disabled={loading || registered}
                    defaultValue=""
                    placeholder="Enter initial login password"
                    className={`${inputClass} pr-12`}
                  />

                  <button
                    type="button"
                    onClick={() =>
                      setShowPassword((previous) => !previous)
                    }
                    disabled={loading || registered}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                    className="absolute inset-y-0 right-3 flex items-center text-slate-500 hover:text-[#061D42]"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </Field>

              <p className="mt-2 text-[11px] text-slate-400">
                Minimum 8 characters. This password is securely handled by
                Supabase Auth and is not saved in the staff profile.
              </p>
            </section>

            {/* Employment information */}
            <section className="rounded-2xl border border-slate-100 bg-white p-4 sm:p-5">
              <div className="mb-4 flex items-center gap-2">
                <span className="h-5 w-1 rounded-full bg-[#FFA928]" />
                <h3 className="text-sm font-bold text-[#061D42]">
                  Employment information
                </h3>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Department">
                  <input
                    readOnly
                    value="Teaching"
                    className={`${inputClass} bg-slate-50 text-slate-500`}
                  />
                </Field>

                <Field label="Designation">
                  <input
                    readOnly
                    value="Teacher"
                    className={`${inputClass} bg-slate-50 text-slate-500`}
                  />
                </Field>

                <Field label="Joining date">
                  <input
                    name="joining_date"
                    type="date"
                    max={today || undefined}
                    disabled={loading || registered}
                    defaultValue=""
                    className={inputClass}
                  />
                </Field>

                <Field label="Employment type *">
                  <select
                    name="employment_type"
                    required
                    disabled={loading || registered}
                    defaultValue="permanent"
                    className={inputClass}
                  >
                    <option value="permanent">Permanent</option>
                    <option value="contract">Contract</option>
                    <option value="part_time">Part time</option>
                    <option value="temporary">Temporary</option>
                  </select>
                </Field>

                <Field label="Monthly base salary (PKR) *">
                  <input
                    name="base_salary"
                    required
                    type="number"
                    min="0"
                    max="1000000000"
                    step="0.01"
                    disabled={loading || registered}
                    defaultValue="0"
                    className={inputClass}
                  />
                </Field>
              </div>
            </section>
          </div>

          <footer className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-white px-5 py-4 sm:px-7">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              {registered ? "Close" : "Cancel"}
            </button>

            {registered && photo && (
              <button
                type="button"
                onClick={() => void retryPhotoUpload()}
                disabled={loading}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                {loading ? "Uploading..." : "Retry photo upload"}
              </button>
            )}

            {!registered && (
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

                {loading ? "Creating account..." : "Create teacher account"}
              </button>
            )}
          </footer>
        </form>
      </section>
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
