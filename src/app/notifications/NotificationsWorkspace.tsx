"use client";

import { Bell, FileText, Send } from "lucide-react";
import { useState } from "react";
import NotificationBell from "./NotificationBell";
import NotificationComposer from "./NotificationComposer";
import NotificationDesignStudio from "./NotificationDesignStudio";

type View = "compose" | "studio";

export default function NotificationsWorkspace() {
  const [view, setView] = useState<View>("compose");
  const [studioMounted, setStudioMounted] = useState(false);

  const openStudio = () => {
    setStudioMounted(true);
    setView("studio");
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-800">
      <div className="mx-auto max-w-[1600px] px-3 pt-3 sm:px-6 sm:pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm sm:px-4">
          <div className="flex items-center gap-1" role="tablist" aria-label="Notification tools">
            <button
              type="button"
              role="tab"
              id="notifications-compose-tab"
              aria-selected={view === "compose"}
              aria-controls="notifications-compose-panel"
              onClick={() => setView("compose")}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition ${
                view === "compose"
                  ? "bg-[#061D42] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <Send size={14} /> Compose
            </button>
            <button
              type="button"
              role="tab"
              id="notifications-studio-tab"
              aria-selected={view === "studio"}
              aria-controls="notifications-studio-panel"
              onClick={openStudio}
              className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition ${
                view === "studio"
                  ? "bg-[#061D42] text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              <FileText size={14} /> Design Studio
            </button>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden items-center gap-1.5 text-[11px] font-semibold text-slate-500 sm:inline-flex">
              <Bell size={14} className="text-[#FFA928]" /> In-App notifications
            </span>
            <NotificationBell />
          </div>
        </div>
      </div>

      <section
        id="notifications-compose-panel"
        role="tabpanel"
        aria-labelledby="notifications-compose-tab"
        hidden={view !== "compose"}
        className="mx-auto max-w-[1600px] px-3 pb-6 pt-4 sm:px-6 sm:pt-5"
      >
        <NotificationComposer active={view === "compose"} />
      </section>

      {studioMounted && (
        <section
          id="notifications-studio-panel"
          role="tabpanel"
          aria-labelledby="notifications-studio-tab"
          hidden={view !== "studio"}
        >
          <NotificationDesignStudio />
        </section>
      )}
    </div>
  );
}