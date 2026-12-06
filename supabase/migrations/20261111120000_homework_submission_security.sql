
begin;

-- =========================================================
-- 1. ENABLE HOMEWORK SUBMISSION RLS
-- =========================================================

alter table public.homework_submissions
enable row level security;


-- =========================================================
-- 2. KEEP HOMEWORK FILES PRIVATE
-- =========================================================

update storage.buckets
set public = false
where id = 'homework-files'
  and public is distinct from false;


-- =========================================================
-- 3. FIX STUDENT HOMEWORK ACCESS
-- Confirmed active status for this implementation: enrolled
-- promoted is intentionally excluded until its business rule
-- is verified.
-- =========================================================

create or replace function public.homework_student_can_access(
  p_assignment_id uuid
)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    public.has_role('STUDENT')
    and exists (
      select 1
      from public.homework_assignments as ha
      join public.student_enrollments as se
        on se.academic_session_id = ha.academic_session_id
       and se.class_id = ha.class_id
       and (
         ha.section_id is null
         or se.section_id = ha.section_id
       )
      join public.students as s
        on s.id = se.student_id
      where ha.id = p_assignment_id
        and ha.status = 'published'
        and se.enrollment_status = 'enrolled'
        and s.user_id = (select auth.uid())
    );
$function$;


-- =========================================================
-- 4. HARDEN HOMEWORK SUBMISSION TRIGGER FUNCTION
-- =========================================================

create or replace function public.homework_protect_submission()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_due_date date;
  v_max_marks numeric;
  v_is_admin boolean :=
    coalesce(public.homework_is_admin(), false);
  v_is_student boolean := false;
  v_is_teacher boolean := false;

  v_path_pattern constant text :=
    '^submissions/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\.(pdf|jpg|jpeg|png|webp|doc|docx)$';

