
"use client";

import {
  AlertCircle,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  CircleCheck,
  LoaderCircle,
  MessageSquareText,
  Search,
  Send,
  ShieldCheck,
  UserRound,
  Users,
  X,
} from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

type RecipientType = "student" | "parent" | "staff";

type Recipient = {
  id: string;
  name: string;
  identifier: string | null;
  whatsapp_number: string | null;
};

type SendOutcome = {
  recipient: Recipient;
  success: boolean;
  message: string;
};

type SendProgress = {
  total: number;
  completed: boolean;
  outcomes: SendOutcome[];
};

const recipientLabels: Record<RecipientType, string> = {
  student: "Student",
  parent: "Parent",
  staff: "Staff",
};

const inputClass =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none transition focus:border-[#061D42] focus:ring-2 focus:ring-blue-100 disabled:bg-slate-50";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function characterLength(value: string) {
  return Array.from(value).length;
}

function errorMessage(value: unknown, fallback: string) {
  return isRecord(value) && typeof value.error === "string"
    ? value.error
    : fallback;
}

async function responseBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new Error("The server returned an invalid response.");
  }
}

/**
 * Converts common Pakistani mobile formats into international format.
 *
 * 03001234567   -> 923001234567
 * 3001234567    -> 923001234567
 * +923001234567 -> 923001234567
 * 00923001234567 -> 923001234567
 */
function normalizeWhatsAppNumber(value: string | null): string | null {
  if (!value) return null;

  let digits = value.replace(/\D/g, "");

  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }

  if (digits.startsWith("0") && digits.length === 11) {
    digits = `92${digits.slice(1)}`;
  } else if (digits.startsWith("3") && digits.length === 10) {
    digits = `92${digits}`;
  }

  // TCSS is operating in Pakistan. Accept Pakistani mobile numbers only.
  if (!/^923\d{9}$/.test(digits)) {
    return null;
  }

  return digits;
}

function parseRecipients(value: unknown): Recipient[] {
  if (!Array.isArray(value)) return [];

  return value.filter(
    (item): item is Recipient =>
      isRecord(item) &&
      typeof item.id === "string" &&
      typeof item.name === "string" &&
      (typeof item.identifier === "string" || item.identifier === null) &&
      (typeof item.whatsapp_number === "string" ||
        item.whatsapp_number === null)
  );
}

