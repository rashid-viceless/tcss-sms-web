"use client";

import {
  type ResultCardElement,
  type ResultCardLayout,
  type ResultCardOrientation,
} from "@/lib/result-card-templates";

export type ResultCardStudent = {
  student_id: string;
  student_name: string;
  admission_number: string;
  roll_number: string;
  section_name: string;
  photo_url: string | null;
  obtained_marks: number;
  total_marks: number;
  percentage: number | null;
  overall_status: "Pass" | "Fail" | "Pending";
  grade: string | null;
};

export type ResultCardExam = {
  exam_name: string;
  start_date: string;
  end_date: string;
  result_date: string;
};

export type ResultCardSubject = {
  id: string;
  subject: { subject_name: string; subject_code: string | null } | null;
  total_marks: number;
  passing_marks: number;
};

export type ResultCardResultRow = {
  exam_subject_id: string;
  student_id: string;
  obtained_marks: number | string | null;
  is_absent: boolean;
  remarks: string | null;
  duplicate: boolean;
};

type Props = {
  layout: ResultCardLayout;
  orientation: ResultCardOrientation;
  student: ResultCardStudent;
  examination: ResultCardExam;
  examSubjects: ResultCardSubject[];
  results: ResultCardResultRow[];
  allPages?: boolean;
  className?: string;
};

function fieldValue(
  field: NonNullable<ResultCardElement["field"]>,
  student: ResultCardStudent,
  examination: ResultCardExam
) {
  const isComplete = student.overall_status !== "Pending";
  switch (field) {
    case "school_name":
      return "The Creative Schooling System™";
    case "student_name":
      return student.student_name;
    case "roll_number":
      return `Roll number: ${student.roll_number || "—"}`;
    case "admission_number":
      return `Admission no.: ${student.admission_number || "—"}`;
    case "section_name":
      return `Section: ${student.section_name || "—"}`;
    case "exam_name":
      return examination.exam_name;
    case "start_date":
      return `Exam dates: ${examination.start_date} – ${examination.end_date}`;
    case "end_date":
      return examination.end_date;
    case "result_date":
      return `Result date: ${examination.result_date}`;
    case "overall_status":
      return `Result: ${student.overall_status}`;
    case "obtained_marks":
      return isComplete ? `Obtained marks: ${student.obtained_marks}` : "Obtained marks: Pending";
    case "total_marks":
      return isComplete ? `Total marks: ${student.total_marks}` : "Total marks: Pending";
    case "percentage":
      return isComplete && student.percentage !== null
        ? `Percentage: ${student.percentage.toFixed(2)}%`
        : "Percentage: Pending";
    case "grade":
      return isComplete ? `Grade: ${student.grade || "—"}` : "Grade: Pending";
  }
}

function tableRowsPerPage(
  element: ResultCardElement,
  orientation: ResultCardOrientation
) {
  const pageHeightMm = orientation === "portrait" ? 297 : 210;
  const availableMm = (element.height / 100) * pageHeightMm;
  return Math.max(1, Math.floor((availableMm - 10) / 7));
}

function pageCount(
  layout: ResultCardLayout,
  orientation: ResultCardOrientation,
  subjectCount: number
) {
  const table = layout.elements.find((element) => element.type === "subject_table");
  if (!table || !subjectCount) return 1;
  return Math.ceil(subjectCount / tableRowsPerPage(table, orientation));
}

