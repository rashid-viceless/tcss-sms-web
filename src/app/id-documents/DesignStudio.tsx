
"use client";

import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  ImagePlus,
  Lock,
  Plus,
  Redo2,
  Save,
  Shapes,
  Trash2,
  Type,
  Unlock,
  Undo2,
  X,
  QrCode,
  Barcode,
  UserRound,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import DocumentCard from "./DocumentCard";
import {
  CATEGORY_DETAILS,
  CATEGORY_FIELDS,
  DEFAULT_DESIGN,
  type DesignDocument,
  type DesignElement,
  type IdDocumentCategory,
  type IdDocumentRecord,
  type SavedDesign,
} from "@/lib/id-documents";

type Props = {
  category: IdDocumentCategory;
  savedDesign: SavedDesign | null;
  starterDesign: DesignDocument;
  onClose: () => void;
  onSaved: (design: SavedDesign) => void;
};

type DragState = {
  id: string;
  startX: number;
  startY: number;
  elementX: number;
  elementY: number;
};

const fontFamilies = [
  "Arial",
  "Georgia",
  "Verdana",
  "Tahoma",
  "Times New Roman",
  "Courier New",
];

const sampleRecord: IdDocumentRecord = {
  id: "00000000-0000-4000-8000-000000000001",
  label: "Sample record",
  photoUrl: null,
  fields: {
    student_name: "Ayesha Khan",
    admission_number: "TCSS-2026-0142",
    father_name: "Muhammad Khan",
    mother_name: "Sana Khan",
    class_name: "Grade 6",
    section_name: "A",
    academic_session: "2026–2027",
    date_of_birth: "2014-08-15",
    blood_group: "O+",
    phone: "+92 300 1234567",
    teacher_name: "Ms. Sara Ahmed",
    teacher_id: "TCSS-T-001",
    designation: "Teacher",
    department: "Academics",
    joining_date: "2023-08-01",
    email: "sara@example.edu",
    family_id: "F-1034",
    address: "Lahore, Pakistan",
    linked_student: "Ayesha Khan",
  },
};

