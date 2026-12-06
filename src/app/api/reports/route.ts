import { NextRequest, NextResponse, connection } from "next/server";
import {
  authorizeReportsAccess,
  executeCustomReport,
  fetchAuditReports,
  fetchExamReports,
  fetchExpenseReports,
  fetchFamilyReports,
  fetchFeeReports,
  fetchIdCertReports,
  fetchNotificationReports,
  fetchReportFilterOptions,
  fetchReportsDashboardData,
  fetchStaffAttendanceReports,
  fetchStaffReports,
  fetchStudentAttendanceReports,
  fetchStudentReports,
} from "@/lib/reports-server";
import type { CustomReportConfig, GlobalFilters, ReportTab } from "@/lib/reports-types";

export async function GET(request: NextRequest) {
  await connection();

  try {
    const { searchParams } = new URL(request.url);
    const tab = (searchParams.get("tab") || "dashboard") as ReportTab;
    const subReport = searchParams.get("subReport") || "default";

    // Filter query options endpoint
    if (tab === ("options" as unknown as ReportTab)) {
      const auth = await authorizeReportsAccess();
      if (auth.response) return auth.response;
      const options = await fetchReportFilterOptions(auth.actor);
      return NextResponse.json(options);
    }

    // Role-authorized gate
    const auth = await authorizeReportsAccess(tab);
    if (auth.response) return auth.response;

    // Dashboard analytics
    if (tab === "dashboard") {
      const data = await fetchReportsDashboardData(auth.actor);
      return NextResponse.json(data);
    }

    const filters: GlobalFilters = {
      academicSessionId: searchParams.get("academicSessionId") || undefined,
      classId: searchParams.get("classId") || undefined,
      sectionId: searchParams.get("sectionId") || undefined,
      departmentId: searchParams.get("departmentId") || undefined,
      designationId: searchParams.get("designationId") || undefined,
      status: searchParams.get("status") || undefined,
      paymentMethod: searchParams.get("paymentMethod") || undefined,
      startDate: searchParams.get("startDate") || undefined,
      endDate: searchParams.get("endDate") || undefined,
      search: searchParams.get("search") || undefined,
      page: Number(searchParams.get("page")) || 1,
      pageSize: Number(searchParams.get("pageSize")) || 25,
      sortBy: searchParams.get("sortBy") || undefined,
      sortDirection: (searchParams.get("sortDirection") as "asc" | "desc") || "asc",
    };

    let result;
    switch (tab) {
      case "students":
        result = await fetchStudentReports(auth.actor, subReport, filters);
        break;
      case "staff":
        result = await fetchStaffReports(auth.actor, subReport, filters);
        break;
      case "families":
        result = await fetchFamilyReports(auth.actor, subReport, filters);
        break;
      case "student-attendance":
        result = await fetchStudentAttendanceReports(auth.actor, subReport, filters);
        break;
      case "staff-attendance":
        result = await fetchStaffAttendanceReports(auth.actor, subReport, filters);
        break;
      case "fees":
        result = await fetchFeeReports(auth.actor, subReport, filters);
        break;
      case "expenses":
        result = await fetchExpenseReports(auth.actor, subReport, filters);
        break;
      case "examinations":
        result = await fetchExamReports(auth.actor, subReport, filters);
        break;
      case "id-documents":
        result = await fetchIdCertReports(auth.actor, subReport, filters);
        break;
      case "notifications":
        result = await fetchNotificationReports(auth.actor, subReport, filters);
        break;
      case "audit":
        result = await fetchAuditReports(auth.actor, subReport, filters);
        break;
      default:
        result = await fetchStudentReports(auth.actor, subReport, filters);
    }

    return NextResponse.json(result);
  } catch (err) {
    console.error("API /api/reports GET error:", err);
    return NextResponse.json(
      { error: "Internal server error fetching report data." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  await connection();

  try {
    const auth = await authorizeReportsAccess();
    if (auth.response) return auth.response;

    const body = (await request.json()) as CustomReportConfig;
    if (!body || !body.category) {
      return NextResponse.json({ error: "Invalid report configuration." }, { status: 400 });
    }

    const result = await executeCustomReport(auth.actor, body);
    return NextResponse.json(result);
  } catch (err) {
    console.error("API /api/reports POST error:", err);
    return NextResponse.json(
      { error: "Failed to execute custom report builder request." },
      { status: 500 }
    );
  }
}
