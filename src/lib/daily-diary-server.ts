import "server-only";

import { NextResponse } from "next/server";
import {
  databaseFailure,
  failure,
  getAcademicManager,
  isDate,
  isNonEmptyText,
  isSameOrigin,
  isUuid,
  noStoreHeaders,
  readJsonObject,
} from "@/lib/academic-workspace-server";

const diaryTextMaxLength = 10000;

type DiaryPayload = {
  academic_session_id: string;
  class_id: string;
  diary_date: string;
  diary_text: string;
};

function isDiaryPayload(body: Record<string, unknown>): body is Record<string, unknown> & DiaryPayload {
  return (
    isUuid(body.academic_session_id) &&
    isUuid(body.class_id) &&
    isDate(body.diary_date) &&
    isNonEmptyText(body.diary_text, diaryTextMaxLength)
  );
}

export async function listDailyDiary(request: Request) {
  const actor = await getAcademicManager();
  if (actor.response) return actor.response;

  const url = new URL(request.url);
  const requestedSessionId = url.searchParams.get("session_id");
  if (requestedSessionId && !isUuid(requestedSessionId)) {
    return failure("A valid academic session ID is required.", 400);
  }

  const { data: sessions, error: sessionsError } = await actor.supabase
    .from("academic_sessions")
    .select("id, session_name, start_date, end_date, is_active")
    .order("start_date", { ascending: false });
  if (sessionsError) return databaseFailure(sessionsError, "load academic sessions");

  const sessionRows = sessions || [];
  const activeSession = sessionRows.find((item) => item.is_active) || null;
  const selectedSession =
    sessionRows.find((item) => item.id === requestedSessionId) ||
    (!requestedSessionId ? activeSession : null);

  if (requestedSessionId && !selectedSession) {
    return failure("The selected academic session was not found or is not accessible.", 404);
  }

  if (!selectedSession) {
    return NextResponse.json(
      {
        sessions: sessionRows,
        active_session: activeSession,
        selected_session_id: "",
        classes: [],
        diaries: [],
      },
      { headers: noStoreHeaders() }
    );
  }

  const [{ data: classes, error: classesError }, { data: diaries, error: diariesError }] =
    await Promise.all([
      actor.supabase
        .from("classes")
        .select("id, academic_session_id, class_name, class_order")
        .eq("academic_session_id", selectedSession.id)
        .order("class_order", { ascending: true }),
      actor.supabase
        .from("daily_diaries")
        .select(
          "id, academic_session_id, class_id, diary_date, diary_text, created_by, updated_by, created_at, updated_at"
        )
        .eq("academic_session_id", selectedSession.id)
        .order("diary_date", { ascending: false })
        .order("updated_at", { ascending: false }),
    ]);

  if (classesError) return databaseFailure(classesError, "load classes");
  if (diariesError) return databaseFailure(diariesError, "load diaries");

  const classMap = new Map((classes || []).map((item) => [item.id, item]));
  const formattedDiaries = (diaries || []).map((diary) => ({
    ...diary,
    class: classMap.get(diary.class_id) || null,
  }));

  return NextResponse.json(
    {
      sessions: sessionRows,
      active_session: activeSession,
      selected_session_id: selectedSession.id,
      classes: classes || [],
      diaries: formattedDiaries,
    },
    { headers: noStoreHeaders() }
  );
}

export async function createDailyDiary(request: Request) {
  if (!isSameOrigin(request)) {
    return failure("Forbidden request origin.", 403);
  }

  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;

  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;
  if (!isDiaryPayload(body)) {
    return failure(
      `Select a valid academic session, class and date, and enter diary text (up to ${diaryTextMaxLength} characters).`,
      400
    );
  }

  const { data: existing, error: existingError } = await actor.supabase
    .from("daily_diaries")
    .select("id")
    .eq("academic_session_id", body.academic_session_id)
    .eq("class_id", body.class_id)
    .eq("diary_date", body.diary_date)
    .maybeSingle();

  if (existingError) return databaseFailure(existingError, "check existing diary");
  if (existing) {
    return failure(
      "A diary already exists for this class and date. Load it to make changes.",
      409
    );
  }

  const { data, error } = await actor.supabase
    .from("daily_diaries")
    .insert({
      academic_session_id: body.academic_session_id,
      class_id: body.class_id,
      diary_date: body.diary_date,
      diary_text: body.diary_text.trim(),
      created_by: actor.userId,
      updated_by: actor.userId,
    })
    .select(
      "id, academic_session_id, class_id, diary_date, diary_text, created_by, updated_by, created_at, updated_at"
    )
    .maybeSingle();

  if (error) return databaseFailure(error, "save diary");
  if (!data) return failure("The diary was not saved or is not accessible.", 404);

  return NextResponse.json(
    { diary: data, message: "Daily diary saved successfully." },
    { status: 201, headers: noStoreHeaders() }
  );
}

export async function updateDailyDiary(request: Request, diaryId: unknown) {
  if (!isSameOrigin(request)) {
    return failure("Forbidden request origin.", 403);
  }
  if (!isUuid(diaryId)) {
    return failure("A valid diary ID is required.", 400);
  }

  const actor = await getAcademicManager(request);
  if (actor.response) return actor.response;

  const { body, response } = await readJsonObject(request);
  if (response || !body) return response;
  if (!isNonEmptyText(body.diary_text, diaryTextMaxLength)) {
    return failure(
      `Diary text is required and must be ${diaryTextMaxLength} characters or fewer.`,
      400
    );
  }

  const { data, error } = await actor.supabase
    .from("daily_diaries")
    .update({
      diary_text: body.diary_text.trim(),
      updated_by: actor.userId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", diaryId)
    .select(
      "id, academic_session_id, class_id, diary_date, diary_text, created_by, updated_by, created_at, updated_at"
    )
    .maybeSingle();

  if (error) return databaseFailure(error, "update diary");
  if (!data) {
    return failure("Diary not found or you do not have permission to update it.", 404);
  }

  return NextResponse.json(
    { diary: data, message: "Daily diary updated successfully." },
    { headers: noStoreHeaders() }
  );
}