begin

  -- -------------------------------------------------------
  -- INSERT: Student creates a new submission
  -- -------------------------------------------------------

  if tg_op = 'INSERT' then

    if not public.homework_student_owns(new.student_id) then
      raise exception
        'A student may submit only for their own linked record'
        using errcode = '42501';
    end if;

    if not public.homework_student_can_submit(
      new.assignment_id,
      new.student_id
    ) then
      raise exception
        'Student is not authorized to submit this assignment'
        using errcode = '42501';
    end if;

    select
      assignment.due_date,
      assignment.max_marks
    into
      v_due_date,
      v_max_marks
    from public.homework_assignments as assignment
    where assignment.id = new.assignment_id
      and assignment.status = 'published';

    if not found then
      raise exception 'Published homework assignment not found'
        using errcode = '23503';
    end if;

    if new.attachment_path is null
      or new.attachment_path !~ v_path_pattern
      or lower(split_part(new.attachment_path, '/', 2))
        <> new.assignment_id::text
      or lower(split_part(new.attachment_path, '/', 3))
        <> new.student_id::text
      or new.attachment_name is null
      or length(new.attachment_name) not between 1 and 255
      or new.attachment_size_bytes is null
      or new.attachment_size_bytes not between 1 and 20971520
      or new.attachment_mime_type is null
      or new.attachment_mime_type not in (
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      )
      or not (
        (
          lower(new.attachment_path) like '%.pdf'
          and new.attachment_mime_type = 'application/pdf'
        )
        or (
          (
            lower(new.attachment_path) like '%.jpg'
            or lower(new.attachment_path) like '%.jpeg'
          )
          and new.attachment_mime_type = 'image/jpeg'
        )
        or (
          lower(new.attachment_path) like '%.png'
          and new.attachment_mime_type = 'image/png'
        )
        or (
          lower(new.attachment_path) like '%.webp'
          and new.attachment_mime_type = 'image/webp'
        )
        or (
          lower(new.attachment_path) like '%.doc'
          and new.attachment_mime_type = 'application/msword'
        )
        or (
          lower(new.attachment_path) like '%.docx'
          and new.attachment_mime_type =
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        )
      )
      or new.status not in ('submitted', 'late')
    then
      raise exception
        'Invalid homework attachment metadata or submission status'
        using errcode = '23514';
    end if;

    if new.marks_obtained is not null
      or new.teacher_remarks is not null
      or new.checked_by is not null
      or new.checked_at is not null
    then
      raise exception
        'Students cannot set teacher checking fields'
        using errcode = '42501';
    end if;

    new.submitted_at := clock_timestamp();

    new.status := case
      when current_date > v_due_date then 'late'
      else 'submitted'
    end;

    new.marks_obtained := null;
    new.teacher_remarks := null;
    new.checked_by := null;
    new.checked_at := null;
    new.updated_at := clock_timestamp();

    return new;
  end if;


  -- -------------------------------------------------------
  -- UPDATE: Protect submission identity and ownership
  -- -------------------------------------------------------

  if new.id is distinct from old.id
    or new.assignment_id is distinct from old.assignment_id
    or new.student_id is distinct from old.student_id
    or new.created_at is distinct from old.created_at
  then
    raise exception
      'Submission identity and ownership fields cannot be changed'
      using errcode = '42501';
  end if;

  if new.status not in (
    'submitted',
    'late',
    'checked',
    'returned'
  ) then
    raise exception 'Invalid homework submission status'
      using errcode = '23514';
  end if;


  -- -------------------------------------------------------
  -- Validate attachment metadata on UPDATE
  -- -------------------------------------------------------

  if new.attachment_path is not null then

    if new.attachment_path !~ v_path_pattern
      or lower(split_part(new.attachment_path, '/', 2))
        <> new.assignment_id::text
      or lower(split_part(new.attachment_path, '/', 3))
        <> new.student_id::text
      or new.attachment_name is null
      or length(new.attachment_name) not between 1 and 255
      or new.attachment_size_bytes is null
      or new.attachment_size_bytes not between 1 and 20971520
      or new.attachment_mime_type is null
      or new.attachment_mime_type not in (
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      )
      or not (
        (
          lower(new.attachment_path) like '%.pdf'
          and new.attachment_mime_type = 'application/pdf'
        )
        or (
          (
            lower(new.attachment_path) like '%.jpg'
            or lower(new.attachment_path) like '%.jpeg'
          )
          and new.attachment_mime_type = 'image/jpeg'
        )
        or (
          lower(new.attachment_path) like '%.png'
          and new.attachment_mime_type = 'image/png'
        )
        or (
          lower(new.attachment_path) like '%.webp'
          and new.attachment_mime_type = 'image/webp'
        )
        or (
          lower(new.attachment_path) like '%.doc'
          and new.attachment_mime_type = 'application/msword'
        )
        or (
          lower(new.attachment_path) like '%.docx'
          and new.attachment_mime_type =
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        )
      )
    then
      raise exception 'Invalid homework attachment metadata'
        using errcode = '23514';
    end if;

  elsif new.attachment_name is not null
    or new.attachment_mime_type is not null
    or new.attachment_size_bytes is not null
  then
    raise exception
      'Attachment metadata requires an attachment path'
      using errcode = '23514';
  end if;


  -- -------------------------------------------------------
  -- Determine actor authorization
  -- -------------------------------------------------------

  if v_is_admin then

    if old.status = 'checked'
      and new.status not in ('checked', 'returned')
    then
      raise exception
        'Invalid management submission status transition'
        using errcode = '23514';
    end if;

    if old.status in ('submitted', 'late')
      and new.status not in (
        'submitted',
        'late',
        'checked',
        'returned'
      )
    then
      raise exception
        'Invalid management submission status transition'
        using errcode = '23514';
    end if;

    if old.status = 'returned'
      and new.status not in (
        'submitted',
        'late',
        'checked',
        'returned'
      )
    then
      raise exception
        'Invalid management submission status transition'
        using errcode = '23514';
    end if;

    select assignment.max_marks
      into v_max_marks
      from public.homework_assignments as assignment
      where assignment.id = new.assignment_id;

  elsif public.homework_teacher_can_manage(old.assignment_id) then

    v_is_teacher := true;

  elsif public.homework_student_owns(old.student_id) then

    v_is_student := true;

  else

    raise exception
      'Not authorized to modify this homework submission'
      using errcode = '42501';

  end if;


  -- -------------------------------------------------------
  -- Student resubmission
  -- -------------------------------------------------------

  if v_is_student then

    if new.attachment_path is null then
      raise exception
        'A resubmission must include an attachment'
        using errcode = '23514';
    end if;

    if new.marks_obtained is distinct from old.marks_obtained
      or new.teacher_remarks is distinct from old.teacher_remarks
      or new.checked_by is distinct from old.checked_by
      or new.checked_at is distinct from old.checked_at
      or new.submitted_at is distinct from old.submitted_at
    then
      raise exception
        'Students cannot modify checking details or submitted time'
        using errcode = '42501';
    end if;

    if old.status not in ('submitted', 'late', 'returned')
      or new.status not in ('submitted', 'late')
    then
      raise exception
        'This submission cannot be resubmitted in its current state'
        using errcode = '42501';
    end if;

    if not public.homework_student_can_submit(
      old.assignment_id,
      old.student_id
    ) then
      raise exception
        'Student is not authorized to resubmit this assignment'
        using errcode = '42501';
    end if;

    select assignment.due_date
      into v_due_date
      from public.homework_assignments as assignment
      where assignment.id = new.assignment_id
        and assignment.status = 'published';

    if not found then
      raise exception 'Published homework assignment not found'
        using errcode = '23503';
    end if;

    new.submitted_at := clock_timestamp();

    new.status := case
      when current_date > v_due_date then 'late'
      else 'submitted'
    end;

    new.updated_at := clock_timestamp();

    return new;
  end if;


  -- -------------------------------------------------------
  -- Teacher grading
  -- -------------------------------------------------------

  if v_is_teacher then

    if new.attachment_path is distinct from old.attachment_path
      or new.attachment_name is distinct from old.attachment_name
      or new.attachment_mime_type is distinct from old.attachment_mime_type
      or new.attachment_size_bytes is distinct from old.attachment_size_bytes
      or new.submitted_at is distinct from old.submitted_at
    then
      raise exception
        'Teachers cannot replace student submission files'
        using errcode = '42501';
    end if;

    if old.status not in ('submitted', 'late', 'returned')
      or new.status not in ('checked', 'returned')
    then
      raise exception
        'Invalid teacher submission status transition'
        using errcode = '23514';
    end if;

    new.checked_by := auth.uid();
    new.checked_at := clock_timestamp();

  end if;


  -- -------------------------------------------------------
  -- Marks validation
  -- -------------------------------------------------------

  if new.marks_obtained is not null then

    if new.marks_obtained < 0 then
      raise exception 'Marks obtained cannot be negative'
        using errcode = '23514';
    end if;

    if v_max_marks is null then

      select assignment.max_marks
        into v_max_marks
        from public.homework_assignments as assignment
        where assignment.id = new.assignment_id;

    end if;

    if v_max_marks is null
      or new.marks_obtained > v_max_marks
    then
      raise exception
        'Marks obtained cannot exceed assignment maximum marks'
        using errcode = '23514';
    end if;

  end if;

  new.updated_at := clock_timestamp();

  return new;