export default function ResultCardDocument({
  layout,
  orientation,
  student,
  examination,
  examSubjects,
  results,
  allPages = false,
  className = "",
}: Props) {
  const tableElement = layout.elements.find((element) => element.type === "subject_table");
  const rowsPerPage = tableElement
    ? tableRowsPerPage(tableElement, orientation)
    : Math.max(1, examSubjects.length);
  const pages = allPages ? pageCount(layout, orientation, examSubjects.length) : 1;
  const resultBySubject = new Map(
    results
      .filter((result) => result.student_id === student.student_id)
      .map((result) => [result.exam_subject_id, result])
  );
  const pageAspect = orientation === "portrait" ? "210 / 297" : "297 / 210";

  return (
    <div className={`result-card-document ${className}`}>
      {Array.from({ length: pages }, (_, pageIndex) => {
        const pageSubjects = examSubjects.slice(
          pageIndex * rowsPerPage,
          (pageIndex + 1) * rowsPerPage
        );
        return (
          <article
            key={pageIndex}
            className={`result-card-paper result-card-paper-${orientation}`}
            style={{ aspectRatio: pageAspect }}
            aria-label={`Result card page ${pageIndex + 1} of ${pages}`}
          >
            {layout.elements.map((element) => {
              const style: React.CSSProperties = {
                left: `${element.x}%`,
                top: `${element.y}%`,
                width: `${element.width}%`,
                height: `${element.height}%`,
                color: element.color,
                backgroundColor: element.backgroundColor,
                fontSize: `${element.fontSize}px`,
                fontWeight: element.fontWeight,
                textAlign: element.textAlign,
                borderColor: element.borderColor,
                borderWidth: `${element.borderWidth}px`,
              };

              if (element.type === "subject_table") {
                return (
                  <div key={element.id} className="result-card-element result-card-subject-table" style={style}>
                    <table>
                      <thead>
                        <tr>
                          <th>Subject</th>
                          <th>Total</th>
                          <th>Passing</th>
                          <th>Obtained</th>
                          <th>Status</th>
                          <th>Remarks</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pageSubjects.map((subject) => {
                          const result = resultBySubject.get(subject.id);
                          const validResult = result && !result.duplicate ? result : null;
                          const obtained = validResult?.is_absent
                            ? "Absent"
                            : validResult
                              ? String(validResult.obtained_marks ?? "—")
                              : "Pending";
                          const numericMarks = validResult?.is_absent
                            ? 0
                            : Number(validResult?.obtained_marks) || 0;
                          const status = !validResult
                            ? "Pending"
                            : validResult.is_absent
                              ? "Absent"
                              : numericMarks < subject.passing_marks
                                ? "Fail"
                                : "Pass";
                          return (
                            <tr key={subject.id}>
                              <td>{subject.subject?.subject_name || "Subject unavailable"}</td>
                              <td>{subject.total_marks}</td>
                              <td>{subject.passing_marks}</td>
                              <td>{obtained}</td>
                              <td>{status}</td>
                              <td>{validResult?.remarks || "—"}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                );
              }

              if (element.type === "student_photo") {
                return (
                  <div key={element.id} className="result-card-element result-card-photo" style={style}>
                    {student.photo_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={student.photo_url} alt={`${student.student_name} photo`} />
                    ) : (
                      <span aria-label="Student photo unavailable">Student photo</span>
                    )}
                  </div>
                );
              }

              if (element.type === "image") {
                return (
                  <div key={element.id} className="result-card-element result-card-image" style={style}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={element.src || "/logo.png"} alt="School logo or template image" />
                  </div>
                );
              }

              if (element.type === "shape") {
                return (
                  <div
                    key={element.id}
                    className="result-card-element result-card-shape"
                    style={{
                      ...style,
                      borderStyle: "solid",
                      backgroundColor:
                        element.backgroundColor === "transparent"
                          ? element.color
                          : element.backgroundColor,
                    }}
                  />
                );
              }

              const text =
                element.type === "field" && element.field
                  ? fieldValue(element.field, student, examination)
                  : element.text || "";
              return (
                <div key={element.id} className="result-card-element result-card-text" style={style}>
                  {text}
                </div>
              );
            })}
            <span className="result-card-page-number">
              {pageIndex + 1} / {pages}
            </span>
          </article>
        );
      })}
    </div>
  );
}

export { pageCount as resultCardPageCount };
