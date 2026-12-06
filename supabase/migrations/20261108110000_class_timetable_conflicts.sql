DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.class_timetable
    WHERE teacher_id IS NOT NULL
    GROUP BY academic_session_id, weekday_id, period_id, teacher_id
    HAVING COUNT(*) > 1
  ) OR EXISTS (
    SELECT 1
    FROM public.class_timetable
    WHERE room_id IS NOT NULL
    GROUP BY academic_session_id, weekday_id, period_id, room_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Existing timetable teacher or room conflicts must be resolved before adding unique indexes.';
  END IF;
END;
$$;

CREATE UNIQUE INDEX class_timetable_teacher_slot_unique
  ON public.class_timetable (academic_session_id, weekday_id, period_id, teacher_id)
  WHERE teacher_id IS NOT NULL;

CREATE UNIQUE INDEX class_timetable_room_slot_unique
  ON public.class_timetable (academic_session_id, weekday_id, period_id, room_id)
  WHERE room_id IS NOT NULL;
