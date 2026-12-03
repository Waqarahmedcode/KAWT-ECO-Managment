# Shared header and branding

The shared header provides Back, the organization logo and a website link on every page. Main Settings is available to administrators at `/settings`. Page access continues to be enforced by the existing role checks and database policies.

Back uses the visitor's in-app navigation when available. Directly opened pages have an in-app fallback: department details return to the department directory, Lab reports/access return to Lab entry, and login/dashboard return to the public source preview when there is no earlier in-app page.

Administrators can upload a PNG/JPEG logo (up to 1 MB, at most 4096 × 4096 pixels), preview it, save it, or restore the original KAWT logo. The optional website address must use HTTPS; blank uses the current site. Uploaded logos are public branding. They apply to the shared header, existing workspace/donor/receipt logos, browser icons and newly generated receipt PDFs. The image is retained in PostgreSQL, independent of hosting files. Existing downloaded documents are not rewritten. Open tabs refresh branding on focus, after another tab saves, and every 30 seconds.

Migration `202612030022` adds the singleton `kawt_branding` table with administrator-only RLS and audited updates. Only explicitly public metadata and image bytes are returned by the public branding endpoints. Upload bytes are decoded/validated, SVG is refused, and optimistic revisions prevent stale overwrites. No service-role key or additional storage bucket is needed.

The existing guarded `backend:lab-initialize` deployment step applies this migration. Local source setup uses `npm run db:local`. For isolated production-mode functional validation after `npm run build`, run `node tests/branding-navigation.mjs`; it uses existing technical local Auth fixtures and creates/drops its own disposable loopback database. Do not point it at a remote target.
