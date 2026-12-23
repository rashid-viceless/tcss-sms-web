"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

type LeaveType = {
  id: string;
  leave_type_name: string;
  annual_allowance: number;
  is_paid: boolean;
};

type StaffRecord = {
  id: string;
  employee_number: string;
  first_name: string;
  last_name: string | null;
};

type LeaveRequest = {
  id: string;
  staff_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
  leave_status: LeaveStatus;
  created_at: string;
  staff: StaffRecord | null;
  leave_type: LeaveType | null;
};

type ApiResponse = {
  success?: boolean;
  error?: string;
  message?: string;
  canManage?: boolean;
  canViewAll?: boolean;
  staffId?: string | null;
  leaveTypes?: LeaveType[];
  requests?: LeaveRequest[];
};

type LeaveMessage = {
  id: string;
  leave_request_id: string;
  sender_id: string;
  message: string;
  created_at: string;
};

type ConversationResponse = {
  success?: boolean;
  error?: string;
  messages?: LeaveMessage[];
  currentUserId?: string;
  canManage?: boolean;
  data?: LeaveMessage;
  message?: string;
};

const NAVY = "#061d42";
const AMBER = "#d99a24";

function calculateDays(start: string, end: string) {
  if (!start || !end || end < start) return 0;

  const startDate = new Date(`${start}T00:00:00`);
  const endDate = new Date(`${end}T00:00:00`);

  return (
    Math.floor(
      (endDate.getTime() - startDate.getTime()) / 86400000
    ) + 1
  );
}

function formatDate(value: string) {
  if (!value) return "—";

  return new Date(`${value}T00:00:00`).toLocaleDateString(
    "en-GB",
    {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }
  );
}

