"use client";

import Image from "next/image";
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowLeft,
  UserRound,
  Users,
  GraduationCap,
  Camera,
  Upload,
  CalendarDays,
  CheckCircle2,
  AlertCircle,
  Loader2,
  BookOpen,
  User,
  Heart,
} from "lucide-react";

type Section = {
  id: string;
  class_id: string;
  section_name: string;
  capacity: number | null;
};

type SchoolClass = {
  id: string;
  class_name: string;
  class_order: number;
  academic_session_id: string;
  sections: Section[];
};

type Family = {
  id: string;
  family_id: string;
  photo_url: string | null;
  admission_date: string | null;
  father_name: string;
  father_cnic: string | null;
  father_mobile: string | null;
  father_whatsapp: string | null;
  father_address: string | null;
  father_occupation: string | null;
  father_email: string | null;
  mother_name: string | null;
  mother_cnic: string | null;
  mother_mobile: string | null;
  mother_whatsapp: string | null;
  mother_address: string | null;
  mother_occupation: string | null;
  is_active: boolean;
};

type RegistrationData = {
  success: boolean;
  next_roll_number: string;
  academic_session: {
    id: string;
    session_name: string;
    start_date: string;
    end_date: string;
    is_active: boolean;
  };
  classes: SchoolClass[];
  total_classes: number;
  total_sections: number;
  families: Family[];
  total_families: number;
};

type Props = {
  onCancel: () => void;
  onSuccess: () => void;
};

const inputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-amber-500 focus:ring-2 focus:ring-amber-100";

const labelClass =
  "mb-2 block text-sm font-semibold text-slate-700";

function calculateAge(dateOfBirth: string): string {
  if (!dateOfBirth) return "";

  const today = new Date();
  const birthDate = new Date(`${dateOfBirth}T00:00:00`);

  if (Number.isNaN(birthDate.getTime()) || birthDate > today) {
    return "";
  }

  let years = today.getFullYear() - birthDate.getFullYear();
  let months = today.getMonth() - birthDate.getMonth();

  if (today.getDate() < birthDate.getDate()) {
    months--;
  }

  if (months < 0) {
    years--;
    months += 12;
  }

  if (years < 0) return "";

  return `${years} Years, ${months} Months`;
}

