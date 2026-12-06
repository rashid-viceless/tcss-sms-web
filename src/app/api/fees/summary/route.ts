import { NextResponse } from "next/server";
import { requireAnyRole, resolveAuthorizationActor } from "@/lib/auth/authorization-server";
import { createAdminClient } from "@/lib/supabase/admin";

const viewRoles = ["SUPER_ADMIN", "ACCOUNTANT", "DIRECTOR", "PRINCIPAL"] as const;

function localDate() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function shiftDate(value: string, days: number) {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export async function GET(request: Request) {
  const authorization = await resolveAuthorizationActor();
  if (authorization.response) return authorization.response;
  const denied = requireAnyRole(authorization.actor, viewRoles);
  if (denied) return denied;

  const requestedDate = new URL(request.url).searchParams.get("date") || localDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(requestedDate)) {
    return NextResponse.json({ error: "Select a valid report date." }, { status: 400 });
  }
  const [year, month, day] = requestedDate.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (parsed.getUTCFullYear() !== year || parsed.getUTCMonth() !== month - 1 || parsed.getUTCDate() !== day) {
    return NextResponse.json({ error: "Select a valid report date." }, { status: 400 });
  }

  const admin = createAdminClient();
  const [paymentsResult, invoicesResult] = await Promise.all([
    admin.from("fee_payments").select("amount_paid, payment_date").range(0, 9999),
    admin.from("fee_invoices").select("balance_due").range(0, 9999),
  ]);
  if (paymentsResult.error || invoicesResult.error) {
    console.error("Fee dashboard summary query error:", paymentsResult.error || invoicesResult.error);
    return NextResponse.json({ error: "Unable to load fee collection summary." }, { status: 500 });
  }

  const payments = paymentsResult.data || [];
  const previousDate = shiftDate(requestedDate, -1);
  const monthPrefix = requestedDate.slice(0, 7);
  const sumForDate = (date: string) =>
    payments.reduce((sum, payment) => sum + (payment.payment_date === date ? Number(payment.amount_paid) : 0), 0);

  return NextResponse.json({
    date: requestedDate,
    total_collected: payments.reduce((sum, payment) => sum + Number(payment.amount_paid), 0),
    today_collection: sumForDate(requestedDate),
    yesterday_collection: sumForDate(previousDate),
    current_month_collection: payments.reduce(
      (sum, payment) => sum + (payment.payment_date?.slice(0, 7) === monthPrefix ? Number(payment.amount_paid) : 0),
      0
    ),
    pending_dues: (invoicesResult.data || []).reduce((sum, invoice) => sum + Number(invoice.balance_due), 0),
  });
}
