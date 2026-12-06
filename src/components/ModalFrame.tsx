"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

export default function ModalFrame({
  children,
  title = "Teacher Management workspace",
  keepDashboardShell = false,
}: {
  children: ReactNode;
  title?: string;
  keepDashboardShell?: boolean;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (
          event.target instanceof Element &&
          event.target.closest("[data-prevent-parent-escape]")
        ) {
          return;
        }
        router.back();
        return;
      }

      if (event.key === "Tab") {
        const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (!focusable?.length) {
          event.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const isInsideDialog =
          dialogRef.current?.contains(document.activeElement) ?? false;
        if (!isInsideDialog) {
          event.preventDefault();
          (event.shiftKey ? last : first).focus();
        } else if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [router]);

  return (
    <div
      className={`fixed inset-0 z-[60] bg-slate-950/45 p-2 backdrop-blur-sm sm:p-4 lg:p-6 ${
        keepDashboardShell ? "lg:bottom-0 lg:left-64 lg:right-0 lg:top-[76px]" : ""
      }`}
    >
      <section
        role="dialog"
        ref={dialogRef}
        tabIndex={-1}
        aria-modal="true"
        aria-label={title}
        className="relative mx-auto flex h-full w-full max-w-[1720px] flex-col overflow-hidden rounded-2xl bg-[#F4F6FA] shadow-2xl sm:rounded-3xl"
      >
        <button
          type="button"
          onClick={() => router.back()}
          aria-label={`Close ${title.replace(" workspace", "")}`}
          className="absolute right-4 top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#FFA928]"
        >
          <X size={20} />
        </button>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
      </section>
    </div>
  );
}