end;
$function$;


-- =========================================================
-- 5. RECREATE ONLY OUR OWN RESTRICTIVE SUBMISSION POLICIES
-- Existing permissive policies remain untouched.
-- =========================================================

drop policy if exists homework_submission_select_guard
on public.homework_submissions;

drop policy if exists homework_submission_insert_guard
on public.homework_submissions;

drop policy if exists homework_submission_update_guard
on public.homework_submissions;

drop policy if exists homework_submission_delete_guard
on public.homework_submissions;


create policy homework_submission_select_guard
on public.homework_submissions
as restrictive
for select
to authenticated
using (
  public.homework_is_admin()
  or (
    public.homework_student_owns(student_id)
    and public.homework_student_can_access(assignment_id)
  )
  or public.homework_teacher_can_manage(assignment_id)
);


create policy homework_submission_insert_guard
on public.homework_submissions
as restrictive
for insert
to authenticated
with check (
  public.homework_student_owns(student_id)
  and public.homework_student_can_submit(
    assignment_id,
    student_id
  )
);


create policy homework_submission_update_guard
on public.homework_submissions
as restrictive
for update
to authenticated
using (
  public.homework_is_admin()
  or (
    public.homework_student_owns(student_id)
    and public.homework_student_can_access(assignment_id)
  )
  or public.homework_teacher_can_manage(assignment_id)
)
with check (
  public.homework_is_admin()
  or (
    public.homework_student_owns(student_id)
    and public.homework_student_can_access(assignment_id)
  )
  or public.homework_teacher_can_manage(assignment_id)
);


create policy homework_submission_delete_guard
on public.homework_submissions
as restrictive
for delete
to authenticated
using (
  public.homework_is_admin()
  or public.homework_teacher_can_manage(assignment_id)
);


-- =========================================================
-- 6. STORAGE INSERT SECURITY
-- Validate submission ownership, exact path, file type
-- and size. Keep assignment uploads teacher/admin only.
-- =========================================================

