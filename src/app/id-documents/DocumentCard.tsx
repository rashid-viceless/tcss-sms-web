"use client";

import { useEffect, useRef, useState } from "react";
import { Image as ImageIcon } from "lucide-react";
import type {
  DesignDocument,
  DesignElement,
  IdDocumentCategory,
  IdDocumentRecord,
} from "@/lib/id-documents";

type DocumentCardProps = {
  category: IdDocumentCategory;
  design: DesignDocument;
  record: IdDocumentRecord;
  side?: "front" | "back";
  className?: string;
};

function CodeGraphic({
  type,
  value,
}: {
  type: "barcode" | "qr";
  value: string;
}) {
  const barcodeRef = useRef<SVGSVGElement>(null);
  const [state, setState] = useState<{
    key: string;
    source: string;
    error: string;
    ready: boolean;
  }>({ key: "", source: "", error: "", ready: false });
  const key = `${type}:${value}`;
  const currentState =
    state.key === key
      ? state
      : {
          key,
          source: "",
          error: value ? "" : "Add a value to generate this code.",
          ready: !value,
        };

  useEffect(() => {
    let active = true;

    if (!value) return () => { active = false; };

    if (type === "qr") {
      void import("qrcode")
        .then((QRCode) => QRCode.toDataURL(value, { margin: 1, width: 240 }))
        .then((source) => {
          if (active) setState({ key, source, error: "", ready: true });
        })
        .catch((cause: unknown) => {
          console.error("QR code generation failed:", cause);
          if (active) setState({ key, source: "", error: "Unable to generate QR code.", ready: true });
        });
    } else {
      void import("jsbarcode")
        .then((module) => {
          if (!active || !barcodeRef.current) return;
          module.default(barcodeRef.current, value, {
            format: "CODE128",
            displayValue: true,
            fontSize: 11,
            margin: 2,
            width: 1.5,
            height: 34,
          });
          setState({ key, source: "", error: "", ready: true });
        })
        .catch((cause: unknown) => {
          console.error("Barcode generation failed:", cause);
          if (active) setState({ key, source: "", error: "Unable to generate barcode.", ready: true });
        });
    }

    return () => {
      active = false;
    };
  }, [key, type, value]);

  return (
    <div
      className="document-code h-full w-full"
      data-code-ready={currentState.ready || currentState.error ? "true" : "false"}
      data-code-error={currentState.error ? "true" : "false"}
    >
      {currentState.error ? (
        <div className="flex h-full w-full items-center justify-center bg-slate-50 p-1 text-center text-[9px] text-slate-500">
          {currentState.error}
        </div>
      ) : type === "qr" ? (
        currentState.source ? (
          // The generated QR is an in-memory data URL; no record data is sent to an external service.
          // eslint-disable-next-line @next/next/no-img-element
          <img className="h-full w-full object-contain" src={currentState.source} alt="QR code" />
        ) : (
          <div className="h-full w-full animate-pulse bg-slate-100" />
        )
      ) : (
        <svg ref={barcodeRef} className="h-full w-full" aria-label="Barcode" />
      )}
    </div>
  );
}

function fieldValue(element: DesignElement, record: IdDocumentRecord) {
  if (element.type === "text") return element.text || "";
  if (element.field) return record.fields[element.field] || "";
  return "";
}

export default function DocumentCard({
  category,
  design,
  record,
  side = "front",
  className = "",
}: DocumentCardProps) {
  const background =
    side === "front" ? design.frontBackground : design.backBackground;

  return (
    <div
      className={`relative isolate overflow-hidden border border-slate-200 shadow-sm print:shadow-none ${className}`}
      style={{
        width: design.width,
        height: design.height,
        backgroundColor: background,
        backgroundImage: design.backgroundImage
          ? `url("${design.backgroundImage}")`
          : undefined,
        backgroundPosition: "center",
        backgroundSize: "cover",
        borderColor: design.borderColor || "#e2e8f0",
        borderWidth: design.borderWidth ?? 1,
        borderRadius: design.cornerRadius ?? 0,
      }}
      data-document-category={category}
      data-document-side={side}
    >
      {design.elements
        .filter((element) => element.side === side && !element.hidden)
        .map((element) => {
          const value = fieldValue(element, record);
          const style = {
            left: element.x,
            top: element.y,
            width: element.width,
            height: element.height,
            color: element.color || "#17233b",
            backgroundColor: element.background || "transparent",
            fontFamily: element.fontFamily || "Arial",
            fontSize: element.fontSize || 12,
            fontWeight: element.fontWeight || "normal",
            textAlign: element.align || "left",
            letterSpacing: element.letterSpacing || 0,
            borderRadius: element.borderRadius || 0,
            transform: element.rotation
              ? `rotate(${element.rotation}deg)`
              : undefined,
          } as const;

          if (element.type === "photo") {
            return (
              <div
                key={element.id}
                className="absolute flex items-center justify-center overflow-hidden border border-slate-300 bg-slate-100"
                style={style}
              >
                {(element.field === "father_photo" ? record.fatherPhotoUrl : record.photoUrl) ? (
                  // Existing profile photo URLs are loaded from the school database.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className="h-full w-full object-cover"
                    src={element.field === "father_photo" ? record.fatherPhotoUrl || "" : record.photoUrl || ""}
                    alt={element.field === "father_photo" ? "Father photo" : `${record.label} photo`}
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-slate-400">
                    <ImageIcon size={18} />
                    <span className="text-[9px]">Photo</span>
                  </div>
                )}
              </div>
            );
          }

          if (element.type === "image") {
            return (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={element.id}
                className="absolute object-contain"
                style={style}
                src={element.src}
                alt="Design element"
              />
            );
          }

          if (element.type === "shape") {
            return (
              <div
                key={element.id}
                className="absolute border border-black/10"
                style={style}
              />
            );
          }

          if (element.type === "barcode" || element.type === "qr") {
            const codeValue = element.field
              ? record.fields[element.field] || ""
              : record.id;
            return (
              <div key={element.id} className="absolute overflow-hidden" style={style}>
                <CodeGraphic type={element.type} value={codeValue} />
              </div>
            );
          }

          return (
            <div
              key={element.id}
              className="absolute overflow-hidden whitespace-pre-wrap leading-tight"
              style={style}
              title={value}
            >
              {value}
            </div>
          );
        })}
    </div>
  );
}
