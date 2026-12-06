This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## ID Card & Certificate Management

The authenticated ID Document workspace is available at `/id-documents` to active users with the existing `settings` / `view` permission. Saved designs are shared across TCSS and remain separate for student, teacher, parent, admit, and certificate categories. Users with the existing `settings` / `manage` permission can read the design library for administration and create, edit, delete, and set a category default. Selecting records, generating documents, and reading print history require `settings` / `view`; print history remains private to the user who generated it.

Before using saved designs or generation history, review and apply the additive migration `supabase/migrations/20261105190000_id_document_management.sql` through the approved Supabase deployment process. It creates shared, permission-gated design storage and per-user job history; this repository change does not apply the migration to a database. Shared access relies on the deployed `public.has_permission(text, text)` function with the existing `settings` / `view` and `settings` / `manage` permissions.

Student, teacher, and family fields are mapped only from columns already queried by the application. Examination schedules, exam centres, certificate numbers, principal signatures/stamps, public verification, school name, and school logo are not present in the checked-in schema evidence and are intentionally not fabricated. Browser printing provides the native “Save as PDF” option; the print dialog cannot report whether a user completed or cancelled printing.

## Fee Management

The authenticated fee workspace is available at `/fee-management` to `SUPER_ADMIN`, `ACCOUNTANT`, `DIRECTOR`, and `PRINCIPAL` users. It manages fee categories and structures, single or bulk invoice generation, invoice collection and printable receipts, category-wise defaulters, paid invoices, daily/monthly/yearly collection reports, and deleted-invoice records. Only `SUPER_ADMIN` and `ACCOUNTANT` users can make changes.

The matching schema, invoice/receipt number generators, payment-total and deletion-log triggers, and row-level access policies are defined in `supabase/migrations/20261202120000_fee_management_rebuild.sql`. Apply this migration through the approved Supabase deployment process; the application does not apply migrations automatically. Parent fee history reads are limited to linked students by row-level policies. Invoice deletion is restricted while payments exist so the payment ledger remains intact.

Date-only fee fields are handled as `YYYY-MM-DD` strings, and amounts are displayed in PKR. Browser print provides printable invoices, receipts, and reports.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
