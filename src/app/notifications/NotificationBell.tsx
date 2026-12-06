
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell,
  CheckCheck,
  LoaderCircle,
  RefreshCw,
} from "lucide-react";

type InboxNotification = {
  id: string;
  notification_type: string | null;
  title: string;
  message: string;
  related_announcement_id: string | null;
  delivery_status: string | null;
  sent_at: string | null;
  read_at: string | null;
  created_at: string | null;
};

type InboxResponse = {
  success: boolean;
  notifications: InboxNotification[];
  unread_count: number;
  pagination: {
    limit: number;
    offset: number;
    total: number;
    has_more: boolean;
    next_offset: number | null;
  };
  error?: string;
};

export default function NotificationBell() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<
    InboxNotification[]
  >([]);
  const [unreadCount, setUnreadCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const requestRef = useRef<Promise<void> | null>(null);

  const loadNotifications = useCallback(async (
    offset = 0,
    append = false
  ) => {
    if (requestRef.current) {
      return requestRef.current;
    }

    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    setError("");

    const request = (async () => {
      try {
      const response = await fetch(
        `/api/notifications?limit=10&offset=${offset}`,
        {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
          },
        }
      );

      const result =
        (await response.json()) as InboxResponse;

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "Unable to load notifications."
        );
      }

      setNotifications((current) => {
        if (!append) return result.notifications ?? [];

        const existingIds = new Set(current.map((item) => item.id));
        return [
          ...current,
          ...(result.notifications ?? []).filter(
            (item) => !existingIds.has(item.id)
          ),
        ];
      });
      setUnreadCount(result.unread_count ?? null);
      setNextOffset(result.pagination?.next_offset ?? null);
      } catch (err) {
        console.error("Notification inbox error:", err);

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load notifications."
        );
      } finally {
        setLoading(false);
        setLoadingMore(false);
        requestRef.current = null;
      }
    })();

    requestRef.current = request;
    return request;
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadNotifications();
    }, 0);

    return () => window.clearTimeout(timer);
  }, [loadNotifications]);

  const handleToggle = () => {
    const nextOpen = !isOpen;

    setIsOpen(nextOpen);

    if (nextOpen) {
      void loadNotifications();
    }
  };

  const handleMarkRead = async (
    notification: InboxNotification
  ) => {
    if (notification.read_at || markingId) return;

    setMarkingId(notification.id);
    setError("");

    try {
      const response = await fetch(
        `/api/notifications/${encodeURIComponent(
          notification.id
        )}/read`,
        {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          headers: {
            Accept: "application/json",
          },
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "Unable to mark notification as read."
        );
      }

      setNotifications((current) =>
        current.map((item) =>
          item.id === notification.id
            ? {
                ...item,
                read_at: new Date().toISOString(),
              }
            : item
        )
      );

      setUnreadCount((current) =>
        current === null ? null : Math.max(0, current - 1)
      );
    } catch (err) {
      console.error("Mark notification read error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Unable to update notification."
      );
    } finally {
      setMarkingId(null);
    }
  };

  const formatDate = (value: string) => {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "";
    }

    return date.toLocaleString("en-PK", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label={
          unreadCount === null
            ? "Notifications"
            : `Notifications, ${unreadCount} unread`
        }
        aria-expanded={isOpen}
        aria-haspopup="true"
        title="Notifications"
        className="relative rounded-lg bg-slate-50 p-2.5 transition hover:bg-orange-50"
      >
        <Bell
          size={19}
          className="text-slate-600"
        />

        {unreadCount !== null && unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-orange-500 px-1 text-[9px] font-bold text-white">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <>
          <button
            type="button"
            aria-label="Close notifications"
            onClick={() => setIsOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />

          <div className="absolute right-0 top-12 z-50 w-[min(360px,calc(100vw-32px))] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#061D42]">
                  Notifications
                </h3>

                <p className="mt-0.5 text-[10px] text-slate-400">
                  {unreadCount === null
                    ? loading
                      ? "Loading unread count..."
                      : "Unread count unavailable"
                    : `${unreadCount} unread notifications`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => void loadNotifications()}
                disabled={loading}
                aria-label="Refresh notifications"
                title="Refresh"
                className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 disabled:opacity-50"
              >
                <RefreshCw
                  size={15}
                  className={loading ? "animate-spin" : ""}
                />
              </button>
            </div>

            {error && (
              <div className="border-b border-red-100 bg-red-50 px-4 py-3">
                <p className="text-xs text-red-700">
                  {error}
                </p>

                <button
                  type="button"
                  onClick={() => void loadNotifications()}
                  className="mt-2 text-[11px] font-bold text-red-700 underline"
                >
                  Try Again
                </button>
              </div>
            )}

            <div className="max-h-[420px] overflow-y-auto">
              {loading && notifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center px-5 py-12">
                  <LoaderCircle
                    size={25}
                    className="animate-spin text-orange-500"
                  />

                  <p className="mt-3 text-xs text-slate-400">
                    Loading notifications...
                  </p>
                </div>
              ) : notifications.length === 0 ? (
                error ? null : (
                  <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
                    <div className="rounded-full bg-slate-100 p-4">
                      <Bell
                        size={24}
                        className="text-slate-400"
                      />
                    </div>

                    <p className="mt-3 text-sm font-bold text-[#061D42]">
                      No Notifications
                    </p>

                    <p className="mt-1 text-xs text-slate-400">
                      Your notifications will appear here.
                    </p>
                  </div>
                )
              ) : (
                <div className="divide-y divide-slate-100">
                  {notifications.map((notification) => {
                    const isUnread = !notification.read_at;
                    const isMarking =
                      markingId === notification.id;

                    return (
                      <button
                        key={notification.id}
                        type="button"
                        onClick={() =>
                          void handleMarkRead(notification)
                        }
                        disabled={Boolean(markingId)}
                        className={`flex w-full gap-3 px-4 py-4 text-left transition hover:bg-orange-50 disabled:cursor-wait ${
                          isUnread ? "bg-blue-50/50" : "bg-white"
                        }`}
                      >
                        <div className="mt-1 shrink-0">
                          <span
                            className={`block h-2.5 w-2.5 rounded-full ${
                              isUnread
                                ? "bg-orange-500"
                                : "bg-slate-300"
                            }`}
                          />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-[#061D42]">
                              {notification.title}
                            </p>

                            {isMarking && (
                              <LoaderCircle
                                size={14}
                                className="shrink-0 animate-spin text-orange-500"
                              />
                            )}

                            {!isUnread && (
                              <CheckCheck
                                size={14}
                                className="shrink-0 text-emerald-600"
                              />
                            )}
                          </div>

                          <p className="mt-1 line-clamp-3 text-[11px] leading-5 text-slate-500">
                            {notification.message}
                          </p>

                          <p className="mt-2 text-[9px] text-slate-400">
                            {notification.created_at
                              ? formatDate(notification.created_at)
                              : "Date unavailable"}
                          </p>

                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold capitalize text-slate-600">
                              {notification.notification_type?.replaceAll("_", " ") ?? "Type unavailable"}
                            </span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold capitalize text-slate-600">
                              {notification.delivery_status?.replaceAll("_", " ") ?? "Status unavailable"}
                            </span>
                            <span
                              className={`text-[9px] font-semibold ${
                                isUnread ? "text-orange-600" : "text-emerald-700"
                              }`}
                            >
                              {isUnread ? "Unread" : "Read"}
                            </span>
                          </div>

                          {isUnread && (
                            <p className="mt-2 text-[10px] font-semibold text-orange-600">
                              Click to mark as read
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {nextOffset !== null && (
              <div className="border-t border-slate-100 px-4 py-2">
                <button
                  type="button"
                  onClick={() => void loadNotifications(nextOffset, true)}
                  disabled={loading || loadingMore}
                  className="w-full py-1 text-xs font-semibold text-[#061D42] hover:text-orange-600 disabled:opacity-50"
                >
                  {loadingMore ? "Loading..." : "Load more"}
                </button>
              </div>
            )}

            <div className="border-t border-slate-100 bg-slate-50 px-4 py-3">
              <p className="text-center text-[10px] text-slate-400">
                The Creative Schooling System™
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
