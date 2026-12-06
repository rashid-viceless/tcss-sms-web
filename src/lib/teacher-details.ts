export function calculateAge(
  dateOfBirth: string | null | undefined,
  today = new Date()
): number | null {
  if (!dateOfBirth || !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth.slice(0, 10))) {
    return null;
  }

  const [year, month, day] = dateOfBirth
    .slice(0, 10)
    .split("-")
    .map(Number);
  const birthDate = new Date(year, month - 1, day);
  if (
    birthDate.getFullYear() !== year ||
    birthDate.getMonth() !== month - 1 ||
    birthDate.getDate() !== day ||
    birthDate > today
  ) {
    return null;
  }

  let age = today.getFullYear() - year;
  if (
    today.getMonth() < month - 1 ||
    (today.getMonth() === month - 1 && today.getDate() < day)
  ) {
    age -= 1;
  }
  return age;
}

export function normalizePakistaniMobile(value: string): string | null {
  const compact = value.replace(/[\s()-]/g, "");
  const match = compact.match(/^(?:03\d{9}|(?:\+?92|0092)3\d{9})$/);
  return match ? compact : null;
}

export function normalizePakistaniCnic(value: string): string | null {
  const digits = value.replaceAll("-", "");
  if (!/^\d{13}$/.test(digits)) return null;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}

export function formatCnicInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 13);
  if (digits.length <= 5) return digits;
  if (digits.length <= 12) {
    return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  }
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}