function newId() {
  return `element-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function readImage(file: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    return Promise.reject(new Error("Use a PNG, JPEG, or WebP image."));
  }

  if (file.size > 500_000) {
    return Promise.reject(new Error("Images must be 500 KB or smaller."));
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("Unable to read the selected image."));
      }
    };

    reader.onerror = () => {
      reject(new Error("Unable to read the selected image."));
    };

    reader.readAsDataURL(file);
  });
}

/**
 * Teacher ID cards now use square QR codes instead of linear barcodes.
 * Existing saved teacher barcode elements are converted when loaded.
 */
function prepareDesign(
  category: IdDocumentCategory,
  source: DesignDocument
): DesignDocument {
  if (category !== "teacher") {
    return source;
  }

  return {
    ...source,
    elements: source.elements.map((element): DesignElement => {
      if (element.type !== "barcode") {
        return element;
      }

      const size = Math.min(
        80,
        Math.max(48, Math.max(element.width, element.height))
      );

      return {
        ...element,
        type: "qr",
        width: size,
        height: size,
        x: Math.max(0, Math.min(element.x, source.width - size)),
        y: Math.max(0, Math.min(element.y, source.height - size)),
        field: "teacher_id",
      };
    }),
  };
}

function numberField(
  label: string,
  value: number,
  onChange: (value: number) => void,
  minimum: number,
  maximum: number
) {
  return (
    <label className="block text-xs font-semibold text-slate-600">
      {label}
      <input
        type="number"
        min={minimum}
        max={maximum}
        value={value}
        onChange={(event) => {
          const parsed = Number(event.target.value);

          if (Number.isFinite(parsed)) {
            onChange(Math.min(maximum, Math.max(minimum, parsed)));
          }
        }}
        className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm font-normal text-slate-800 outline-none focus:border-[#061D42]"
      />
    </label>
  );
}

export default function DesignStudio({
  category,
  savedDesign,
  starterDesign,
  onClose,
  onSaved,
}: Props) {
  const [design, setDesign] = useState<DesignDocument>(() =>
    prepareDesign(
      category,
      savedDesign?.design || starterDesign || DEFAULT_DESIGN
    )
  );

  const [designId, setDesignId] = useState<string | null>(
    savedDesign?.id || null
  );

  const [name, setName] = useState(
    savedDesign?.name || `${CATEGORY_DETAILS[category].shortTitle} design`
  );

  const [isDefault, setIsDefault] = useState(
    savedDesign?.is_default || false
  );

  const [dirty, setDirty] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [side, setSide] = useState<"front" | "back">("front");
  const [zoom, setZoom] = useState(0.9);
  const [previewMode, setPreviewMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const [undoStack, setUndoStack] = useState<DesignDocument[]>([]);
  const [redoStack, setRedoStack] = useState<DesignDocument[]>([]);
  const [drag, setDrag] = useState<DragState | null>(null);

  const stageRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const backgroundInputRef = useRef<HTMLInputElement>(null);

  const selectedElement = useMemo(
    () => design.elements.find((element) => element.id === selectedId) || null,
    [design.elements, selectedId]
  );

  const canFlip =
    category === "student" ||
    category === "teacher" ||
    category === "parent" ||
    category === "admit";

  const previewRecord: IdDocumentRecord =
    category === "admit"
      ? {
          id: "",
          label: "",
          fields: {},
          photoUrl: null,
          fatherPhotoUrl: null,
        }
      : sampleRecord;

  const commit = (next: DesignDocument) => {
    setUndoStack((history) => [...history.slice(-39), design]);
    setRedoStack([]);
    setDesign(next);
    setDirty(true);
    setNotice("");
  };

  const updateElement = (
    id: string,
    changes: Partial<DesignElement>
  ) => {
    commit({
      ...design,
      elements: design.elements.map((element) =>
        element.id === id ? { ...element, ...changes } : element
      ),
    });
  };

  const addElement = (element: Omit<DesignElement, "id">) => {
    const id = newId();

    commit({
      ...design,
      elements: [
        ...design.elements,
        { ...element, id },
      ],
    });

    setSelectedId(id);
  };

  const removeSelected = () => {
    if (!selectedId) return;

    commit({
      ...design,
      elements: design.elements.filter(
        (element) => element.id !== selectedId
      ),
    });

    setSelectedId(null);
  };

  const undo = () => {
    const previous = undoStack.at(-1);

    if (!previous) return;

    setRedoStack((history) => [...history, design]);
    setUndoStack((history) => history.slice(0, -1));
    setDesign(previous);
    setDirty(true);
  };

  const redo = () => {
    const next = redoStack.at(-1);

    if (!next) return;

    setUndoStack((history) => [...history, design]);
    setRedoStack((history) => history.slice(0, -1));
    setDesign(next);
    setDirty(true);
  };

  useEffect(() => {
    if (!drag) return;

    const move = (event: PointerEvent) => {
      const bounds = stageRef.current?.getBoundingClientRect();

      if (!bounds) return;

      const scaleX = bounds.width / design.width;
      const scaleY = bounds.height / design.height;

      const dx = (event.clientX - drag.startX) / scaleX;
      const dy = (event.clientY - drag.startY) / scaleY;

      setDesign((current) => ({
        ...current,
        elements: current.elements.map((element) =>
          element.id === drag.id
            ? {
                ...element,
                x: Math.max(
                  0,
                  Math.min(
                    current.width - element.width,
                    drag.elementX + dx
                  )
                ),
                y: Math.max(
                  0,
                  Math.min(
                    current.height - element.height,
                    drag.elementY + dy
                  )
                ),
              }
            : element
        ),
      }));
    };

    const finish = () => setDrag(null);

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);

    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [drag, design.width, design.height]);

  const beginDrag = (
    event: React.PointerEvent,
    element: DesignElement
  ) => {
    event.preventDefault();
    event.stopPropagation();

    setSelectedId(element.id);

    if (element.locked) return;

    setUndoStack((history) => [...history.slice(-39), design]);
    setRedoStack([]);
    setDirty(true);

    setDrag({
      id: element.id,
      startX: event.clientX,
      startY: event.clientY,
      elementX: element.x,
      elementY: element.y,
    });
  };

  const persist = async (
    asNew = false,
    setDefault = false,
    saveName = name.trim()
  ) => {
    setBusy(true);
    setError("");
    setNotice("");

    try {
      const editingId = !asNew ? designId : null;

      const designToSave = prepareDesign(category, design);

      const response = await fetch("/api/id-documents/designs", {
        method: editingId ? "PATCH" : "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(
          editingId
            ? {
                id: editingId,
                category,
                name: saveName,
                design: designToSave,
              }
            : {
                category,
                name: saveName,
                design: designToSave,
              }
        ),
      });

      const result = await response.json();

      if (!response.ok || !result.design) {
        throw new Error(result.error || "Unable to save the design.");
      }

      let saved = result.design as SavedDesign;

      if (setDefault) {
        const defaultResponse = await fetch(
          "/api/id-documents/designs",
          {
            method: "PATCH",
            credentials: "same-origin",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              id: saved.id,
              category,
              is_default: true,
            }),
          }
        );

        const defaultResult = await defaultResponse.json();

        if (!defaultResponse.ok || !defaultResult.design) {
          throw new Error(
            defaultResult.error ||
              "The design was saved, but could not be set as default."
          );
        }

        saved = defaultResult.design as SavedDesign;
      }

      setDesign(saved.design || designToSave);
      setDesignId(saved.id);
      setName(saved.name);
      setIsDefault(Boolean(saved.is_default));
      setDirty(false);

      onSaved(saved);

      setNotice(
        asNew ? "Saved as a new design." : "Design saved."
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to save the design."
      );
    } finally {
      setBusy(false);
    }
  };

  const setAsDefault = async () => {
    if (!designId) {
      await persist(false, true);
      return;
    }

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/id-documents/designs", {
        method: "PATCH",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          id: designId,
          category,
          is_default: true,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.design) {
        throw new Error(
          result.error || "Unable to set the default design."
        );
      }

      setIsDefault(true);
      onSaved(result.design as SavedDesign);
      setNotice("Default design updated.");
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to set the default design."
      );
    } finally {
      setBusy(false);
    }
  };

  const duplicate = () =>
    void persist(true, false, `${name.trim()} copy`);

  const deleteDesign = async () => {
    if (
      !designId ||
      !window.confirm(`Delete “${name}”? This cannot be undone.`)
    ) {
      return;
    }

    setBusy(true);
    setError("");

    try {
      const response = await fetch("/api/id-documents/designs", {
        method: "DELETE",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ id: designId }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Unable to delete the design.");
      }

      onClose();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to delete the design."
      );
    } finally {
      setBusy(false);
    }
  };

  const upload = async (
    event: React.ChangeEvent<HTMLInputElement>,
    background = false
  ) => {
    const file = event.target.files?.[0];

    event.target.value = "";

    if (!file) return;

    try {
      const src = await readImage(file);

      if (background) {
        commit({
          ...design,
          backgroundImage: src,
        });
      } else {
        addElement({
          type: "image",
          side,
          x: 24,
          y: 34,
          width: 100,
          height: 80,
          src,
          borderRadius: 2,
        });
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to upload the image."
      );
    }
  };

  const changeCanvas = (changes: Partial<DesignDocument>) => {
    commit({
      ...design,
      ...changes,
    });
  };

  const fieldOptions = CATEGORY_FIELDS[category].filter(
    (field) => field.available
  );

  const primaryCodeField = {
    student: "admission_number",
    teacher: "teacher_id",
    parent: "family_id",
    admit: "admit_qr_payload",
    certificate: "admission_number",
  }[category];

  const addField = () => {
    const first = fieldOptions[0];

    if (!first) return;

    addElement({
      type: "field",
      side,
      x: 24,
      y: 42,
      width: 190,
      height: 24,
      field: first.key,
      color: "#17233b",
      fontFamily: "Arial",
      fontSize: 13,
    });
  };

  const moveLayer = (id: string, direction: -1 | 1) => {
    const index = design.elements.findIndex(
      (element) => element.id === id
    );

    const nextIndex = index + direction;

    if (
      index < 0 ||
      nextIndex < 0 ||
      nextIndex >= design.elements.length
    ) {
      return;
    }

    const elements = [...design.elements];

    [elements[index], elements[nextIndex]] = [
      elements[nextIndex],
      elements[index],
    ];

    commit({
      ...design,
      elements,
    });
  };

  const closeStudio = () => {
    if (
      dirty &&
      !window.confirm("Close the studio? Unsaved edits will be lost.")
    ) {
      return;
    }

    onClose();
  };

  return (
    <div className="fixed inset-0 z-[80] flex flex-col bg-[#f4f6fa] text-slate-800">
      <header className="flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2.5 shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={closeStudio}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
            aria-label="Close Design Studio"
          >
            <X size={19} />
          </button>

          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#b77712]">
              {CATEGORY_DETAILS[category].title} · Design Studio
            </div>

            <input
              aria-label="Design name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setDirty(true);
              }}
              className="w-full max-w-[320px] border-0 p-0 text-base font-bold text-[#061D42] outline-none"
              maxLength={100}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            title="Undo"
            disabled={!undoStack.length || busy}
            onClick={undo}
            className="toolbar-icon"
          >
            <Undo2 size={17} />
          </button>

          <button
            title="Redo"
            disabled={!redoStack.length || busy}
            onClick={redo}
            className="toolbar-icon"
          >
            <Redo2 size={17} />
          </button>

          {canFlip && (
            <div className="mx-1 flex rounded-lg bg-slate-100 p-1">
              {(["front", "back"] as const).map((value) => (
                <button
                  type="button"
                  key={value}
                  onClick={() => setSide(value)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize ${
                    side === value
                      ? "bg-white text-[#061D42] shadow-sm"
                      : "text-slate-500"
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
          )}

          <button
            title="Zoom out"
            onClick={() =>
              setZoom((value) => Math.max(0.4, value - 0.1))
            }
            className="toolbar-icon text-sm"
          >
            −
          </button>

          <span className="w-10 text-center text-xs text-slate-500">
            {Math.round(zoom * 100)}%
          </span>

          <button
            title="Zoom in"
            onClick={() =>
              setZoom((value) => Math.min(1.5, value + 0.1))
            }
            className="toolbar-icon text-sm"
          >
            +
          </button>

          <button
            type="button"
            onClick={() => setPreviewMode((value) => !value)}
            className="ml-1 inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50"
          >
            <Eye size={15} />
            {previewMode ? "Edit" : "Preview"}
          </button>

          {designId && (
            <button
              type="button"
              disabled={busy}
              onClick={duplicate}
              className="toolbar-icon"
              title="Save as new design"
            >
              <Copy size={16} />
            </button>
          )}

          <button
            type="button"
            disabled={busy || !name.trim()}
            onClick={() => void persist()}
            className="inline-flex items-center gap-2 rounded-lg bg-[#061D42] px-4 py-2 text-xs font-bold text-white hover:bg-[#0b2c5e] disabled:opacity-50"
          >
            <Save size={15} />
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </header>

      {(error || notice) && (
        <div
          className={`px-5 py-2 text-sm ${
            error
              ? "bg-rose-50 text-rose-700"
              : "bg-emerald-50 text-emerald-700"
          }`}
        >
          {error || notice}
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[210px_minmax(0,1fr)_270px]">
        {!previewMode && (
          <aside className="order-2 overflow-y-auto border-t border-slate-200 bg-white p-4 lg:order-1 lg:border-r lg:border-t-0">
            <h2 className="mb-3 text-xs font-extrabold uppercase tracking-wider text-[#061D42]">
              Add to design
            </h2>

            <div className="grid grid-cols-2 gap-2 lg:grid-cols-1">
              <button
                onClick={() =>
                  addElement({
                    type: "text",
                    side,
                    x: 24,
                    y: 32,
                    width: 180,
                    height: 28,
                    text: "New text",
                    color: "#17233b",
                    fontFamily: "Arial",
                    fontSize: 14,
                  })
                }
                className="studio-add"
              >
                <Type size={16} />
                Text
              </button>

              <button onClick={addField} className="studio-add">
                <Plus size={16} />
                Data field
              </button>

              <button
                onClick={() =>
                  addElement({
                    type: "photo",
                    side,
                    x: 20,
                    y: 54,
                    width: 74,
                    height: 86,
                    field:
                      fieldOptions.find((item) =>
                        item.key.endsWith("_photo")
                      )?.key || "student_photo",
                    borderRadius: 8,
                  })
                }
                className="studio-add"
              >
                <UserRound size={16} />
                Photo
              </button>

              <button
                onClick={() =>
                  addElement({
                    type: "shape",
                    side,
                    x: 28,
                    y: 38,
                    width: 90,
                    height: 5,
                    background: "#ffa928",
                    borderRadius: 3,
                  })
                }
                className="studio-add"
              >
                <Shapes size={16} />
                Shape / line
              </button>

              {category !== "teacher" && (
                <button
                  type="button"
                  onClick={() =>
                    addElement({
                      type: "barcode",
                      side,
                      x: 22,
                      y: 150,
                      width: 120,
                      height: 40,
                      field: primaryCodeField,
                    })
                  }
                  className="studio-add"
                >
                  <Barcode size={16} />
                  Barcode
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  addElement({
                    type: "qr",
                    side,
                    x: 245,
                    y: 144,
                    width: 64,
                    height: 64,
                    field: primaryCodeField,
                  })
                }
                className="studio-add"
              >
                <QrCode size={16} />
                {category === "teacher" ? "Teacher QR Code" : "QR code"}
              </button>

              <button
                onClick={() => imageInputRef.current?.click()}
                className="studio-add"
              >
                <ImagePlus size={16} />
                Upload image
              </button>

              <button
                onClick={() => backgroundInputRef.current?.click()}
                className="studio-add"
              >
                <ImagePlus size={16} />
                Background image
              </button>
            </div>

            <input
              ref={imageInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => void upload(event)}
            />

            <input
              ref={backgroundInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(event) => void upload(event, true)}
            />

            <div className="mt-6 border-t border-slate-100 pt-4">
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Data fields
              </h3>

              <p className="mb-3 text-[11px] leading-5 text-slate-500">
                Drag a field onto the card or add it, then edit its position.
              </p>

              <div className="space-y-1.5">
                {CATEGORY_FIELDS[category].map((field) => (
                  <button
                    type="button"
                    key={field.key}
                    disabled={!field.available}
                    title={
                      field.available
                        ? "Add this field"
                        : "This field is not available in the checked-in database schema"
                    }
                    onClick={() =>
                      field.available &&
                      addElement({
                        type: "field",
                        side,
                        x: 24,
                        y: 42,
                        width: 190,
                        height: 24,
                        field: field.key,
                        color: "#17233b",
                        fontFamily: "Arial",
                        fontSize: 12,
                      })
                    }
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <span>{field.label}</span>

                    <span className="text-[9px] text-slate-400">
                      {field.available ? "Add" : "Unavailable"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </aside>
        )}

        <main className="order-1 flex min-h-0 flex-col items-center overflow-auto bg-[#e9edf4] px-5 py-8 lg:order-2">
          {!previewMode && (
            <div className="mb-5 flex flex-wrap items-center justify-center gap-3 text-xs text-slate-500">
              <label className="flex items-center gap-2">
                Orientation

                <select
                  value={
                    design.width >= design.height
                      ? "landscape"
                      : "portrait"
                  }
                  onChange={(event) => {
                    if (
                      event.target.value === "landscape" &&
                      design.width < design.height
                    ) {
                      changeCanvas({
                        width: design.height,
                        height: design.width,
                      });
                    } else if (
                      event.target.value === "portrait" &&
                      design.width > design.height
                    ) {
                      changeCanvas({
                        width: design.height,
                        height: design.width,
                      });
                    }
                  }}
                  className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-slate-700"
                >
                  <option value="landscape">Landscape</option>
                  <option value="portrait">Portrait</option>
                </select>
              </label>

              {numberField(
                "Width",
                design.width,
                (width) => changeCanvas({ width }),
                120,
                2000
              )}

              {numberField(
                "Height",
                design.height,
                (height) => changeCanvas({ height }),
                120,
                2000
              )}

              <label className="flex items-center gap-2">
                Background

                <input
                  type="color"
                  value={
                    side === "front"
                      ? design.frontBackground
                      : design.backBackground
                  }
                  onChange={(event) =>
                    changeCanvas(
                      side === "front"
                        ? { frontBackground: event.target.value }
                        : { backBackground: event.target.value }
                    )
                  }
                  className="h-8 w-10 cursor-pointer rounded border-0 bg-transparent"
                />
              </label>
            </div>
          )}

          <div className="relative flex min-h-[300px] w-full flex-1 items-start justify-center overflow-auto p-4">
            {previewMode ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xl">
                <div className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-400">
                  {category === "admit"
                    ? "Live preview · no student data"
                    : "Live preview · sample data"}
                </div>

                <DocumentCard
                  category={category}
                  design={design}
                  record={previewRecord}
                  side={side}
                  className="rounded-xl"
                />
              </div>
            ) : (
              <div
                className="relative flex-shrink-0"
                style={{
                  width: design.width * zoom,
                  height: design.height * zoom,
                }}
              >
                <div
                  ref={stageRef}
                  className="absolute left-0 top-0 overflow-hidden rounded-md border border-slate-300 shadow-[0_16px_40px_rgba(15,23,42,0.18)]"
                  style={{
                    width: design.width,
                    height: design.height,
                    backgroundColor:
                      side === "front"
                        ? design.frontBackground
                        : design.backBackground,
                    backgroundImage: design.backgroundImage
                      ? `url("${design.backgroundImage}")`
                      : undefined,
                    backgroundPosition: "center",
                    backgroundSize: "cover",
                    transform: `scale(${zoom})`,
                    transformOrigin: "top left",
                    borderRadius: design.cornerRadius || 6,
                  }}
                  onPointerDown={(event) => {
                    if (event.target === event.currentTarget) {
                      setSelectedId(null);
                    }
                  }}
                >
                  {design.elements
                    .filter(
                      (element) =>
                        element.side === side && !element.hidden
                    )
                    .map((element) => (
                      <div
                        key={element.id}
                        onPointerDown={(event) =>
                          beginDrag(event, element)
                        }
                        onClick={() => setSelectedId(element.id)}
                        className={`absolute select-none ${
                          element.locked
                            ? "cursor-not-allowed"
                            : "cursor-move"
                        } ${
                          selectedId === element.id
                            ? "outline outline-2 outline-[#ffa928]"
                            : ""
                        }`}
                        style={{
                          left: element.x,
                          top: element.y,
                          width: element.width,
                          height: element.height,
                          zIndex:
                            design.elements.indexOf(element) + 1,
                          transform: element.rotation
                            ? `rotate(${element.rotation}deg)`
                            : undefined,
                        }}
                      >
                        <div className="pointer-events-none h-full w-full">
                          <DocumentCard
                            category={category}
                            design={{
                              ...design,
                              frontBackground: "transparent",
                              backBackground: "transparent",
                              backgroundImage: undefined,
                              cornerRadius: element.borderRadius || 0,
                              borderWidth: 0,
                              elements: [
                                {
                                  ...element,
                                  x: 0,
                                  y: 0,
                                  rotation: undefined,
                                },
                              ],
                              width: element.width,
                              height: element.height,
                            }}
                            record={previewRecord}
                            side={side}
                            className="!h-full !w-full !border-0 !shadow-none"
                          />
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 text-[11px] text-slate-500">
            {design.width} × {design.height} px · Drag elements to position
          </div>
        </main>

        {!previewMode && (
          <aside className="order-3 overflow-y-auto border-t border-slate-200 bg-white p-4 lg:border-l lg:border-t-0">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#061D42]">
                Element settings
              </h2>

              {selectedElement && (
                <button
                  onClick={removeSelected}
                  className="rounded-md p-1.5 text-rose-500 hover:bg-rose-50"
                  title="Delete element"
                >
                  <Trash2 size={15} />
                </button>
              )}
            </div>

            {selectedElement ? (
              <div className="space-y-3">
                {(selectedElement.type === "field" ||
                  selectedElement.type === "photo" ||
                  selectedElement.type === "barcode" ||
                  selectedElement.type === "qr") && (
                  <label className="block text-xs font-semibold text-slate-600">
                    Data field

                    <select
                      value={selectedElement.field || ""}
                      onChange={(event) =>
                        updateElement(selectedElement.id, {
                          field: event.target.value,
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-normal"
                    >
                      {fieldOptions.map((field) => (
                        <option key={field.key} value={field.key}>
                          {field.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                {selectedElement.type === "text" && (
                  <label className="block text-xs font-semibold text-slate-600">
                    Text content

                    <textarea
                      value={selectedElement.text || ""}
                      onChange={(event) =>
                        updateElement(selectedElement.id, {
                          text: event.target.value,
                        })
                      }
                      rows={3}
                      maxLength={500}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm font-normal"
                    />
                  </label>
                )}

                <div className="grid grid-cols-2 gap-2">
                  {numberField(
                    "X",
                    selectedElement.x,
                    (x) =>
                      updateElement(selectedElement.id, { x }),
                    0,
                    design.width
                  )}

                  {numberField(
                    "Y",
                    selectedElement.y,
                    (y) =>
                      updateElement(selectedElement.id, { y }),
                    0,
                    design.height
                  )}

                  {numberField(
                    "Width",
                    selectedElement.width,
                    (width) =>
                      updateElement(selectedElement.id, { width }),
                    1,
                    design.width
                  )}

                  {numberField(
                    "Height",
                    selectedElement.height,
                    (height) =>
                      updateElement(selectedElement.id, { height }),
                    1,
                    design.height
                  )}

                  {numberField(
                    "Rotation",
                    selectedElement.rotation || 0,
                    (rotation) =>
                      updateElement(selectedElement.id, { rotation }),
                    -360,
                    360
                  )}

                  {numberField(
                    "Corners",
                    selectedElement.borderRadius || 0,
                    (borderRadius) =>
                      updateElement(selectedElement.id, {
                        borderRadius,
                      }),
                    0,
                    1000
                  )}
                </div>

                {(selectedElement.type === "text" ||
                  selectedElement.type === "field") && (
                  <>
                    <div className="grid grid-cols-2 gap-2">
                      {numberField(
                        "Font size",
                        selectedElement.fontSize || 12,
                        (fontSize) =>
                          updateElement(selectedElement.id, {
                            fontSize,
                          }),
                        6,
                        96
                      )}

                      {numberField(
                        "Spacing",
                        selectedElement.letterSpacing || 0,
                        (letterSpacing) =>
                          updateElement(selectedElement.id, {
                            letterSpacing,
                          }),
                        -5,
                        20
                      )}
                    </div>

                    <label className="block text-xs font-semibold text-slate-600">
                      Font

                      <select
                        value={selectedElement.fontFamily || "Arial"}
                        onChange={(event) =>
                          updateElement(selectedElement.id, {
                            fontFamily: event.target.value,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm font-normal"
                      >
                        {fontFamilies.map((font) => (
                          <option key={font}>{font}</option>
                        ))}
                      </select>
                    </label>

                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                        Color

                        <input
                          type="color"
                          value={selectedElement.color || "#17233b"}
                          onChange={(event) =>
                            updateElement(selectedElement.id, {
                              color: event.target.value,
                            })
                          }
                          className="h-8 w-10"
                        />
                      </label>

                      <button
                        onClick={() =>
                          updateElement(selectedElement.id, {
                            fontWeight:
                              selectedElement.fontWeight === "bold"
                                ? "normal"
                                : "bold",
                          })
                        }
                        className={`rounded-lg border px-3 py-2 text-xs font-bold ${
                          selectedElement.fontWeight === "bold"
                            ? "border-[#061D42] bg-[#061D42] text-white"
                            : "border-slate-200"
                        }`}
                      >
                        Bold
                      </button>
                    </div>

                    <div className="flex gap-1">
                      {(
                        [
                          ["left", AlignLeft],
                          ["center", AlignCenter],
                          ["right", AlignRight],
                        ] as const
                      ).map(([align, Icon]) => (
                        <button
                          key={align}
                          onClick={() =>
                            updateElement(selectedElement.id, {
                              align,
                            })
                          }
                          className={`rounded-md border p-2 ${
                            selectedElement.align === align
                              ? "border-[#061D42] bg-slate-100"
                              : "border-slate-200"
                          }`}
                          title={`Align ${align}`}
                        >
                          <Icon size={15} />
                        </button>
                      ))}
                    </div>
                  </>
                )}

                {selectedElement.type === "shape" && (
                  <label className="block text-xs font-semibold text-slate-600">
                    Shape color

                    <input
                      type="color"
                      value={selectedElement.background || "#ffa928"}
                      onChange={(event) =>
                        updateElement(selectedElement.id, {
                          background: event.target.value,
                        })
                      }
                      className="mt-1 h-9 w-full"
                    />
                  </label>
                )}

                <div className="flex flex-wrap gap-1 border-t border-slate-100 pt-3">
                  <button
                    onClick={() =>
                      updateElement(selectedElement.id, {
                        locked: !selectedElement.locked,
                      })
                    }
                    className="toolbar-icon"
                    title={
                      selectedElement.locked
                        ? "Unlock element"
                        : "Lock element"
                    }
                  >
                    {selectedElement.locked ? (
                      <Lock size={15} />
                    ) : (
                      <Unlock size={15} />
                    )}
                  </button>

                  <button
                    onClick={() =>
                      updateElement(selectedElement.id, {
                        hidden: !selectedElement.hidden,
                      })
                    }
                    className="toolbar-icon"
                    title={
                      selectedElement.hidden
                        ? "Show element"
                        : "Hide element"
                    }
                  >
                    {selectedElement.hidden ? (
                      <EyeOff size={15} />
                    ) : (
                      <Eye size={15} />
                    )}
                  </button>

                  <button
                    onClick={() =>
                      moveLayer(selectedElement.id, -1)
                    }
                    className="toolbar-icon"
                    title="Send backward"
                  >
                    <ArrowDown size={15} />
                  </button>

                  <button
                    onClick={() =>
                      moveLayer(selectedElement.id, 1)
                    }
                    className="toolbar-icon"
                    title="Bring forward"
                  >
                    <ArrowUp size={15} />
                  </button>

                  <button
                    onClick={() => {
                      const copy = {
                        ...selectedElement,
                        id: newId(),
                        x: selectedElement.x + 8,
                        y: selectedElement.y + 8,
                      };

                      commit({
                        ...design,
                        elements: [...design.elements, copy],
                      });

                      setSelectedId(copy.id);
                    }}
                    className="toolbar-icon"
                    title="Duplicate element"
                  >
                    <Copy size={15} />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs leading-5 text-slate-500">
                  Select an element on the canvas to edit its position,
                  size, color, and layer.
                </p>

                <label className="block text-xs font-semibold text-slate-600">
                  Card corners

                  <input
                    type="range"
                    min="0"
                    max="24"
                    value={design.cornerRadius || 6}
                    onChange={(event) =>
                      changeCanvas({
                        cornerRadius: Number(event.target.value),
                      })
                    }
                    className="mt-2 w-full accent-[#061D42]"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 text-xs font-semibold text-slate-600">
                  Border color

                  <input
                    type="color"
                    value={design.borderColor || "#cbd5e1"}
                    onChange={(event) =>
                      changeCanvas({
                        borderColor: event.target.value,
                      })
                    }
                    className="h-8 w-10"
                  />
                </label>

                {numberField(
                  "Border width",
                  design.borderWidth ?? 1,
                  (borderWidth) =>
                    changeCanvas({ borderWidth }),
                  0,
                  20
                )}

                <button
                  type="button"
                  onClick={setAsDefault}
                  disabled={busy || isDefault}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-[#061D42] hover:bg-slate-50 disabled:opacity-50"
                >
                  {isDefault ? "Default design" : "Set as default"}
                </button>

                {designId && (
                  <button
                    type="button"
                    onClick={deleteDesign}
                    disabled={busy}
                    className="w-full rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                  >
                    Delete saved design
                  </button>
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      <style jsx>{`
        .toolbar-icon {
          display: inline-flex;
          height: 34px;
          min-width: 34px;
          align-items: center;
          justify-content: center;
          border-radius: 8px;
          color: #475569;
        }

        .toolbar-icon:hover:not(:disabled) {
          background: #f1f5f9;
        }

        .toolbar-icon:disabled {
          cursor: not-allowed;
          opacity: 0.4;
        }

        .studio-add {
          display: flex;
          min-height: 40px;
          align-items: center;
          gap: 9px;
          border: 1px solid #e2e8f0;
          border-radius: 9px;
          padding: 8px 10px;
          color: #334155;
          font-size: 12px;
          font-weight: 600;
          text-align: left;
        }

        .studio-add:hover {
          border-color: #ffa928;
          background: #fffbf3;
        }
      `}</style>
    </div>
  );
}