drop policy if exists homework_storage_submission_insert_guard
on storage.objects;


create policy homework_storage_submission_insert_guard
on storage.objects
as restrictive
for insert
to authenticated
with check (
  bucket_id <> 'homework-files'

  or (

    -- Student submission files
    name ~* '^submissions/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|webp|doc|docx)$'

    and public.homework_student_owns(
      split_part(name, '/', 3)::uuid
    )

    and public.homework_student_can_submit(
      split_part(name, '/', 2)::uuid,
      split_part(name, '/', 3)::uuid
    )

    and case
      when coalesce((metadata->>'size') ~ '^[0-9]+$', false)
      then (metadata->>'size')::bigint
        between 1 and 20971520
      else false
    end

    and (
      (
        lower(name) like '%.pdf'
        and metadata->>'mimetype' = 'application/pdf'
      )
      or (
        (
          lower(name) like '%.jpg'
          or lower(name) like '%.jpeg'
        )
        and metadata->>'mimetype' = 'image/jpeg'
      )
      or (
        lower(name) like '%.png'
        and metadata->>'mimetype' = 'image/png'
      )
      or (
        lower(name) like '%.webp'
        and metadata->>'mimetype' = 'image/webp'
      )
      or (
        lower(name) like '%.doc'
        and metadata->>'mimetype' = 'application/msword'
      )
      or (
        lower(name) like '%.docx'
        and metadata->>'mimetype' =
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      )
    )

  )

  or (

    -- Assignment attachments: teacher/admin only
    name ~* '^assignments/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.+$'

    and (
      public.homework_is_admin()
      or public.homework_teacher_can_manage(
        split_part(name, '/', 2)::uuid
      )
    )

  )
);


-- =========================================================
-- 7. STORAGE SELECT SECURITY
-- Submission files must be linked to a database record.
-- =========================================================

drop policy if exists homework_storage_submission_select_guard
on storage.objects;


create policy homework_storage_submission_select_guard
on storage.objects
as restrictive
for select
to authenticated
using (
  bucket_id <> 'homework-files'

  or (

    -- Student submission files
    name ~* '^submissions/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|webp|doc|docx)$'

    and exists (
      select 1
      from public.homework_submissions as submission
      where submission.attachment_path = name
        and submission.assignment_id =
          split_part(name, '/', 2)::uuid
        and submission.student_id =
          split_part(name, '/', 3)::uuid
        and (
          (
            public.homework_student_owns(submission.student_id)
            and public.homework_student_can_access(
              submission.assignment_id
            )
          )
          or public.homework_is_admin()
          or public.homework_teacher_can_manage(
            submission.assignment_id
          )
        )
    )

  )

  or (

    -- Assignment attachment files
    name ~* '^assignments/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.+$'

    and (
      public.homework_is_admin()
      or public.homework_teacher_can_manage(
        split_part(name, '/', 2)::uuid
      )
      or public.homework_student_can_access(
        split_part(name, '/', 2)::uuid
      )
    )

  )
);


-- =========================================================
-- 8. STORAGE DELETE SECURITY
-- =========================================================

drop policy if exists homework_storage_submission_delete_guard
on storage.objects;


create policy homework_storage_submission_delete_guard
on storage.objects
as restrictive
for delete
to authenticated
using (
  bucket_id <> 'homework-files'

  or (

    -- Student submission files
    name ~* '^submissions/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|jpeg|png|webp|doc|docx)$'

    and (
      public.homework_student_owns(
        split_part(name, '/', 3)::uuid
      )
      or public.homework_is_admin()
      or public.homework_teacher_can_manage(
        split_part(name, '/', 2)::uuid
      )
    )

  )

  or (

    -- Assignment files
    name ~* '^assignments/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/.+$'

    and (
      public.homework_is_admin()
      or public.homework_teacher_can_manage(
        split_part(name, '/', 2)::uuid
      )
    )

  )
);


-- =========================================================
-- 9. BLOCK STORAGE UPDATE/UPSERT FOR HOMEWORK BUCKET
-- This prevents replacing an existing object through UPDATE.
-- =========================================================

drop policy if exists homework_storage_submission_update_guard
on storage.objects;


create policy homework_storage_submission_update_guard
on storage.objects
as restrictive
for update
to authenticated
using (
  bucket_id <> 'homework-files'
)
with check (
  bucket_id <> 'homework-files'
);


-- =========================================================
-- 10. COMMIT
-- =========================================================

commit;
