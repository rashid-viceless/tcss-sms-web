import { NextResponse } from "next/server";
import {
  failure,
  getAcademicManager,
  isUuid,
  noStoreHeaders,
} from "@/lib/academic-workspace-server";

export async function GET(request: Request) {
  const actor = await getAcademicManager();
  if (actor.response) return actor.response;

  const params = new URL(request.url).searchParams;
  const sessionId = params.get("academic_session_id") || "";
  const classId = params.get("class_id") || "";
  if ((sessionId && !isUuid(sessionId)) || (classId && !isUuid(classId))) {
    return failure("Choose a valid academic session and class.", 400);
  }

  const [
    { data: sessions, error: sessionsError },
    { data: examTypes, error: examTypesError },
    { data: subjects, error: subjectsError },
  ] = await Promise.all([
    actor.supabase
      .from("academic_sessions")
      .select("id, session_name, start_date, end_date, is_active")
      .order("start_date", { ascending: false }),
    actor.supabase
      .from("exam_types")
      .select("id, exam_type_name, description, created_at")
      .order("exam_type_name", { ascending: true }),
    actor.supabase
      .from("subjects")
      .select("id, subject_name, subject_code")
      .order("subject_name", { ascending: true }),
  ]);

  if (sessionsError || examTypesError || subjectsError) {
    console.error("Academic options lookup error:", {
      sessions: sessionsError,
      examTypes: examTypesError,
      subjects: subjectsError,
    });
    return failure("Unable to load examination setup options.", 500);
  }

  const selectedSession = sessionId
    ? (sessions || []).find((session) => session.id === sessionId)
    : null;
  if (sessionId && !selectedSession) {
    return failure("The selected academic session is unavailable.", 404);
  }

  let classes: {
    id: string;
    academic_session_id: string;
    class_name: string;
    class_order: number | null;
  }[] = [];
  if (selectedSession) {
    const { data, error } = await actor.supabase
      .from("classes")
      .select("id, academic_session_id, class_name, class_order")
      .eq("academic_session_id", selectedSession.id)
      .order("class_order", { ascending: true });
    if (error) {
      console.error("Examination class lookup error:", error);
      return failure("Unable to load classes for the selected session.", 500);
    }
    classes = data || [];
  }

  let sections: {
    id: string;
    class_id: string;
    section_name: string;
  }[] = [];
  let classSubjects: {
    id: string;
    academic_session_id: string;
    class_id: string;
    subject_id: string;
  }[] = [];

  if (classId) {
    const selectedClass = classes.find((item) => item.id === classId);
    if (!selectedClass) {
      return failure("The selected class does not belong to this academic session.", 400);
    }
    const [{ data: sectionData, error: sectionsError }, { data: allocationData, error: allocationError }] =
      await Promise.all([
        actor.supabase
          .from("sections")
          .select("id, class_id, section_name")
          .eq("class_id", classId)
          .order("section_name", { ascending: true }),
        actor.supabase
          .from("class_subjects")
          .select("id, academic_session_id, class_id, subject_id")
          .eq("academic_session_id", selectedClass.academic_session_id)
          .eq("class_id", classId),
      ]);
    if (sectionsError || allocationError) {
      console.error("Class academic option lookup error:", {
        sections: sectionsError,
        classSubjects: allocationError,
      });
      return failure("Unable to load sections or subject allocations for this class.", 500);
    }
    sections = sectionData || [];
    classSubjects = allocationData || [];
  }

  return NextResponse.json(
    {
      sessions: sessions || [],
      active_session_id: sessions?.find((session) => session.is_active)?.id || null,
      exam_types: examTypes || [],
      classes,
      sections,
      subjects: subjects || [],
      class_subject_ids: classSubjects.map((item) => item.subject_id),
    },
    { headers: noStoreHeaders() }
  );
}