export default function NotificationComposer({ active }: { active: boolean }) {
  const [permission, setPermission] = useState<boolean | null>(null);
  const [permissionLoading, setPermissionLoading] = useState(true);
  const [permissionError, setPermissionError] = useState("");

  const [recipientType, setRecipientType] =
    useState<RecipientType>("student");

  const [search, setSearch] = useState("");
  const [recipients, setRecipients] = useState<Recipient[]>([]);
  const [selected, setSelected] = useState<Map<string, Recipient>>(new Map());

  const [recipientLoading, setRecipientLoading] = useState(false);
  const [recipientError, setRecipientError] = useState("");
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [showValidation, setShowValidation] = useState(false);

  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendProgress, setSendProgress] = useState<SendProgress | null>(null);

  const [whatsappError, setWhatsappError] = useState("");
  const [whatsappOpened, setWhatsappOpened] = useState(false);

  const submissionLock = useRef(false);

  useEffect(() => {
    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      void (async () => {
        setPermissionLoading(true);
        setPermissionError("");

        try {
          const response = await fetch(
            "/api/notifications/sender-permission",
            {
              method: "GET",
              credentials: "same-origin",
              cache: "no-store",
              headers: { Accept: "application/json" },
              signal: controller.signal,
            }
          );

          const result = await responseBody(response);

          if (!response.ok || !isRecord(result)) {
            throw new Error(
              errorMessage(result, "Unable to verify send permission.")
            );
          }

          setPermission(result.allowed === true);
        } catch (error) {
          if (controller.signal.aborted) return;

          setPermission(null);
          setPermissionError(
            error instanceof Error
              ? error.message
              : "Unable to verify send permission."
          );
        } finally {
          if (!controller.signal.aborted) {
            setPermissionLoading(false);
          }
        }
      })();
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!active || permission !== true) return;

    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      void (async () => {
        setRecipientLoading(true);
        setRecipientError("");

        const params = new URLSearchParams({
          type: recipientType,
          limit: "20",
          offset: "0",
        });

        if (search.trim()) {
          params.set("q", search.trim());
        }

        try {
          const response = await fetch(
            `/api/notifications/recipients?${params.toString()}`,
            {
              method: "GET",
              credentials: "same-origin",
              cache: "no-store",
              headers: { Accept: "application/json" },
              signal: controller.signal,
            }
          );

          const result = await responseBody(response);

          if (!response.ok || !isRecord(result) || result.success !== true) {
            throw new Error(
              errorMessage(result, "Unable to search recipients.")
            );
          }

          const rows = parseRecipients(result.recipients);

          const pagination = isRecord(result.pagination)
            ? result.pagination
            : null;

          setRecipients(rows);

          setNextOffset(
            pagination && typeof pagination.next_offset === "number"
              ? pagination.next_offset
              : null
          );
        } catch (error) {
          if (controller.signal.aborted) return;

          setRecipients([]);
          setNextOffset(null);

          setRecipientError(
            error instanceof Error
              ? error.message
              : "Unable to search recipients."
          );
        } finally {
          if (!controller.signal.aborted) {
            setRecipientLoading(false);
          }
        }
      })();
    }, 300);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active, permission, recipientType, search]);

  useEffect(() => {
    if (!confirmationOpen || sending) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setConfirmationOpen(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);

    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmationOpen, sending]);

  const selectedRecipients = [...selected.values()];

  const titleError =
    showValidation &&
    (!title.trim() || characterLength(title.trim()) > 160)
      ? "Enter a title of 1 to 160 characters."
      : "";

  const messageError =
    showValidation &&
    (!message.trim() || characterLength(message.trim()) > 5000)
      ? "Enter a message of 1 to 5,000 characters."
      : "";

  const selectionError =
    showValidation && selectedRecipients.length === 0
      ? "Select at least one recipient."
      : "";

  const currentPageSelected =
    recipients.length > 0 &&
    recipients.every((recipient) => selected.has(recipient.id));

  const canUseWhatsApp =
    (recipientType === "parent" || recipientType === "staff") &&
    selectedRecipients.length === 1;

  const selectedWhatsAppRecipient =
    selectedRecipients.length === 1 ? selectedRecipients[0] : null;

  const normalizedWhatsAppNumber = normalizeWhatsAppNumber(
    selectedWhatsAppRecipient?.whatsapp_number ?? null
  );

  const handleRecipientType = (nextType: RecipientType) => {
    if (nextType === recipientType) return;

    if (
      selected.size > 0 &&
      !window.confirm(
        "Changing recipient type will clear the current selection. Continue?"
      )
    ) {
      return;
    }

    setSelected(new Map());
    setRecipientType(nextType);
    setSearch("");
    setRecipients([]);
    setNextOffset(null);
    setRecipientError("");
    setWhatsappError("");
    setWhatsappOpened(false);
  };

  const toggleRecipient = (
    recipient: Recipient,
    checked: boolean
  ) => {
    setWhatsappError("");
    setWhatsappOpened(false);

    setSelected((current) => {
      const next = new Map(current);

      if (checked) {
        next.set(recipient.id, recipient);
      } else {
        next.delete(recipient.id);
      }

      return next;
    });
  };

  const toggleCurrentPage = (checked: boolean) => {
    setWhatsappError("");
    setWhatsappOpened(false);

    setSelected((current) => {
      const next = new Map(current);

      for (const recipient of recipients) {
        if (checked) {
          next.set(recipient.id, recipient);
        } else {
          next.delete(recipient.id);
        }
      }

      return next;
    });
  };

  const loadMore = async () => {
    if (nextOffset === null || loadingMore || !active) return;

    setLoadingMore(true);
    setRecipientError("");

    const params = new URLSearchParams({
      type: recipientType,
      limit: "20",
      offset: String(nextOffset),
    });

    if (search.trim()) {
      params.set("q", search.trim());
    }

    try {
      const response = await fetch(
        `/api/notifications/recipients?${params.toString()}`,
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: { Accept: "application/json" },
        }
      );

      const result = await responseBody(response);

      if (!response.ok || !isRecord(result) || result.success !== true) {
        throw new Error(
          errorMessage(result, "Unable to load more recipients.")
        );
      }

      const rows = parseRecipients(result.recipients);

      const pagination = isRecord(result.pagination)
        ? result.pagination
        : null;

      setRecipients((current) => {
        const ids = new Set(current.map((recipient) => recipient.id));

        return [
          ...current,
          ...rows.filter((recipient) => !ids.has(recipient.id)),
        ];
      });

      setNextOffset(
        pagination && typeof pagination.next_offset === "number"
          ? pagination.next_offset
          : null
      );
    } catch (error) {
      setRecipientError(
        error instanceof Error
          ? error.message
          : "Unable to load more recipients."
      );
    } finally {
      setLoadingMore(false);
    }
  };

  const validateMessage = () => {
    setShowValidation(true);

    if (
      !title.trim() ||
      characterLength(title.trim()) > 160 ||
      !message.trim() ||
      characterLength(message.trim()) > 5000
    ) {
      return false;
    }

    return true;
  };

  const requestConfirmation = () => {
    if (
      permission !== true ||
      selectedRecipients.length === 0 ||
      !validateMessage()
    ) {
      return;
    }

    setConfirmationOpen(true);
  };

  /**
   * Opens WhatsApp directly from the click event.
   * The user reviews the prefilled message and presses Send manually.
   */
  const openWhatsApp = () => {
    setWhatsappError("");
    setWhatsappOpened(false);

    if (recipientType === "student") {
      setWhatsappError(
        "WhatsApp messaging is available for Parents and Staff only."
      );
      return;
    }

    if (selectedRecipients.length !== 1) {
      setWhatsappError(
        "Select exactly one Parent or Staff member for WhatsApp."
      );
      return;
    }

    if (!validateMessage()) {
      return;
    }

    const recipient = selectedRecipients[0];

    const phone = normalizeWhatsAppNumber(recipient.whatsapp_number);

    if (!phone) {
      setWhatsappError(
        `A valid Pakistani WhatsApp mobile number is not available for ${recipient.name}. Please check the registered number.`
      );
      return;
    }

    const whatsappMessage = `${title.trim()}\n\n${message.trim()}`;

    const url =
      `https://wa.me/${phone}?text=${encodeURIComponent(whatsappMessage)}`;

    // This must remain synchronous inside the user's click handler
    // so that the browser is less likely to block the popup.
    const whatsappWindow = window.open(url, "_blank");

    if (!whatsappWindow) {
      setWhatsappError(
        "WhatsApp could not open. Please allow pop-ups for this website and try again."
      );
      return;
    }

    whatsappWindow.opener = null;
    setWhatsappOpened(true);
  };

  const sendNotifications = async () => {
    if (submissionLock.current || selectedRecipients.length === 0) return;

    submissionLock.current = true;
    setSending(true);
    setConfirmationOpen(false);

    setSendProgress({
      total: selectedRecipients.length,
      completed: false,
      outcomes: [],
    });

    const outcomes: SendOutcome[] = [];

    for (const recipient of selectedRecipients) {
      let outcome: SendOutcome;

      try {
        const response = await fetch("/api/notifications", {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            recipient_type: recipientType,
            recipient_id: recipient.id,
            notification_type: "in_app",
            title: title.trim(),
            message: message.trim(),
          }),
        });

        const result = await responseBody(response);

        if (!response.ok || !isRecord(result) || result.success !== true) {
          throw new Error(
            errorMessage(result, "Notification creation failed.")
          );
        }

        outcome = {
          recipient,
          success: true,
          message: "Created",
        };
      } catch (error) {
        outcome = {
          recipient,
          success: false,
          message:
            error instanceof Error
              ? error.message
              : "Unable to create notification.",
        };
      }

      outcomes.push(outcome);

      setSendProgress({
        total: selectedRecipients.length,
        completed: false,
        outcomes: [...outcomes],
      });
    }

    setSendProgress({
      total: selectedRecipients.length,
      completed: true,
      outcomes,
    });

    setSending(false);
    submissionLock.current = false;
  };

  const startNewNotification = () => {
    setSendProgress(null);
    setSelected(new Map());
    setTitle("");
    setMessage("");
    setShowValidation(false);
    setConfirmationOpen(false);
    setWhatsappError("");
    setWhatsappOpened(false);
  };

  if (permissionLoading) {
    return (
      <section
        className="rounded-xl border border-slate-200 bg-white p-6"
        aria-label="Checking notification permissions"
      >
        <div className="flex items-center gap-3 text-sm text-slate-500">
          <LoaderCircle
            size={18}
            className="animate-spin text-[#FFA928]"
          />
          Verifying sender access...
        </div>
      </section>
    );
  }

  if (permission !== true) {
    return (
      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className="mt-0.5 shrink-0 text-amber-700"
            size={21}
          />

          <div>
            <h2 className="text-base font-bold text-[#061D42]">
              {permissionError
                ? "Sender access could not be verified"
                : "Composer access unavailable"}
            </h2>

            <p className="mt-1 text-sm leading-6 text-amber-900">
              {permissionError ||
                "Your account is not authorized to create notifications. The notification inbox remains available from the dashboard bell."}
            </p>

            {permissionError && (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-3 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100"
              >
                Try again
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  const successCount =
    sendProgress?.outcomes.filter((item) => item.success).length ?? 0;

  const failureCount =
    sendProgress?.outcomes.filter((item) => !item.success).length ?? 0;

  return (
    <div className="space-y-5">
      <header className="flex flex-col justify-between gap-4 rounded-xl bg-[#061D42] p-5 text-white shadow-sm sm:flex-row sm:items-center sm:px-6">
        <div className="flex items-start gap-4">
          <Image
            src="/logo.png"
            alt="TCSS logo"
            width={48}
            height={48}
            className="rounded-lg bg-white p-1"
          />

          <div>
            <p className="text-[10px] font-bold uppercase text-orange-300">
              The Creative Schooling System™
            </p>

            <h1 className="mt-1 text-xl font-extrabold sm:text-2xl">
              Notification Composer
            </h1>

            <p className="mt-1 text-xs text-blue-100">
              A Project of RHB Group · In-App notifications and manual WhatsApp messages.
            </p>
          </div>
        </div>

        <span className="inline-flex items-center gap-2 self-start rounded-lg border border-white/20 px-3 py-2 text-xs font-bold text-white sm:self-center">
          <Bell size={14} className="text-[#FFA928]" />
          In-App + WhatsApp
        </span>
      </header>

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.8fr)]">
        <div className="space-y-5">
          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
              <div>
                <h2 className="text-base font-extrabold text-[#061D42]">
                  Recipients
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Choose one or more recipients for In-App, or one recipient for WhatsApp.
                </p>
              </div>

              <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 px-2.5 py-1.5 text-xs font-bold text-[#061D42]">
                <Users size={14} />
                {selected.size} selected
              </span>
            </div>

            <div className="grid gap-3 p-4 sm:grid-cols-[190px_minmax(0,1fr)] sm:p-5">
              <label className="text-xs font-semibold text-slate-600">
                Recipient type

                <span className="relative mt-1 block">
                  <select
                    className={`${inputClass} appearance-none pr-9`}
                    value={recipientType}
                    onChange={(event) => {
                      const value = event.target.value;

                      if (
                        value === "student" ||
                        value === "parent" ||
                        value === "staff"
                      ) {
                        handleRecipientType(value);
                      }
                    }}
                    disabled={sending || Boolean(sendProgress?.completed)}
                  >
                    <option value="student">Student</option>
                    <option value="parent">Parent</option>
                    <option value="staff">Staff</option>
                  </select>

                  <ChevronDown
                    size={15}
                    className="pointer-events-none absolute right-3 top-3 text-slate-400"
                  />
                </span>
              </label>

              <label className="text-xs font-semibold text-slate-600">
                Search {recipientType === "staff" ? "staff" : `${recipientType}s`}

                <span className="relative mt-1 block">
                  <Search
                    size={16}
                    className="absolute left-3 top-3 text-slate-400"
                  />

                  <input
                    className={`${inputClass} pl-9`}
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setRecipients([]);
                      setNextOffset(null);
                      setRecipientError("");
                      setWhatsappError("");
                      setWhatsappOpened(false);
                    }}
                    maxLength={100}
                    placeholder={
                      recipientType === "student"
                        ? "Name or admission number"
                        : recipientType === "staff"
                          ? "Name or employee number"
                          : "Name or parent ID"
                    }
                    disabled={sending || Boolean(sendProgress?.completed)}
                  />
                </span>

                <span className="mt-1 block text-[10px] font-normal text-slate-400">
                  Phone numbers are not displayed in recipient search.
                </span>
              </label>
            </div>

            {selectionError && (
              <p
                className="px-5 pb-3 text-xs font-medium text-red-700"
                role="alert"
              >
                {selectionError}
              </p>
            )}

            {recipientError && (
              <p
                className="mx-4 mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 sm:mx-5"
                role="alert"
              >
                {recipientError}
              </p>
            )}

            <div className="border-t border-slate-100">
              <div className="flex items-center justify-between gap-3 bg-slate-50 px-4 py-2.5 sm:px-5">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                  <input
                    type="checkbox"
                    checked={currentPageSelected}
                    onChange={(event) =>
                      toggleCurrentPage(event.target.checked)
                    }
                    disabled={
                      recipients.length === 0 ||
                      sending ||
                      Boolean(sendProgress?.completed)
                    }
                    className="h-4 w-4 rounded border-slate-300 accent-[#061D42]"
                  />

                  Select loaded results ({recipients.length})
                </label>

                <button
                  type="button"
                  onClick={() => {
                    setSelected(new Map());
                    setWhatsappError("");
                    setWhatsappOpened(false);
                  }}
                  disabled={
                    selected.size === 0 ||
                    sending ||
                    Boolean(sendProgress?.completed)
                  }
                  className="text-xs font-bold text-slate-500 hover:text-[#061D42] disabled:opacity-40"
                >
                  Clear selection
                </button>
              </div>

              <div className="max-h-[320px] overflow-y-auto">
                {recipientLoading && recipients.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 px-4 py-10 text-xs text-slate-500">
                    <LoaderCircle
                      size={17}
                      className="animate-spin text-[#FFA928]"
                    />
                    Searching recipients...
                  </div>
                ) : recipientError ? (
                  <div className="px-4 py-10 text-center">
                    <AlertCircle
                      size={25}
                      className="mx-auto text-red-400"
                    />

                    <p className="mt-2 text-sm font-bold text-slate-700">
                      Recipient search unavailable
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      Review the access message above or try another recipient type.
                    </p>
                  </div>
                ) : recipients.length === 0 ? (
                  <div className="px-4 py-10 text-center">
                    <UserRound
                      size={25}
                      className="mx-auto text-slate-300"
                    />

                    <p className="mt-2 text-sm font-bold text-slate-700">
                      No recipients found
                    </p>

                    <p className="mt-1 text-xs text-slate-500">
                      Try another name or identifier.
                    </p>
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {recipients.map((recipient) => (
                      <li key={recipient.id}>
                        <label className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-blue-50/50 sm:px-5">
                          <input
                            type="checkbox"
                            checked={selected.has(recipient.id)}
                            onChange={(event) =>
                              toggleRecipient(recipient, event.target.checked)
                            }
                            disabled={
                              sending || Boolean(sendProgress?.completed)
                            }
                            className="h-4 w-4 shrink-0 rounded border-slate-300 accent-[#061D42]"
                          />

                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#061D42] text-white">
                            <UserRound size={16} />
                          </span>

                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-bold text-[#061D42]">
                              {recipient.name}
                            </span>

                            <span className="mt-0.5 block truncate text-[11px] text-slate-500">
                              {recipient.identifier ||
                                recipientLabels[recipientType]}
                            </span>
                          </span>

                          {selected.has(recipient.id) && (
                            <Check
                              size={16}
                              className="shrink-0 text-emerald-600"
                            />
                          )}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {nextOffset !== null && (
                <div className="border-t border-slate-100 p-3 text-center">
                  <button
                    type="button"
                    onClick={() => void loadMore()}
                    disabled={
                      loadingMore ||
                      recipientLoading ||
                      sending ||
                      Boolean(sendProgress?.completed)
                    }
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#061D42] hover:bg-slate-50 disabled:opacity-50"
                  >
                    {loadingMore && (
                      <LoaderCircle size={14} className="animate-spin" />
                    )}

                    Load more recipients
                  </button>
                </div>
              )}
            </div>

            {selected.size > 0 && (
              <div className="border-t border-slate-100 p-4 sm:px-5">
                <h3 className="text-xs font-bold uppercase text-slate-500">
                  Selected recipients
                </h3>

                <ul className="mt-2 flex max-h-32 flex-wrap gap-2 overflow-y-auto">
                  {selectedRecipients.map((recipient) => (
                    <li
                      key={recipient.id}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-1 pl-2.5 pr-1 text-xs text-slate-700"
                    >
                      <span className="max-w-[220px] truncate">
                        {recipient.name}
                        {recipient.identifier
                          ? ` · ${recipient.identifier}`
                          : ""}
                      </span>

                      <button
                        type="button"
                        onClick={() => toggleRecipient(recipient, false)}
                        disabled={
                          sending || Boolean(sendProgress?.completed)
                        }
                        aria-label={`Remove ${recipient.name}`}
                        className="rounded p-1 text-slate-400 hover:bg-white hover:text-red-600 disabled:opacity-50"
                      >
                        <X size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-4 py-4 sm:px-5">
              <div className="flex items-center gap-2">
                <MessageSquareText
                  size={17}
                  className="text-[#FFA928]"
                />

                <h2 className="text-base font-extrabold text-[#061D42]">
                  Notification content
                </h2>
              </div>

              <div
                className="mt-3 flex flex-wrap gap-2"
                aria-label="Notification channel"
              >
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#061D42] bg-blue-50 px-3 py-1.5 text-xs font-bold text-[#061D42]">
                  <Bell size={13} />
                  In-App
                </span>

                <span
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-400"
                  aria-disabled="true"
                >
                  SMS · Coming Soon
                </span>

                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
                  WhatsApp · Manual Send
                </span>
              </div>
            </div>

            <div className="space-y-4 p-4 sm:p-5">
              <label className="block text-xs font-semibold text-slate-600">
                Notification title

                <input
                  className={`${inputClass} mt-1`}
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={160}
                  disabled={sending || Boolean(sendProgress?.completed)}
                  aria-invalid={Boolean(titleError)}
                  aria-describedby={
                    titleError
                      ? "notification-title-error"
                      : "notification-title-count"
                  }
                />

                <span className="mt-1 flex justify-between gap-2 text-[10px] font-normal">
                  <span
                    id="notification-title-count"
                    className="text-slate-400"
                  >
                    {characterLength(title)}/160
                  </span>

                  {titleError && (
                    <span
                      id="notification-title-error"
                      className="text-red-700"
                      role="alert"
                    >
                      {titleError}
                    </span>
                  )}
                </span>
              </label>

              <label className="block text-xs font-semibold text-slate-600">
                Notification message

                <textarea
                  className={`${inputClass} mt-1 min-h-36 resize-y leading-6`}
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  maxLength={5000}
                  disabled={sending || Boolean(sendProgress?.completed)}
                  aria-invalid={Boolean(messageError)}
                  aria-describedby={
                    messageError
                      ? "notification-message-error"
                      : "notification-message-count"
                  }
                />

                <span className="mt-1 flex justify-between gap-2 text-[10px] font-normal">
                  <span
                    id="notification-message-count"
                    className="text-slate-400"
                  >
                    {characterLength(message)}/5,000
                  </span>

                  {messageError && (
                    <span
                      id="notification-message-error"
                      className="text-red-700"
                      role="alert"
                    >
                      {messageError}
                    </span>
                  )}
                </span>
              </label>

              <div className="rounded-lg border border-emerald-100 bg-emerald-50 p-3">
                <p className="text-xs font-bold text-emerald-900">
                  WhatsApp message
                </p>

                <p className="mt-1 text-[11px] leading-5 text-emerald-800">
                  Select exactly one Parent or Staff member. WhatsApp will open with the title and message already filled in. You will press Send yourself.
                </p>

                {recipientType === "student" && (
                  <p className="mt-2 text-[11px] font-semibold text-amber-800">
                    Select Parent or Staff to use WhatsApp.
                  </p>
                )}

                {recipientType !== "student" &&
                  selectedRecipients.length > 1 && (
                    <p className="mt-2 text-[11px] font-semibold text-amber-800">
                      WhatsApp requires one selected recipient at a time.
                    </p>
                  )}

                {canUseWhatsApp && !normalizedWhatsAppNumber && (
                  <p className="mt-2 text-[11px] font-semibold text-amber-800">
                    No valid registered WhatsApp/mobile number was found for the selected recipient.
                  </p>
                )}

                {canUseWhatsApp && normalizedWhatsAppNumber && (
                  <p className="mt-2 text-[11px] font-semibold text-emerald-800">
                    A valid WhatsApp number is available for the selected recipient.
                  </p>
                )}
              </div>

              {whatsappError && (
                <div
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800"
                  role="alert"
                >
                  <AlertCircle
                    size={15}
                    className="mt-0.5 shrink-0"
                  />

                  <span>{whatsappError}</span>
                </div>
              )}

              {whatsappOpened && (
                <div
                  className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800"
                  role="status"
                >
                  <CircleCheck
                    size={15}
                    className="mt-0.5 shrink-0"
                  />

                  <span>
                    WhatsApp opened. Review the message and press Send in WhatsApp.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="text-xs text-slate-500">
                  In-App creates notifications. WhatsApp opens a prefilled message; it does not send automatically.
                </p>

                {!sendProgress?.completed ? (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={openWhatsApp}
                      disabled={
                        sending ||
                        Boolean(sendProgress?.completed) ||
                        !canUseWhatsApp
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-[#128C7E] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#075E54] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <MessageSquareText size={16} />
                      Open WhatsApp
                    </button>

                    <button
                      type="button"
                      onClick={requestConfirmation}
                      disabled={
                        sending || Boolean(sendProgress?.completed)
                      }
                      className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-sm font-bold text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {sending ? (
                        <LoaderCircle
                          size={16}
                          className="animate-spin"
                        />
                      ) : (
                        <Send size={15} />
                      )}

                      {sending ? "Sending..." : "Review In-App"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={startNewNotification}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#FFA928] px-4 py-2.5 text-sm font-bold text-[#061D42] hover:bg-orange-300"
                  >
                    <MessageSquareText size={15} />
                    New notification
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>

        <aside className="space-y-5">
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4">
              <div>
                <h2 className="text-sm font-extrabold text-[#061D42]">
                  Live preview
                </h2>

                <p className="mt-1 text-[11px] text-slate-500">
                  Preview only. Nothing is sent.
                </p>
              </div>

              <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-[10px] font-bold text-[#061D42]">
                IN-APP
              </span>
            </div>

            <div className="bg-[#F4F6FA] p-4 sm:p-5">
              <div className="mb-4 flex items-center gap-3">
                <Image
                  src="/logo.png"
                  alt="TCSS logo"
                  width={38}
                  height={38}
                  className="rounded-md bg-white p-1"
                />

                <div>
                  <p className="text-xs font-extrabold text-[#061D42]">
                    The Creative Schooling System™
                  </p>

                  <p className="mt-0.5 text-[10px] text-slate-500">
                    A Project of RHB Group
                  </p>
                </div>
              </div>

              <article className="min-h-36 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-[10px] font-semibold uppercase text-[#FFA928]">
                  Notification · {recipientLabels[recipientType]}
                </p>

                <h3 className="mt-2 break-words text-sm font-extrabold text-[#061D42]">
                  {title.trim() || "Your title will appear here"}
                </h3>

                <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">
                  {message.trim() ||
                    "Your message preview will appear here."}
                </p>

                {selectedRecipients.length > 0 && (
                  <p className="mt-4 border-t border-slate-100 pt-2 text-[10px] text-slate-400">
                    Prepared for {selectedRecipients.length} selected{" "}
                    {recipientLabels[recipientType].toLowerCase()}
                    {selectedRecipients.length === 1 ? "" : "s"}
                  </p>
                )}
              </article>
            </div>
          </section>

          {recipientType !== "student" && (
            <section className="overflow-hidden rounded-xl border border-emerald-200 bg-white shadow-sm">
              <div className="border-b border-emerald-100 bg-emerald-50 px-4 py-3">
                <div className="flex items-center gap-2">
                  <MessageSquareText
                    size={17}
                    className="text-emerald-700"
                  />

                  <h2 className="text-sm font-extrabold text-emerald-900">
                    WhatsApp preview
                  </h2>
                </div>

                <p className="mt-1 text-[11px] text-emerald-800">
                  This is the text prepared for WhatsApp.
                </p>
              </div>

              <div className="bg-[#F0F2F5] p-4">
                <div className="ml-auto max-w-[95%] rounded-xl rounded-tr-sm bg-[#D9FDD3] p-3 shadow-sm">
                  <p className="whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">
                    {title.trim() || "Your title will appear here"}

                    {"\n\n"}

                    {message.trim() || "Your message will appear here."}
                  </p>

                  <p className="mt-2 text-right text-[9px] text-slate-500">
                    WhatsApp message preview
                  </p>
                </div>

                <p className="mt-3 text-center text-[10px] text-slate-500">
                  Not sent. WhatsApp will open only when you press the button.
                </p>
              </div>
            </section>
          )}

          {sendProgress && (
            <section
              className="rounded-xl border border-slate-200 bg-white shadow-sm"
              aria-live="polite"
            >
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4">
                <div>
                  <h2 className="text-sm font-extrabold text-[#061D42]">
                    Send results
                  </h2>

                  <p className="mt-1 text-[11px] text-slate-500">
                    {sendProgress.completed
                      ? "All requests completed. Failed items are not retried."
                      : `Sending ${sendProgress.outcomes.length} of ${sendProgress.total}...`}
                  </p>
                </div>

                {sendProgress.completed ? (
                  <CheckCheck
                    size={19}
                    className="text-emerald-600"
                  />
                ) : (
                  <LoaderCircle
                    size={18}
                    className="animate-spin text-[#FFA928]"
                  />
                )}
              </div>

              <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100">
                <div className="p-3 text-center">
                  <p className="text-lg font-extrabold text-[#061D42]">
                    {sendProgress.total}
                  </p>
                  <p className="text-[10px] text-slate-500">Selected</p>
                </div>

                <div className="p-3 text-center">
                  <p className="text-lg font-extrabold text-emerald-700">
                    {successCount}
                  </p>
                  <p className="text-[10px] text-slate-500">Created</p>
                </div>

                <div className="p-3 text-center">
                  <p className="text-lg font-extrabold text-red-700">
                    {failureCount}
                  </p>
                  <p className="text-[10px] text-slate-500">Failed</p>
                </div>
              </div>

              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
                {sendProgress.outcomes.map((outcome) => (
                  <li
                    key={outcome.recipient.id}
                    className="flex items-start gap-2.5 px-4 py-3"
                  >
                    {outcome.success ? (
                      <CircleCheck
                        size={16}
                        className="mt-0.5 shrink-0 text-emerald-600"
                      />
                    ) : (
                      <AlertCircle
                        size={16}
                        className="mt-0.5 shrink-0 text-red-600"
                      />
                    )}

                    <span className="min-w-0">
                      <span className="block truncate text-xs font-bold text-slate-800">
                        {outcome.recipient.name}
                      </span>

                      <span
                        className={`mt-0.5 block text-[10px] ${
                          outcome.success
                            ? "text-emerald-700"
                            : "text-red-700"
                        }`}
                      >
                        {outcome.message}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-2.5">
              <AlertCircle
                size={16}
                className="mt-0.5 shrink-0 text-slate-400"
              />

              <div>
                <h2 className="text-xs font-bold text-[#061D42]">
                  Sender history
                </h2>

                <p className="mt-1 text-[11px] leading-5 text-slate-500">
                  Sender-wide history is not available through the recipient-scoped inbox API. This panel shows the results of the current In-App send only; recipient inbox access remains protected by RLS. WhatsApp messages are manually sent from WhatsApp and are not recorded as sent by TCSS.
                </p>
              </div>
            </div>
          </section>
        </aside>
      </section>

      {confirmationOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !sending) {
              setConfirmationOpen(false);
            }
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="notification-confirm-title"
            className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 p-5">
              <div>
                <h2
                  id="notification-confirm-title"
                  className="text-base font-extrabold text-[#061D42]"
                >
                  Confirm notification send
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  This creates one in-app notification per recipient.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setConfirmationOpen(false)}
                disabled={sending}
                aria-label="Close confirmation"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-50"
              >
                <X size={17} />
              </button>
            </div>

            <div className="space-y-3 p-5">
              <dl className="grid grid-cols-[120px_1fr] gap-y-2 text-xs">
                <dt className="text-slate-500">Recipients</dt>

                <dd className="font-bold text-slate-800">
                  {selectedRecipients.length}{" "}
                  {recipientLabels[recipientType].toLowerCase()}
                  {selectedRecipients.length === 1 ? "" : "s"}
                </dd>

                <dt className="text-slate-500">Channel</dt>
                <dd className="font-bold text-slate-800">In-App</dd>

                <dt className="text-slate-500">Title</dt>
                <dd className="break-words font-bold text-slate-800">
                  {title.trim()}
                </dd>
              </dl>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="text-[10px] font-bold uppercase text-slate-500">
                  Message preview
                </p>

                <p className="mt-1 whitespace-pre-wrap break-words text-xs leading-5 text-slate-700">
                  {message.trim()}
                </p>
              </div>

              <p className="text-[11px] leading-5 text-amber-800">
                Please confirm the recipient selection and content. Failed requests will not be retried automatically.
              </p>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 p-4">
              <button
                type="button"
                onClick={() => setConfirmationOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Review again
              </button>

              <button
                type="button"
                onClick={() => void sendNotifications()}
                disabled={sending}
                className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-900 disabled:opacity-50"
              >
                {sending ? (
                  <LoaderCircle
                    size={14}
                    className="animate-spin"
                  />
                ) : (
                  <Send size={14} />
                )}

                Confirm and send
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