export default function StudentsRegistrationForm({
  onCancel,
  onSuccess,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [error, setError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [assignedRollNumber, setAssignedRollNumber] = useState("");

  const [registrationData, setRegistrationData] =
    useState<RegistrationData | null>(null);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [gender, setGender] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [religion, setReligion] = useState("");
  const [admissionDate, setAdmissionDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [studentStatus, setStudentStatus] = useState("active");
  const [address, setAddress] = useState("");

  const [familyId, setFamilyId] = useState("");
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState("");

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");

  const [photoUrl, setPhotoUrl] = useState("");

  useEffect(() => {
    let mounted = true;

    async function loadRegistrationData() {
      try {
        const response = await fetch("/api/students", {
          method: "GET",
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(
            result.error || "Unable to load registration data."
          );
        }

        if (mounted) {
          setRegistrationData(result);
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load registration data."
          );
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    loadRegistrationData();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (!photoFile) {
      const timeout = window.setTimeout(() => setPhotoPreview(""), 0);
      return () => window.clearTimeout(timeout);
    }

    const objectUrl = URL.createObjectURL(photoFile);
    const timeout = window.setTimeout(() => setPhotoPreview(objectUrl), 0);

    return () => {
      window.clearTimeout(timeout);
      URL.revokeObjectURL(objectUrl);
    };
  }, [photoFile]);

  const selectedClass = useMemo(
    () =>
      registrationData?.classes.find(
        (item) => item.id === classId
      ) || null,
    [registrationData, classId]
  );

  const selectedFamily = useMemo(
    () =>
      registrationData?.families.find(
        (item) => item.id === familyId
      ) || null,
    [registrationData, familyId]
  );

  const age = useMemo(
    () => calculateAge(dateOfBirth),
    [dateOfBirth]
  );

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];

    if (!file) return;

    setError("");

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    if (!allowedTypes.includes(file.type)) {
      setError("Only JPG, PNG and WEBP photos are allowed.");
      event.target.value = "";
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setError("Student photo cannot exceed 2 MB.");
      event.target.value = "";
      return;
    }

    setPhotoFile(file);
    setPhotoUrl("");
  }

  async function uploadStudentPhoto(): Promise<string | null> {
    if (!photoFile) return photoUrl || null;

    setUploadingPhoto(true);

    try {
      const formData = new FormData();
      formData.append("photo", photoFile);

      const response = await fetch("/api/students/photo", {
        method: "POST",
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Student photo upload failed."
        );
      }

      setPhotoUrl(result.photo_url);
      return result.photo_url;
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setError("");
    setSuccessMessage("");

    if (!registrationData?.academic_session?.id) {
      setError("Active academic session is not available.");
      return;
    }

    if (!firstName.trim()) {
      setError("Student first name is required.");
      return;
    }

    if (!gender) {
      setError("Please select student gender.");
      return;
    }

    if (!admissionDate) {
      setError("Admission date is required.");
      return;
    }

    if (!familyId) {
      setError("Please select an existing family.");
      return;
    }

    if (!classId) {
      setError("Please select a class.");
      return;
    }

    setSubmitting(true);

    try {
      const uploadedPhotoUrl = await uploadStudentPhoto();

      const payload = {
        first_name: firstName.trim(),
        last_name: lastName.trim() || null,
        gender,
        date_of_birth: dateOfBirth || null,
        religion: religion.trim() || null,
        admission_date: admissionDate,
        student_status: studentStatus,
        photo_url: uploadedPhotoUrl,
        address: address.trim() || null,
        family_id: familyId,
        academic_session_id:
          registrationData.academic_session.id,
        class_id: classId,
        section_id: sectionId || null,
        enrollment_status: "enrolled",
      };

      const response = await fetch("/api/students", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to register student."
        );
      }

      const actualRollNumber =
        typeof result.registration?.roll_number === "string"
          ? result.registration.roll_number
          : "";

      setAssignedRollNumber(actualRollNumber);
      setSuccessMessage(
        actualRollNumber
          ? result.message || "Student registered successfully."
          : "Student registered successfully, but the assigned Roll Number could not be verified. Check the directory before retrying."
      );

      window.setTimeout(() => {
        onSuccess();
      }, 1000);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "An unexpected error occurred."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[450px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
        <div className="text-center">
          <Loader2 className="mx-auto mb-3 h-9 w-9 animate-spin text-amber-600" />
          <p className="text-sm font-medium text-slate-600">
            Loading registration information...
          </p>
        </div>
      </div>
    );
  }

  if (!registrationData) {
    return (
      <div className="rounded-2xl border border-red-200 bg-white p-8 text-center">
        <AlertCircle className="mx-auto mb-3 h-10 w-10 text-red-500" />
        <h3 className="font-bold text-slate-800">
          Unable to Load Registration Form
        </h3>
        <p className="mt-2 text-sm text-red-600">{error}</p>
        <button
          type="button"
          onClick={onCancel}
          className="mt-5 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white"
        >
          Go Back
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-slate-200 bg-white p-3 text-slate-600 transition hover:bg-slate-50"
            aria-label="Go back"
          >
            <ArrowLeft size={19} />
          </button>

          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-amber-600">
              Student Management
            </p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              Student Registration
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Register a new student and assign academic details.
            </p>
          </div>
        </div>
      </div>

      {/* Academic Session */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 p-5">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-amber-100 p-3 text-amber-700">
            <CalendarDays size={22} />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
              Active Academic Session
            </p>
            <h3 className="mt-1 text-lg font-bold text-slate-900">
              {registrationData.academic_session.session_name}
            </h3>
            <p className="text-xs text-slate-600">
              {registrationData.academic_session.start_date} to{" "}
              {registrationData.academic_session.end_date}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-xl border border-amber-200 bg-white px-4 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-700">
              Next Roll Number
            </p>
            <p className="mt-0.5 font-mono text-lg font-extrabold text-[#061D42]">
              {registrationData.next_roll_number}
            </p>
            <p className="text-[10px] text-slate-500">
              Preview; assigned securely when registered.
            </p>
          </div>
          <span className="rounded-full bg-green-100 px-3 py-1.5 text-xs font-bold text-green-700">
            Active Session
          </span>
        </div>
      </div>

      {/* Notifications */}
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={19} className="mt-0.5 shrink-0" />
          <p>{error}</p>
        </div>
      )}

      {successMessage && (
        <div className="flex items-center gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm font-medium text-green-700">
          <CheckCircle2 size={19} />
          <span>
            {successMessage}
            {assignedRollNumber && (
              <span className="ml-1 font-mono font-extrabold">
                Roll Number: {assignedRollNumber}
              </span>
            )}
          </span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Student Information */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50 px-6 py-5">
            <div className="rounded-xl bg-slate-900 p-2.5 text-amber-400">
              <UserRound size={21} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900">
                Student Information
              </h2>
              <p className="text-xs text-slate-500">
                Personal details and student photograph
              </p>
            </div>
          </div>

          <div className="grid gap-6 p-6 lg:grid-cols-[220px_1fr]">
            {/* Photo */}
            <div>
              <label className={labelClass}>Student Photo</label>

              <div className="flex flex-col items-center rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-5">
                <div className="mb-4 flex h-36 w-36 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  {photoPreview ? (
                    <Image
                      src={photoPreview}
                      alt="Student preview"
                      width={144}
                      height={144}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <UserRound size={55} className="text-slate-300" />
                  )}
                </div>

                <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800">
                  <Camera size={15} />
                  Choose Photo
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>

                <p className="mt-3 text-center text-[11px] text-slate-500">
                  JPG, PNG or WEBP
                  <br />
                  Maximum size: 2 MB
                </p>
              </div>
            </div>

            {/* Fields */}
            <div className="grid content-start gap-5 sm:grid-cols-2">
              <div>
                <label className={labelClass}>
                  First Name <span className="text-red-500">*</span>
                </label>
                <input
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className={inputClass}
                  placeholder="Enter first name"
                  maxLength={100}
                  required
                />
              </div>

              <div>
                <label className={labelClass}>Last Name</label>
                <input
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className={inputClass}
                  placeholder="Enter last name"
                  maxLength={100}
                />
              </div>

              <div>
                <label className={labelClass}>
                  Gender <span className="text-red-500">*</span>
                </label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                  className={inputClass}
                  required
                >
                  <option value="">Select gender</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div>
                <label className={labelClass}>Religion</label>
                <input
                  value={religion}
                  onChange={(e) => setReligion(e.target.value)}
                  className={inputClass}
                  placeholder="Enter religion"
                  maxLength={100}
                />
              </div>

              <div>
                <label className={labelClass}>Date of Birth</label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  max={new Date().toISOString().slice(0, 10)}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={labelClass}>Age</label>
                <div className={`${inputClass} flex items-center gap-2 bg-slate-50 text-slate-600`}>
                  <CalendarDays size={16} className="text-amber-600" />
                  {age || "Automatically calculated from DOB"}
                </div>
              </div>

              <div>
                <label className={labelClass}>
                  Admission Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={admissionDate}
                  onChange={(e) => setAdmissionDate(e.target.value)}
                  className={inputClass}
                  required
                />
              </div>

              <div>
                <label className={labelClass}>Student Status</label>
                <select
                  value={studentStatus}
                  onChange={(e) => setStudentStatus(e.target.value)}
                  className={inputClass}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                  <option value="graduated">Graduated</option>
                  <option value="withdrawn">Withdrawn</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className={labelClass}>Address</label>
                <textarea
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className={inputClass}
                  placeholder="Enter student address"
                  rows={3}
                  maxLength={1000}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Family Selection */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50 px-6 py-5">
            <div className="rounded-xl bg-slate-900 p-2.5 text-amber-400">
              <Users size={21} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900">
                Family Information
              </h2>
              <p className="text-xs text-slate-500">
                Link this student to an existing family record
              </p>
            </div>
          </div>

          <div className="space-y-5 p-6">
            <div>
              <label className={labelClass}>
                Select Family <span className="text-red-500">*</span>
              </label>

              <select
                value={familyId}
                onChange={(e) => setFamilyId(e.target.value)}
                className={inputClass}
                required
              >
                <option value="">Select an existing family</option>
                {registrationData.families.map((family) => (
                  <option key={family.id} value={family.id}>
                    {family.family_id} — {family.father_name}
                    {family.mother_name
                      ? ` / ${family.mother_name}`
                      : ""}
                  </option>
                ))}
              </select>

              <p className="mt-2 text-xs text-slate-500">
                {registrationData.total_families} active families available
              </p>
            </div>

            {selectedFamily && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5">
                <div className="mb-5 flex flex-wrap items-center gap-4">
                  <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {selectedFamily.photo_url ? (
                      <Image
                        src={selectedFamily.photo_url}
                        alt="Family"
                        width={80}
                        height={80}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <Users size={30} className="text-slate-300" />
                    )}
                  </div>

                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-amber-700">
                      Selected Family
                    </p>
                    <h3 className="mt-1 text-xl font-bold text-slate-900">
                      {selectedFamily.family_id}
                    </h3>
                    <p className="text-sm text-slate-600">
                      {selectedFamily.father_name}
                    </p>
                  </div>
                </div>

                <div className="grid gap-5 md:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h4 className="mb-3 flex items-center gap-2 font-bold text-slate-800">
                      <User size={16} className="text-amber-600" />
                      Father Details
                    </h4>

                    <div className="space-y-2 text-sm text-slate-600">
                      <p><strong>Name:</strong> {selectedFamily.father_name}</p>
                      <p><strong>CNIC:</strong> {selectedFamily.father_cnic || "—"}</p>
                      <p><strong>Mobile:</strong> {selectedFamily.father_mobile || "—"}</p>
                      <p><strong>WhatsApp:</strong> {selectedFamily.father_whatsapp || "—"}</p>
                      <p><strong>Email:</strong> {selectedFamily.father_email || "—"}</p>
                      <p><strong>Occupation:</strong> {selectedFamily.father_occupation || "—"}</p>
                      <p><strong>Address:</strong> {selectedFamily.father_address || "—"}</p>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 bg-white p-4">
                    <h4 className="mb-3 flex items-center gap-2 font-bold text-slate-800">
                      <Heart size={16} className="text-amber-600" />
                      Mother Details
                    </h4>

                    <div className="space-y-2 text-sm text-slate-600">
                      <p><strong>Name:</strong> {selectedFamily.mother_name || "—"}</p>
                      <p><strong>CNIC:</strong> {selectedFamily.mother_cnic || "—"}</p>
                      <p><strong>Mobile:</strong> {selectedFamily.mother_mobile || "—"}</p>
                      <p><strong>WhatsApp:</strong> {selectedFamily.mother_whatsapp || "—"}</p>
                      <p><strong>Occupation:</strong> {selectedFamily.mother_occupation || "—"}</p>
                      <p><strong>Address:</strong> {selectedFamily.mother_address || "—"}</p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {registrationData.families.length === 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
                No active family records are available. Please create a family record before registering a student.
              </div>
            )}
          </div>
        </section>

        {/* Academic Assignment */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50 px-6 py-5">
            <div className="rounded-xl bg-slate-900 p-2.5 text-amber-400">
              <GraduationCap size={21} />
            </div>
            <div>
              <h2 className="font-bold text-slate-900">
                Academic Assignment
              </h2>
              <p className="text-xs text-slate-500">
                Assign student to class and section
              </p>
            </div>
          </div>

          <div className="grid gap-5 p-6 md:grid-cols-2">
            <div>
              <label className={labelClass}>
                Class <span className="text-red-500">*</span>
              </label>

              <select
                value={classId}
                onChange={(e) => {
                  setClassId(e.target.value);
                  setSectionId("");
                }}
                className={inputClass}
                required
              >
                <option value="">Select class</option>
                {registrationData.classes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.class_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Section</label>

              <select
                value={sectionId}
                onChange={(e) => setSectionId(e.target.value)}
                className={inputClass}
                disabled={!classId || !selectedClass?.sections.length}
              >
                <option value="">No section selected</option>
                {selectedClass?.sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.section_name}
                  </option>
                ))}
              </select>

              {classId && selectedClass?.sections.length === 0 && (
                <p className="mt-2 text-xs text-amber-700">
                  No sections are available for this class.
                </p>
              )}
            </div>

            <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 md:col-span-2">
              <div className="flex flex-wrap gap-6 text-sm">
                <div className="flex items-center gap-2 text-slate-600">
                  <BookOpen size={17} className="text-amber-600" />
                  <span>
                    Classes: <strong>{registrationData.total_classes}</strong>
                  </span>
                </div>

                <div className="flex items-center gap-2 text-slate-600">
                  <Users size={17} className="text-amber-600" />
                  <span>
                    Sections: <strong>{registrationData.total_sections}</strong>
                  </span>
                </div>

                {selectedClass && (
                  <div className="flex items-center gap-2 text-slate-600">
                    <GraduationCap size={17} className="text-amber-600" />
                    <span>
                      Selected: <strong>{selectedClass.class_name}</strong>
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="rounded-xl border border-slate-200 px-6 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            Cancel
          </button>

          <button
            type="submit"
            disabled={
              submitting ||
              uploadingPhoto ||
              registrationData.families.length === 0 ||
              registrationData.classes.length === 0
            }
            className="flex items-center gap-2 rounded-xl bg-slate-900 px-7 py-3 text-sm font-bold text-white shadow-lg shadow-slate-900/10 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting || uploadingPhoto ? (
              <Loader2 size={17} className="animate-spin" />
            ) : (
              <Upload size={17} />
            )}

            {uploadingPhoto
              ? "Uploading Photo..."
              : submitting
                ? "Registering Student..."
                : "Register Student"}
          </button>
        </div>
      </form>
    </div>
  );
}