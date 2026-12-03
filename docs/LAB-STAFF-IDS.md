# Simple Lab staff portal

3 December 2026. Staff URL: `/lab/login`. Office administrators continue using `/login` and the existing central dashboard. The sign-in URL contains no email, password or session. Browser autofill belongs to the local device; the Staff ID form starts empty, keeps fields read-only until user interaction, requests that saved passwords not be applied and rejects email-shaped IDs. Restoring a cached page clears both fields. Browser/password-manager suggestions can still depend on the device; the application does not embed administrator credentials.

## Administrator workflow

Open **Lab → Staff access / requests → Lab Staff IDs**. Enter the employee's actual full name, unique Staff ID and assigned laboratory. Creating the account requires the existing server-only `SUPABASE_SERVICE_ROLE_KEY` for the same Supabase project as the runtime Auth URL. This key belongs in secure hosting settings, never in browser configuration. The panel explicitly reports when credential management is unavailable.

Create generates a strong password and displays it once, masked by default, for the administrator to hand to the employee through their normal private channel. No invitation, confirmation or marketing email is sent. The Auth identity uses a random reserved `.invalid` address internally, so no personal email is needed. Supabase stores the password hash; the application stores the Staff ID mapping, not the password.

Reset creates a new password and invalidates all registered previous Lab sessions. A reset failure leaves the account disabled. Enable/disable uses revision checks and never silently overwrites a newer administrator decision. Disable is the employee-offboarding action: past visits, test counts, staff attribution and audit history stay intact. Hard deletion of clinical/audit history is not part of this workflow. These controls only target managed, unprivileged Lab identities; they cannot reset an administrator or elevate a staff role.

## Staff workflow

The sign-in card uses the shared organization logo, Staff User ID and password. Sign-in opens the simple patient/test entry view. Staff can search tests, filter categories, select multiple tests and quantities, use configured reference prices or enter prices manually, choose referral type/doctor/approved MOU name and record paid/free/subsidized/panel categories. Self/walk-in is separate from in-house, MOU, Urgent Care and external referrals. Existing doctor source drafts are labelled as such; adding an MOU choice requires an actual agreement/approval reference. No sample company is seeded as a real partner.

Pakistan date/time is automatic. Shift selection is automatic only when approved shift hours exist for the entry date; otherwise staff select a shift. Unknown prices remain unknown, and reference prices are not proof of payment or a reception bill. Existing dated rates and source history remain unchanged.

Staff can start/end duty, print their selected daily/date-range test totals, and expand saved entries for corrections. Doctor/settings/source-import navigation and the full administrator analytics screen are omitted from this entry view. New managed IDs cannot write historical aggregate source reports, including through direct API/database requests. Legacy email-based source-editor permissions remain compatible.

## Duty and monitoring

Duty is an explicit staff declaration, not proof of physical attendance or continuous online presence. Signing out, disabling access or resetting a password ends an open duty record with its reason. Administrator Lab view shows assigned staff, open duty status and duty history; Central Dashboard shows the current count of staff with an open duty record. Saved visits remain attributed to their authenticated staff account. Reports refresh every fifteen seconds and keep patient visits, test quantities and reference values separate.

## Security and deployment

Migration `202612030024_managed_lab_staff.sql` adds the managed account/session tables, duty records, configured referral partners and RLS. Managed sessions are registered only by the server after valid password authentication. Lab authorization and PostgreSQL policies check the current credential generation and registered session ID, so old tokens cannot bypass a reset by calling Supabase directly.

The existing guarded Netlify initializer applies the migration. It continues refusing unexpected new-object collisions. Only the two explicitly named existing Lab authorization helpers may be deliberately replaced; other replacements require review. No real employee, partner agreement or patient is created by deployment.

Validation: production build and lint; 66 unit tests; repeatable disposable database initialization; the existing pharmacy/Lab workflow; `npm run test:lab-staff` for local-only account creation, real Auth login, admin reset/disable, raw Supabase access denial after reset, scoped patient entry, referral options, configured price/shift, duty close, mobile layout and daily PDF. The fixture runner deletes only its own synthetic local identities and business rows. It does not target production or send email. Live sign-in appearance and unauthenticated route protection can be checked publicly; real administrator provisioning needs the hosting credential and an authorized admin session.
