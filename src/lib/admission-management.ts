export type AdmissionStatus = "enquiry" | "approved" | "admitted" | "reject";

const ADMISSION_STATUSES: readonly AdmissionStatus[] = [
  "enquiry",
  "approved",
  "admitted",
  "reject",
];

export function isAdmissionStatus(value: unknown): value is AdmissionStatus {
  return ADMISSION_STATUSES.some((status) => status === value);
}

export function calculateAdmissionAge(dateOfBirth: string): number | null {
  const birthDate = new Date(`${dateOfBirth}T00:00:00`);

  if (Number.isNaN(birthDate.getTime())) {
    return null;
  }

  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const monthDifference = today.getMonth() - birthDate.getMonth();

  if (
    monthDifference < 0 ||
    (monthDifference === 0 && today.getDate() < birthDate.getDate())
  ) {
    age -= 1;
  }

  return age >= 0 ? age : null;
}
