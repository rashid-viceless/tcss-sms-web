# Parent Portal database proposals

These files are proposals only. No proposal has been applied to the live
Supabase database.

| Proposal | Purpose | Preconditions |
| --- | --- | --- |
| [`20261113_daily_diary_structured_fields.proposed.sql`](./20261113_daily_diary_structured_fields.proposed.sql) | Add optional subject, classwork, and homework fields to existing class-level diary records. | Review the deployed diary constraints, read/write column grants, RLS policies, and update the diary editor and parent reader before applying. Section-specific diaries and attachments are excluded. |
| [`20261113_parent_homework_submission_read.proposed.sql`](./20261113_parent_homework_submission_read.proposed.sql) | Permit a parent to read a limited submission projection for an exactly linked child and published assignment. | Verify existing table/column grants, restrictive and permissive RLS policies, helper functions, enrollment status values, and the homework storage policies. The portal reports submission status as unavailable until this is approved and deployed. |
| [`20261113_exam_result_publication_workflow.proposed.sql`](./20261113_exam_result_publication_workflow.proposed.sql) | Introduce explicit, auditable publication of examination results. | Review deployed result-read policies, relationship schema, administrative role assignments, and the publication lifecycle. Results remain withheld until an authoritative publication workflow is deployed. |

