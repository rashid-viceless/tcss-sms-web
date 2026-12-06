export type ReportTab =
  | "dashboard"
  | "students"
  | "staff"
  | "families"
  | "student-attendance"
  | "staff-attendance"
  | "fees"
  | "expenses"
  | "examinations"
  | "id-documents"
  | "notifications"
  | "audit"
  | "builder"
  | "history";

export type DatePreset =
  | "all"
  | "today"
  | "this-week"
  | "this-month"
  | "this-year"
  | "custom";

export type GlobalFilters = {
  academicSessionId?: string;
  classId?: string;
  sectionId?: string;
  departmentId?: string;
  designationId?: string;
  status?: string;
  paymentMethod?: string;
  startDate?: string;
  endDate?: string;
  datePreset?: DatePreset;
  search?: string;
  page?: number;
  pageSize?: number;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
};

export type ReportColumn<T = Record<string, unknown>> = {
  key: string;
  label: string;
  align?: "left" | "center" | "right";
  format?: "text" | "currency" | "date" | "datetime" | "percentage" | "badge" | "number";
  badgeColors?: Record<string, string>;
  render?: (row: T) => React.ReactNode;
};

export type SummaryCardData = {
  id: string;
  label: string;
  value: string | number;
  subtitle?: string;
  icon: string;
  change?: string;
  isPositive?: boolean;
  color: "blue" | "gold" | "green" | "purple" | "rose" | "indigo" | "amber";
};

export type ChartDataPoint = {
  label: string;
  value: number;
  secondaryValue?: number;
  color?: string;
  percentage?: number;
};

export type DashboardAnalyticsData = {
  summaryCards: {
    totalStudents: number;
    activeStudents: number;
    totalTeachers: number;
    totalStaff: number;
    totalFamilies: number;
    totalClasses: number;
    totalSections: number;
    todayStudentAttendance: {
      rate: number;
      present: number;
      absent: number;
      total: number;
      hasRecords: boolean;
    };
    todayStaffAttendance: {
      rate: number;
      present: number;
      absent: number;
      total: number;
      hasRecords: boolean;
    };
    totalFeeCollection: number;
    outstandingFees: number;
    totalExpenses: number;
    totalExaminations: number;
    totalIssuedCertificates: number;
  };
  charts: {
    studentEnrollmentGrowth: ChartDataPoint[];
    monthlyAdmissions: ChartDataPoint[];
    classDistribution: ChartDataPoint[];
    genderDistribution: ChartDataPoint[];
    studentAttendanceTrends: ChartDataPoint[];
    staffAttendanceTrends: ChartDataPoint[];
    monthlyFeeCollection: ChartDataPoint[];
    outstandingFeeAnalysis: ChartDataPoint[];
    incomeVsExpense: ChartDataPoint[];
    examinationPerformance: ChartDataPoint[];
  };
  generatedAt: string;
};

export type ReportResultPayload = {
  tab: ReportTab;
  subReport: string;
  title: string;
  description: string;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
  totalRecords: number;
  page: number;
  pageSize: number;
  totalPages: number;
  summary?: Record<string, string | number>;
  generatedAt: string;
  filtersApplied: GlobalFilters;
  isDataAvailable: boolean;
  emptyReason?: string;
};

export type FilterOptions = {
  academicSessions: Array<{ id: string; session_name: string; is_active: boolean }>;
  classes: Array<{ id: string; class_name: string; academic_session_id: string }>;
  sections: Array<{ id: string; section_name: string; class_id: string }>;
  departments: Array<{ id: string; department_name: string }>;
  designations: Array<{ id: string; designation_name: string }>;
  activeSessionId?: string;
};

export type CustomReportConfig = {
  id: string;
  name: string;
  category: ReportTab;
  selectedFields: string[];
  filters: GlobalFilters;
  sortBy?: string;
  sortDirection?: "asc" | "desc";
  createdAt: string;
  lastRunAt?: string;
  lastRecordCount?: number;
};