function formatMessageDate(value: string) {
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getStatusStyle(status: LeaveStatus) {
  switch (status) {
    case "approved":
      return {
        background: "#dcfce7",
        color: "#166534",
      };
    case "rejected":
      return {
        background: "#fee2e2",
        color: "#991b1b",
      };
    case "cancelled":
      return {
        background: "#e5e7eb",
        color: "#374151",
      };
    default:
      return {
        background: "#fef3c7",
        color: "#92400e",
      };
  }
}

export default function TeacherLeaveWorkspace() {
  const [requests, setRequests] = useState<LeaveRequest[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);

  const [canManage, setCanManage] = useState(false);
  const [canViewAll, setCanViewAll] = useState(false);
  const [staffId, setStaffId] = useState<string | null>(null);

  const [leaveTypeId, setLeaveTypeId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [reason, setReason] = useState("");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [filter, setFilter] = useState("all");

  // Conversation states
  const [selectedConversation, setSelectedConversation] =
    useState<LeaveRequest | null>(null);

  const [messages, setMessages] = useState<LeaveMessage[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [conversationCanManage, setConversationCanManage] =
    useState(false);

  const [conversationLoading, setConversationLoading] = useState(false);
  const [sendingMessage, setSendingMessage] = useState(false);
  const [messageText, setMessageText] = useState("");
  const [conversationError, setConversationError] = useState("");
  const [conversationSuccess, setConversationSuccess] = useState("");

  const currentYear = new Date().getFullYear();

  const applyLeavePayload = useCallback((result: ApiResponse) => {
    setRequests(result.requests ?? []);
    setLeaveTypes(result.leaveTypes ?? []);
    setCanManage(Boolean(result.canManage));
    setCanViewAll(Boolean(result.canViewAll));
    setStaffId(result.staffId ?? null);

    if (result.leaveTypes?.length) {
      const firstId = result.leaveTypes[0].id;
      setLeaveTypeId((prev) => prev || firstId);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/teacher-leave", {
        method: "GET",
        cache: "no-store",
      });

      const result: ApiResponse = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to load leave data.");
      }

      applyLeavePayload(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load Teacher Leave Management."
      );
    } finally {
      setLoading(false);
    }
  }, [applyLeavePayload]);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchInitialData() {
      setLoading(true);
      setError("");

      try {
        const response = await fetch("/api/teacher-leave", {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });

        const result: ApiResponse = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "Unable to load leave data.");
        }

        if (!controller.signal.aborted) {
          applyLeavePayload(result);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load Teacher Leave Management."
        );
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchInitialData();

    return () => {
      controller.abort();
    };
  }, [applyLeavePayload]);

  const selectedLeaveType = useMemo(
    () => leaveTypes.find((item) => item.id === leaveTypeId),
    [leaveTypes, leaveTypeId]
  );

  const ownRequests = useMemo(
    () =>
      staffId
        ? requests.filter((item) => item.staff_id === staffId)
        : [],
    [requests, staffId]
  );

  const balanceRequests = canViewAll ? requests : ownRequests;

  const leaveBalances = useMemo(() => {
    return leaveTypes.map((type) => {
      const used = balanceRequests
        .filter(
          (item) =>
            item.leave_type_id === type.id &&
            item.leave_status === "approved" &&
            new Date(`${item.start_date}T00:00:00`).getFullYear() ===
              currentYear
        )
        .reduce(
          (total, item) =>
            total + calculateDays(item.start_date, item.end_date),
          0
        );

      return {
        ...type,
        used,
        remaining: Math.max(0, type.annual_allowance - used),
      };
    });
  }, [leaveTypes, balanceRequests, currentYear]);

  const visibleRequests = useMemo(() => {
    let result = canViewAll ? requests : ownRequests;

    if (filter !== "all") {
      result = result.filter((item) => item.leave_status === filter);
    }

    return result;
  }, [requests, ownRequests, canViewAll, filter]);

  const totalPending = (canViewAll ? requests : ownRequests).filter(
    (item) => item.leave_status === "pending"
  ).length;

  // Load messages for one leave application
  async function loadConversation(requestId: string) {
    setConversationLoading(true);
    setConversationError("");

    try {
      const response = await fetch(
        `/api/teacher-leave/${requestId}/messages`,
        {
          method: "GET",
          cache: "no-store",
        }
      );

      const result: ConversationResponse = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to load conversation."
        );
      }

      setMessages(result.messages ?? []);
      setCurrentUserId(result.currentUserId ?? "");
      setConversationCanManage(Boolean(result.canManage));
    } catch (err) {
      setConversationError(
        err instanceof Error
          ? err.message
          : "Unable to load conversation."
      );
    } finally {
      setConversationLoading(false);
    }
  }

  function openConversation(item: LeaveRequest) {
    setSelectedConversation(item);
    setMessages([]);
    setMessageText("");
    setConversationError("");
    setConversationSuccess("");
    setCurrentUserId("");
    setConversationCanManage(false);

    void loadConversation(item.id);
  }

  function closeConversation() {
    setSelectedConversation(null);
    setMessages([]);
    setMessageText("");
    setConversationError("");
    setConversationSuccess("");
  }

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedConversation) return;

    const cleanMessage = messageText.trim();

    if (!cleanMessage) {
      setConversationError("Please enter a message.");
      return;
    }

    if (cleanMessage.length > 5000) {
      setConversationError("Message cannot exceed 5000 characters.");
      return;
    }

    setSendingMessage(true);
    setConversationError("");
    setConversationSuccess("");

    try {
      const response = await fetch(
        `/api/teacher-leave/${selectedConversation.id}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            message: cleanMessage,
          }),
        }
      );

      const result: ConversationResponse = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to send message.");
      }

      setMessageText("");
      setConversationSuccess("Message sent successfully.");

      await loadConversation(selectedConversation.id);
    } catch (err) {
      setConversationError(
        err instanceof Error
          ? err.message
          : "Unable to send message."
      );
    } finally {
      setSendingMessage(false);
    }
  }

  async function submitApplication(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    setError("");
    setSuccess("");

    if (!leaveTypeId || !startDate || !endDate) {
      setError("Please complete all required fields.");
      return;
    }

    if (endDate < startDate) {
      setError("End date cannot be earlier than start date.");
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/teacher-leave", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          leave_type_id: leaveTypeId,
          start_date: startDate,
          end_date: endDate,
          reason,
        }),
      });

      const result: ApiResponse = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Application submission failed."
        );
      }

      setSuccess("Leave application submitted successfully.");
      setStartDate("");
      setEndDate("");
      setReason("");

      await loadData();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Submission failed."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function processRequest(
    requestId: string,
    decision: "approved" | "rejected"
  ) {
    const action = decision === "approved" ? "approve" : "reject";

    if (
      !window.confirm(
        `Are you sure you want to ${action} this application?`
      )
    ) {
      return;
    }

    setError("");
    setSuccess("");
    setProcessingId(requestId);

    try {
      const response = await fetch(
        `/api/teacher-leave/${requestId}/decision`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ decision }),
        }
      );

      const result: ApiResponse = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || "Unable to process application."
        );
      }

      setSuccess(result.message || "Application updated successfully.");
      await loadData();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to process application."
      );
    } finally {
      setProcessingId(null);
    }
  }

  const cardStyle: React.CSSProperties = {
    background: "#ffffff",
    border: "1px solid #e8edf5",
    borderRadius: 18,
    padding: 20,
    boxShadow: "0 5px 20px rgba(6,29,66,0.045)",
  };

  const buttonStyle: React.CSSProperties = {
    border: "none",
    borderRadius: 10,
    padding: "11px 17px",
    fontWeight: 700,
    cursor: "pointer",
  };

  const canSendConversationMessage =
    conversationCanManage || !canViewAll;

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#f4f6fa",
        padding: "26px",
        color: "#18243a",
      }}
    >
      <div style={{ maxWidth: 1450, margin: "0 auto" }}>
        <div
          style={{
            background: `linear-gradient(120deg, ${NAVY}, #123d70)`,
            borderRadius: 22,
            padding: "30px",
            color: "white",
            marginBottom: 24,
            position: "relative",
            overflow: "hidden",
          }}
        >
          <div style={{ position: "relative", zIndex: 1 }}>
            <div
              style={{
                color: "#f5c66c",
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: 2,
                marginBottom: 10,
              }}
            >
              HUMAN RESOURCES MANAGEMENT
            </div>

            <h1 style={{ fontSize: 30, margin: "0 0 9px", fontWeight: 800 }}>
              Teacher Leave Management
            </h1>

            <p style={{ color: "#d6e1f0", margin: 0, fontSize: 14 }}>
              Manage leave applications, approvals and annual leave balances.
            </p>
          </div>

          <div
            style={{
              position: "absolute",
              right: -35,
              top: -80,
              width: 260,
              height: 260,
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: "50%",
            }}
          />
        </div>

        {error && (
          <div
            style={{
              background: "#fee2e2",
              color: "#991b1b",
              padding: 14,
              borderRadius: 12,
              marginBottom: 18,
            }}
          >
            {error}
          </div>
        )}

        {success && (
          <div
            style={{
              background: "#dcfce7",
              color: "#166534",
              padding: 14,
              borderRadius: 12,
              marginBottom: 18,
            }}
          >
            {success}
          </div>
        )}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: 16,
            marginBottom: 24,
          }}
        >
          <div style={{ ...cardStyle, borderTop: `4px solid ${AMBER}` }}>
            <div style={{ color: "#64748b", fontSize: 13 }}>
              Total Leave Types
            </div>
            <div style={{ fontSize: 30, fontWeight: 800, color: NAVY }}>
              {leaveTypes.length}
            </div>
          </div>

          <div style={{ ...cardStyle, borderTop: "4px solid #d99a24" }}>
            <div style={{ color: "#64748b", fontSize: 13 }}>
              Pending Applications
            </div>
            <div style={{ fontSize: 30, fontWeight: 800, color: NAVY }}>
              {totalPending}
            </div>
          </div>

          <div style={{ ...cardStyle, borderTop: "4px solid #16a34a" }}>
            <div style={{ color: "#64748b", fontSize: 13 }}>
              Calendar Year
            </div>
            <div style={{ fontSize: 30, fontWeight: 800, color: NAVY }}>
              {currentYear}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 16,
            marginBottom: 25,
          }}
        >
          {leaveBalances.map((item) => (
            <div key={item.id} style={cardStyle}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <strong style={{ color: NAVY }}>{item.leave_type_name}</strong>
                <span
                  style={{
                    background: item.is_paid ? "#dcfce7" : "#fef3c7",
                    color: item.is_paid ? "#166534" : "#92400e",
                    borderRadius: 20,
                    padding: "4px 9px",
                    fontSize: 10,
                    fontWeight: 800,
                  }}
                >
                  {item.is_paid ? "PAID" : "UNPAID"}
                </span>
              </div>

              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  gap: 5,
                  marginTop: 17,
                }}
              >
                <span
                  style={{
                    fontSize: 31,
                    color: NAVY,
                    fontWeight: 800,
                  }}
                >
                  {canViewAll ? "—" : item.remaining}
                </span>
                <span style={{ color: "#64748b", fontSize: 12 }}>
                  {canViewAll ? "Individual balance" : "Days remaining"}
                </span>
              </div>

              <div style={{ color: "#64748b", fontSize: 12, marginTop: 7 }}>
                Annual allowance: {item.annual_allowance} days
              </div>

              {!canViewAll && (
                <div
                  style={{
                    background: "#e8edf5",
                    height: 7,
                    borderRadius: 10,
                    marginTop: 13,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${
                        item.annual_allowance > 0
                          ? Math.min(
                              100,
                              (item.used / item.annual_allowance) * 100
                            )
                          : 0
                      }%`,
                      background: AMBER,
                      borderRadius: 10,
                    }}
                  />
                </div>
              )}

              {!canViewAll && (
                <div
                  style={{
                    color: "#64748b",
                    fontSize: 11,
                    marginTop: 7,
                  }}
                >
                  Used: {item.used} days
                </div>
              )}
            </div>
          ))}
        </div>

        {leaveTypes.length === 0 && !loading && (
          <div style={{ ...cardStyle, marginBottom: 24 }}>
            No leave types are currently available.
          </div>
        )}

        {!canViewAll && (
          <div style={{ ...cardStyle, marginBottom: 25 }}>
            <h2 style={{ color: NAVY, fontSize: 19, marginTop: 0 }}>
              Apply for Leave
            </h2>

            <form onSubmit={submitApplication}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
                  gap: 17,
                }}
              >
                <label style={{ fontSize: 13, fontWeight: 700 }}>
                  Leave Type *
                  <select
                    value={leaveTypeId}
                    onChange={(event) => setLeaveTypeId(event.target.value)}
                    required
                    style={fieldStyle}
                  >
                    <option value="">Select Leave Type</option>
                    {leaveTypes.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.leave_type_name}
                      </option>
                    ))}
                  </select>
                </label>

                <label style={{ fontSize: 13, fontWeight: 700 }}>
                  Start Date *
                  <input
                    type="date"
                    value={startDate}
                    onChange={(event) => setStartDate(event.target.value)}
                    required
                    style={fieldStyle}
                  />
                </label>

                <label style={{ fontSize: 13, fontWeight: 700 }}>
                  End Date *
                  <input
                    type="date"
                    value={endDate}
                    min={startDate || undefined}
                    onChange={(event) => setEndDate(event.target.value)}
                    required
                    style={fieldStyle}
                  />
                </label>
              </div>

              {startDate && endDate && endDate >= startDate && (
                <div
                  style={{
                    marginTop: 15,
                    padding: 12,
                    background: "#fff7e6",
                    borderRadius: 10,
                    color: "#8a5a0a",
                    fontSize: 13,
                  }}
                >
                  Requested duration:{" "}
                  <strong>{calculateDays(startDate, endDate)} days</strong>
                  {selectedLeaveType && (
                    <> · {selectedLeaveType.leave_type_name}</>
                  )}
                </div>
              )}

              <label
                style={{
                  display: "block",
                  fontSize: 13,
                  fontWeight: 700,
                  marginTop: 17,
                }}
              >
                Reason for Leave
                <textarea
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  rows={4}
                  maxLength={2000}
                  placeholder="Enter the reason for your leave..."
                  style={{
                    ...fieldStyle,
                    resize: "vertical",
                  }}
                />
              </label>

              <button
                type="submit"
                disabled={submitting || !leaveTypes.length}
                style={{
                  ...buttonStyle,
                  background: NAVY,
                  color: "white",
                  marginTop: 17,
                  opacity: submitting ? 0.65 : 1,
                }}
              >
                {submitting ? "Submitting..." : "Submit Leave Application"}
              </button>
            </form>
          </div>
        )}

        <div style={cardStyle}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 14,
              marginBottom: 20,
            }}
          >
            <div>
              <h2 style={{ color: NAVY, fontSize: 19, margin: 0 }}>
                Leave Applications
              </h2>
              <p style={{ color: "#64748b", fontSize: 12, marginBottom: 0 }}>
                {canManage
                  ? "Review and process teacher leave applications."
                  : canViewAll
                    ? "View all teacher leave applications."
                    : "Track your submitted leave applications."}
              </p>
            </div>

            <div style={{ display: "flex", gap: 9 }}>
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                style={{ ...fieldStyle, width: "auto", margin: 0 }}
              >
                <option value="all">All Applications</option>
                <option value="pending">Pending</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="cancelled">Cancelled</option>
              </select>

              <button
                type="button"
                onClick={() => void loadData()}
                style={{
                  ...buttonStyle,
                  background: "#edf2f8",
                  color: NAVY,
                }}
              >
                Refresh
              </button>
            </div>
          </div>

          {loading ? (
            <div style={{ padding: 30, textAlign: "center", color: "#64748b" }}>
              Loading leave applications...
            </div>
          ) : visibleRequests.length === 0 ? (
            <div
              style={{
                padding: 35,
                textAlign: "center",
                background: "#f8fafc",
                borderRadius: 14,
                color: "#64748b",
              }}
            >
              No leave applications found.
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  minWidth: 1050,
                  fontSize: 13,
                }}
              >
                <thead>
                  <tr style={{ background: "#f4f6fa", color: NAVY }}>
                    {[
                      "Teacher",
                      "Leave Type",
                      "Duration",
                      "Days",
                      "Applied On",
                      "Status",
                      "Conversation",
                      "Action",
                    ].map((heading) => (
                      <th
                        key={heading}
                        style={{
                          padding: 13,
                          textAlign: "left",
                          fontWeight: 800,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {heading}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {visibleRequests.map((item) => {
                    const teacherName = item.staff
                      ? `${item.staff.first_name} ${item.staff.last_name ?? ""}`.trim()
                      : "Teacher";

                    return (
                      <tr
                        key={item.id}
                        style={{ borderBottom: "1px solid #edf0f5" }}
                      >
                        <td style={cellStyle}>
                          <strong style={{ color: NAVY }}>
                            {teacherName}
                          </strong>
                          <div style={{ color: "#64748b", fontSize: 11 }}>
                            {item.staff?.employee_number ?? ""}
                          </div>
                        </td>

                        <td style={cellStyle}>
                          {item.leave_type?.leave_type_name ?? "—"}
                        </td>

                        <td style={cellStyle}>
                          {formatDate(item.start_date)}
                          <div style={{ color: "#64748b" }}>
                            to {formatDate(item.end_date)}
                          </div>
                        </td>

                        <td style={cellStyle}>
                          <strong>
                            {calculateDays(item.start_date, item.end_date)}
                          </strong>
                        </td>

                        <td style={cellStyle}>
                          {formatDate(item.created_at.slice(0, 10))}
                        </td>

                        <td style={cellStyle}>
                          <span
                            style={{
                              ...getStatusStyle(item.leave_status),
                              padding: "6px 10px",
                              borderRadius: 20,
                              fontSize: 11,
                              fontWeight: 800,
                              textTransform: "uppercase",
                            }}
                          >
                            {item.leave_status}
                          </span>
                        </td>

                        <td style={cellStyle}>
                          <button
                            type="button"
                            onClick={() => openConversation(item)}
                            style={{
                              ...buttonStyle,
                              background: "#e8effa",
                              color: NAVY,
                              padding: "9px 12px",
                              fontSize: 11,
                              whiteSpace: "nowrap",
                            }}
                          >
                            <span style={{ marginRight: 5 }}>💬</span>
                            View Conversation
                          </button>
                        </td>

                        <td style={cellStyle}>
                          {canManage && item.leave_status === "pending" ? (
                            <div
                              style={{
                                display: "flex",
                                gap: 7,
                                alignItems: "center",
                              }}
                            >
                              <button
                                type="button"
                                disabled={processingId === item.id}
                                onClick={() =>
                                  void processRequest(item.id, "approved")
                                }
                                style={{
                                  ...buttonStyle,
                                  padding: "8px 11px",
                                  background: "#dcfce7",
                                  color: "#166534",
                                  fontSize: 11,
                                }}
                              >
                                Approve
                              </button>

                              <button
                                type="button"
                                disabled={processingId === item.id}
                                onClick={() =>
                                  void processRequest(item.id, "rejected")
                                }
                                style={{
                                  ...buttonStyle,
                                  padding: "8px 11px",
                                  background: "#fee2e2",
                                  color: "#991b1b",
                                  fontSize: 11,
                                }}
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span style={{ color: "#94a3b8" }}>—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Conversation Modal */}
        {selectedConversation && (
          <div
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                closeConversation();
              }
            }}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 1000,
              background: "rgba(4, 15, 35, 0.68)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 16,
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="leave-conversation-title"
              style={{
                width: "100%",
                maxWidth: 720,
                maxHeight: "90vh",
                background: "#ffffff",
                borderRadius: 20,
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
                boxShadow: "0 25px 80px rgba(0,0,0,0.28)",
              }}
            >
              <div
                style={{
                  padding: "20px 23px",
                  background: `linear-gradient(120deg, ${NAVY}, #123d70)`,
                  color: "white",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 15,
                }}
              >
                <div>
                  <div
                    style={{
                      color: "#f5c66c",
                      fontSize: 10,
                      fontWeight: 800,
                      letterSpacing: 1.5,
                      marginBottom: 5,
                    }}
                  >
                    LEAVE APPLICATION CONVERSATION
                  </div>

                  <h2
                    id="leave-conversation-title"
                    style={{
                      margin: 0,
                      fontSize: 19,
                      fontWeight: 800,
                    }}
                  >
                    {selectedConversation.staff
                      ? `${selectedConversation.staff.first_name} ${selectedConversation.staff.last_name ?? ""}`.trim()
                      : "Leave Application"}
                  </h2>

                  <div
                    style={{
                      color: "#d6e1f0",
                      fontSize: 12,
                      marginTop: 5,
                    }}
                  >
                    {selectedConversation.leave_type?.leave_type_name ?? "Leave"}{" "}
                    · {formatDate(selectedConversation.start_date)} to{" "}
                    {formatDate(selectedConversation.end_date)}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={closeConversation}
                  aria-label="Close conversation"
                  style={{
                    border: "1px solid rgba(255,255,255,0.3)",
                    background: "rgba(255,255,255,0.12)",
                    color: "white",
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    fontSize: 22,
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  ×
                </button>
              </div>

              <div
                style={{
                  padding: "13px 20px",
                  background: "#f4f6fa",
                  borderBottom: "1px solid #e8edf5",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 12, color: "#64748b" }}>
                  Application Status:{" "}
                  <strong
                    style={{
                      color: getStatusStyle(
                        selectedConversation.leave_status
                      ).color,
                      textTransform: "uppercase",
                    }}
                  >
                    {selectedConversation.leave_status}
                  </strong>
                </div>

                <button
                  type="button"
                  disabled={conversationLoading}
                  onClick={() =>
                    void loadConversation(selectedConversation.id)
                  }
                  style={{
                    ...buttonStyle,
                    background: "#e4eaf3",
                    color: NAVY,
                    padding: "8px 12px",
                    fontSize: 11,
                  }}
                >
                  ↻ Refresh Messages
                </button>
              </div>

              <div
                style={{
                  padding: 20,
                  flex: 1,
                  minHeight: 220,
                  maxHeight: "48vh",
                  overflowY: "auto",
                  background: "#f8fafc",
                }}
              >
                {conversationError && (
                  <div
                    style={{
                      padding: 11,
                      marginBottom: 13,
                      background: "#fee2e2",
                      color: "#991b1b",
                      borderRadius: 9,
                      fontSize: 12,
                    }}
                  >
                    {conversationError}
                  </div>
                )}

                {conversationLoading ? (
                  <div
                    style={{
                      padding: 35,
                      textAlign: "center",
                      color: "#64748b",
                      fontSize: 13,
                    }}
                  >
                    Loading conversation...
                  </div>
                ) : messages.length === 0 ? (
                  <div
                    style={{
                      padding: 35,
                      textAlign: "center",
                      background: "white",
                      border: "1px dashed #cbd5e1",
                      borderRadius: 13,
                      color: "#64748b",
                    }}
                  >
                    <div style={{ fontSize: 30, marginBottom: 9 }}>💬</div>
                    <strong style={{ color: NAVY, fontSize: 14 }}>
                      No messages yet
                    </strong>
                    <p style={{ fontSize: 12, marginBottom: 0 }}>
                      Start the conversation about this leave application.
                    </p>
                  </div>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 14,
                    }}
                  >
                    {messages.map((message) => {
                      const isOwnMessage =
                        message.sender_id === currentUserId;

                      const senderLabel = isOwnMessage
                        ? conversationCanManage
                          ? "Admin"
                          : "You"
                        : conversationCanManage
                          ? "Teacher"
                          : "Admin";

                      return (
                        <div
                          key={message.id}
                          style={{
                            display: "flex",
                            justifyContent: isOwnMessage
                              ? "flex-end"
                              : "flex-start",
                          }}
                        >
                          <div
                            style={{
                              maxWidth: "84%",
                              minWidth: 130,
                              padding: "12px 15px",
                              borderRadius: isOwnMessage
                                ? "15px 15px 3px 15px"
                                : "15px 15px 15px 3px",
                              background: isOwnMessage ? NAVY : "#ffffff",
                              color: isOwnMessage ? "#ffffff" : "#18243a",
                              border: isOwnMessage
                                ? "none"
                                : "1px solid #e3e9f2",
                              boxShadow: "0 3px 10px rgba(6,29,66,0.04)",
                            }}
                          >
                            <div
                              style={{
                                fontSize: 10,
                                fontWeight: 800,
                                color: isOwnMessage ? "#f5c66c" : "#b47b15",
                                marginBottom: 7,
                              }}
                            >
                              {senderLabel}
                            </div>

                            <div
                              style={{
                                fontSize: 13,
                                lineHeight: 1.65,
                                whiteSpace: "pre-wrap",
                                overflowWrap: "anywhere",
                              }}
                            >
                              {message.message}
                            </div>

                            <div
                              style={{
                                fontSize: 10,
                                textAlign: "right",
                                marginTop: 8,
                                color: isOwnMessage
                                  ? "#bdcce0"
                                  : "#94a3b8",
                              }}
                            >
                              {formatMessageDate(message.created_at)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div
                style={{
                  padding: 18,
                  borderTop: "1px solid #e8edf5",
                  background: "white",
                }}
              >
                {conversationSuccess && (
                  <div
                    style={{
                      color: "#166534",
                      background: "#dcfce7",
                      padding: 9,
                      borderRadius: 8,
                      fontSize: 12,
                      marginBottom: 12,
                    }}
                  >
                    {conversationSuccess}
                  </div>
                )}

                {canSendConversationMessage ? (
                  <form onSubmit={sendMessage}>
                    <label
                      htmlFor="leave-message-input"
                      style={{
                        display: "block",
                        color: NAVY,
                        fontSize: 12,
                        fontWeight: 800,
                        marginBottom: 8,
                      }}
                    >
                      {conversationCanManage
                        ? "Reply to Teacher"
                        : "Send Message to Admin"}
                    </label>

                    <textarea
                      id="leave-message-input"
                      value={messageText}
                      onChange={(event) => setMessageText(event.target.value)}
                      rows={3}
                      maxLength={5000}
                      placeholder="Write your message here..."
                      disabled={sendingMessage}
                      style={{
                        ...fieldStyle,
                        marginTop: 0,
                        resize: "vertical",
                        lineHeight: 1.5,
                      }}
                    />

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 10,
                        marginTop: 11,
                      }}
                    >
                      <span style={{ fontSize: 10, color: "#94a3b8" }}>
                        {messageText.length}/5000 characters
                      </span>

                      <button
                        type="submit"
                        disabled={
                          sendingMessage ||
                          conversationLoading ||
                          !messageText.trim()
                        }
                        style={{
                          ...buttonStyle,
                          background: NAVY,
                          color: "white",
                          opacity:
                            sendingMessage ||
                            conversationLoading ||
                            !messageText.trim()
                              ? 0.55
                              : 1,
                        }}
                      >
                        {sendingMessage ? "Sending..." : "Send Message"}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: "#f1f5f9",
                      color: "#64748b",
                      fontSize: 12,
                      textAlign: "center",
                    }}
                  >
                    You have read-only access to this conversation.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        <div
          style={{
            textAlign: "center",
            padding: 18,
            color: "#94a3b8",
            fontSize: 11,
          }}
        >
          Teacher Leave Management · Calendar Year {currentYear}
        </div>
      </div>
    </div>
  );
}

const fieldStyle: React.CSSProperties = {
  display: "block",
  width: "100%",
  boxSizing: "border-box",
  marginTop: 8,
  padding: "12px 13px",
  border: "1px solid #dce3ed",
  borderRadius: 10,
  background: "#fff",
  color: "#18243a",
  outline: "none",
  fontSize: 13,
};

const cellStyle: React.CSSProperties = {
  padding: 14,
  verticalAlign: "middle",
};