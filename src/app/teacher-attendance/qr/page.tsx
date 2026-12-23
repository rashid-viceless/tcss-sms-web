"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import {
  BrowserMultiFormatReader,
  type IScannerControls,
} from "@zxing/browser";
import {
  BarcodeFormat,
  DecodeHintType,
} from "@zxing/library";
import {
  Camera,
  CameraOff,
  CheckCircle2,
  QrCode,
  UserRound,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import { speakApproval } from "@/lib/voiceFeedback";

type TeacherAttendance = {
  success?: boolean;
  duplicate?: boolean;
  attendance_date?: string;
  staff_id?: string;
  employee_number?: string;
  teacher_name?: string;
  photo_url?: string | null;
  designation?: string | null;
  attendance_status?: string;
  attendance_record_id?: string;
  created_at?: string;
  message?: string;
  error?: string;
};

export default function TeacherBarcodeAttendancePage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const readerRef = useRef<BrowserMultiFormatReader | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const processingRef = useRef(false);
  const mountedRef = useRef(true);

  const [scanning, setScanning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [employeeNumber, setEmployeeNumber] = useState("");
  const [attendance, setAttendance] =
    useState<TeacherAttendance | null>(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [cameraMessage, setCameraMessage] = useState("");

  const stopCamera = useCallback(() => {
    controlsRef.current?.stop();
    controlsRef.current = null;
    readerRef.current = null;

    const videoElement = videoRef.current;

    if (videoElement) {
      const stream = videoElement.srcObject as MediaStream | null;

      stream?.getTracks().forEach((track) => track.stop());
      videoElement.srcObject = null;
    }

    if (mountedRef.current) {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    // Preload voices so first scan speaks smoothly
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
    }

    return () => {
      mountedRef.current = false;

      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }

      controlsRef.current?.stop();
      controlsRef.current = null;
      readerRef.current = null;

      const videoElement = videoRef.current;
      const stream = videoElement?.srcObject as MediaStream | null;

      stream?.getTracks().forEach((track) => track.stop());

      if (videoElement) {
        videoElement.srcObject = null;
      }
    };
  }, []);

  const submitBarcode = useCallback(
    async (barcodeValue: string) => {
      const value = barcodeValue.trim();

      if (!value || processingRef.current) return;

      processingRef.current = true;

      if (mountedRef.current) {
        setLoading(true);
        setErrorMessage("");
        setAttendance(null);
        setEmployeeNumber(value);
      }

      try {
        const response = await fetch("/api/teacher-attendance/qr-scan", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            employee_number: value,
          }),
        });

        const payload: unknown = await response.json();

        const payloadObject =
          typeof payload === "object" && payload !== null
            ? (payload as Record<string, unknown>)
            : {};

        const result = (
          payloadObject.data ?? payloadObject
        ) as TeacherAttendance;

        if (
          !response.ok ||
          result?.success === false ||
          result?.error
        ) {
          throw new Error(
            result?.error ||
              result?.message ||
              (typeof payloadObject.message === "string"
                ? payloadObject.message
                : undefined) ||
              "Teacher attendance could not be marked."
          );
        }

        if (mountedRef.current) {
          setAttendance(result);
          stopCamera();

          // Speak approval message when card/attendance is approved
          const spokenText = result.teacher_name
            ? `${result.teacher_name}, card is approved`
            : "Card is approved";
          speakApproval(spokenText);
        }
      } catch (error) {
        if (mountedRef.current) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Something went wrong. Please try again."
          );
        }
      } finally {
        processingRef.current = false;

        if (mountedRef.current) {
          setLoading(false);
        }
      }
    },
    [stopCamera]
  );

  const startCamera = async () => {
    setErrorMessage("");
    setCameraMessage("");
    setAttendance(null);

    const videoElement = videoRef.current;

    if (!videoElement) {
      setCameraMessage("Camera preview is not ready.");
      return;
    }

    try {
      stopCamera();

      const hints = new Map();

      // Teacher ID card now uses a square QR code.
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.QR_CODE,
      ]);

      hints.set(DecodeHintType.TRY_HARDER, true);

      const reader = new BrowserMultiFormatReader(hints);
      readerRef.current = reader;

      const controls = await reader.decodeFromConstraints(
        {
          audio: false,
          video: {
            facingMode: {
              ideal: "environment",
            },
            width: {
              ideal: 1920,
            },
            height: {
              ideal: 1080,
            },
          },
        },
        videoElement,
        (result) => {
          if (!result || processingRef.current) return;

          const decodedValue = result.getText().trim();

          if (decodedValue) {
            console.log("Teacher QR detected:", decodedValue);
            void submitBarcode(decodedValue);
          }
        }
      );

      controlsRef.current = controls;

      if (mountedRef.current) {
        setScanning(true);
      } else {
        controls.stop();
      }
    } catch (error) {
      console.error("Teacher QR scanner error:", error);

      if (mountedRef.current) {
        setCameraMessage(
          error instanceof Error
            ? error.message
            : "Unable to start camera. Please allow camera permission."
        );
      }

      stopCamera();
    }
  };

  const resetScanner = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    stopCamera();
    processingRef.current = false;
    setAttendance(null);
    setErrorMessage("");
    setCameraMessage("");
    setEmployeeNumber("");
  };

  const handleManualSubmit = (
    event: FormEvent<HTMLFormElement>
  ) => {
    event.preventDefault();
    void submitBarcode(employeeNumber);
  };

  return (
    <main className="min-h-screen bg-slate-100 px-4 py-8">
      <div className="mx-auto max-w-5xl">

        <div className="mb-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-amber-600">
              <QrCode size={19} />
              TEACHER ATTENDANCE
            </div>

            <h1 className="text-2xl font-bold text-[#061D42] sm:text-3xl">
              Teacher QR Scanner
            </h1>

            <p className="mt-2 text-sm text-slate-500">
              Scan the square QR code printed on the teacher ID card.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start rounded-full border border-blue-100 bg-white px-4 py-2 text-sm font-semibold text-[#061D42]">
            <span className="h-2.5 w-2.5 rounded-full bg-green-500" />
            QR Code Scanner
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">

          {/* QR CAMERA SCANNER */}

          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="font-bold text-[#061D42]">
                  QR Code Scanner
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Place the complete square QR code inside the frame.
                </p>
              </div>

              <QrCode className="text-amber-500" size={27} />
            </div>

            <div className="p-5">

              <div className="relative flex min-h-[320px] items-center justify-center overflow-hidden rounded-xl bg-slate-950">

                <video
                  ref={videoRef}
                  className={`h-full max-h-[420px] min-h-[320px] w-full object-cover ${
                    scanning ? "block" : "hidden"
                  }`}
                  muted
                  playsInline
                  autoPlay
                />

                {!scanning && (
                  <div className="flex flex-col items-center px-5 py-10 text-center text-white">
                    <CameraOff size={48} className="mb-4 text-slate-400" />
                    <p className="font-semibold">
                      Camera is not running
                    </p>
                    <p className="mt-2 text-sm text-slate-400">
                      Start camera to scan teacher QR code.
                    </p>
                  </div>
                )}

                {scanning && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="relative aspect-square w-[min(70%,260px)] rounded-xl border-2 border-amber-400">
                      <span className="absolute -left-1 -top-1 h-6 w-6 border-l-4 border-t-4 border-amber-400" />
                      <span className="absolute -right-1 -top-1 h-6 w-6 border-r-4 border-t-4 border-amber-400" />
                      <span className="absolute -bottom-1 -left-1 h-6 w-6 border-b-4 border-l-4 border-amber-400" />
                      <span className="absolute -bottom-1 -right-1 h-6 w-6 border-b-4 border-r-4 border-amber-400" />

                      <div className="absolute inset-0 flex items-center justify-center">
                        <QrCode
                          size={35}
                          className="text-amber-400 opacity-60"
                        />
                      </div>
                    </div>
                  </div>
                )}

              </div>

              <div className="mt-4 flex flex-wrap gap-3">

                {!scanning ? (
                  <button
                    type="button"
                    onClick={startCamera}
                    disabled={loading}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#061D42] px-5 py-3 font-semibold text-white hover:bg-blue-950 disabled:opacity-50"
                  >
                    <Camera size={19} />
                    Start QR Scanner
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-3 font-semibold text-white hover:bg-red-700"
                  >
                    <CameraOff size={19} />
                    Stop Camera
                  </button>
                )}

                <button
                  type="button"
                  onClick={resetScanner}
                  className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 px-5 py-3 font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RefreshCw size={18} />
                  Reset
                </button>

              </div>

              {cameraMessage && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  {cameraMessage}
                </div>
              )}

              <div className="mt-4 rounded-xl bg-blue-50 p-4 text-sm leading-6 text-blue-900">
                <strong>QR Scanning Tips:</strong>
                <ul className="mt-1 list-inside list-disc text-blue-800">
                  <li>Keep the complete square QR code inside the frame.</li>
                  <li>Hold the ID card straight toward the camera.</li>
                  <li>Keep the camera focused.</li>
                  <li>Avoid glare and low light.</li>
                  <li>Move the card closer or farther if needed.</li>
                  <li>Make sure the QR code is clear and not damaged.</li>
                </ul>
              </div>

            </div>
          </section>

          {/* ATTENDANCE RESULT */}

          <section className="space-y-6">

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center gap-2">
                <UserRound className="text-amber-500" size={22} />
                <h2 className="font-bold text-[#061D42]">
                  Manual Employee Number
                </h2>
              </div>

              <form onSubmit={handleManualSubmit} className="space-y-3">
                <input
                  type="text"
                  value={employeeNumber}
                  onChange={(event) =>
                    setEmployeeNumber(event.target.value)
                  }
                  placeholder="Example: TCSS-T-001"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                />

                <button
                  type="submit"
                  disabled={loading || !employeeNumber.trim()}
                  className="w-full rounded-xl bg-amber-500 px-5 py-3 font-bold text-[#061D42] hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading
                    ? "Processing..."
                    : "Mark Teacher Attendance"}
                </button>
              </form>

              <p className="mt-3 text-xs text-slate-500">
                Manual entry is available as an alternative. QR scans
                are submitted automatically.
              </p>
            </div>

            {loading && (
              <div className="flex items-center gap-3 rounded-2xl border border-blue-100 bg-white p-5 text-sm font-medium text-[#061D42] shadow-sm">
                <RefreshCw className="animate-spin" size={20} />
                Processing teacher attendance...
              </div>
            )}

            {errorMessage && (
              <div className="flex gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">
                <AlertCircle className="mt-0.5 shrink-0" size={21} />
                <div>
                  <p className="font-bold">
                    Attendance not marked
                  </p>
                  <p className="mt-1">{errorMessage}</p>
                </div>
              </div>
            )}

            {attendance && (
              <div className="overflow-hidden rounded-2xl border border-green-200 bg-white shadow-sm">

                <div className="flex items-center gap-3 bg-green-600 px-5 py-4 text-white">
                  <CheckCircle2 size={25} />
                  <div>
                    <h2 className="font-bold">
                      Attendance Confirmed
                    </h2>
                    <p className="text-sm text-green-50">
                      {attendance.duplicate
                        ? "This teacher was already marked today."
                        : "Teacher attendance marked successfully."}
                    </p>
                  </div>
                </div>

                <div className="p-5">

                  <div className="flex items-center gap-4">
                    {attendance.photo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={attendance.photo_url}
                        alt={attendance.teacher_name || "Teacher"}
                        className="h-20 w-20 rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                        <UserRound size={38} />
                      </div>
                    )}

                    <div className="min-w-0">
                      <h3 className="text-lg font-bold text-[#061D42]">
                        {attendance.teacher_name || "Teacher"}
                      </h3>

                      <p className="mt-1 text-sm text-slate-500">
                        {attendance.designation || "Teacher"}
                      </p>

                      <p className="mt-1 text-sm font-semibold text-amber-600">
                        {attendance.employee_number || employeeNumber}
                      </p>
                    </div>
                  </div>

                  <div className="my-5 border-t border-slate-100" />

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-xs text-slate-500">
                        Attendance Date
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-800">
                        {attendance.attendance_date || "—"}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">
                        Status
                      </p>
                      <p className="mt-1 text-sm font-bold uppercase text-green-700">
                        {attendance.attendance_status || "PRESENT"}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">
                        Marking Result
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-800">
                        {attendance.duplicate
                          ? "Already Marked"
                          : "New Entry"}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-slate-500">
                        Method
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-800">
                        QR Code
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={resetScanner}
                    className="mt-6 w-full rounded-xl bg-[#061D42] px-5 py-3 font-semibold text-white hover:bg-blue-950"
                  >
                    Scan Next Teacher
                  </button>

                </div>
              </div>
            )}

          </section>
        </div>
      </div>
    </main>
  );
}