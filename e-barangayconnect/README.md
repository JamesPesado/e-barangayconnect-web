# eBarangay Connect

An online barangay document request and facility booking portal with a separate staff console.

## Requirements

- Node.js 24 (`node:sqlite` is used by the local API server)
- npm

## Run locally

Create `.env.local` from `.env.example`, then set `MONGODB_URI` to a development Atlas database, `JWT_SECRET` to a random secret of at least 32 characters, and `ADMIN_EMAIL` / `ADMIN_PASSWORD` to a unique administrator credential. The local API connects to MongoDB for resident, request, and booking endpoints; do not point it at production data while testing. Run `npm run seed:admin` once to create the administrator in that database.

```powershell
$env:NODE_ENV = 'development'
npm run dev
```

`npm run dev` starts both the Node API (`http://localhost:3001`) and the React development website (`http://localhost:3000`). Keep this terminal open while using the app. Staff sign in at `http://localhost:3000/admin/login`.

To stop both servers, press `Ctrl+C` in that terminal.

## Production: Vercel, MongoDB Atlas, and Vercel Blob

The React app builds to `build/`; `vercel.json` configures that output and routes `/admin` pages back to the SPA. The Vercel API handler mounts the MongoDB-backed Express API without SQLite or writable local storage. Frontend API calls use same-origin `/api/...` URLs, so no production API URL setting is required.

Before deploying:

1. Create a MongoDB Atlas database and set `MONGODB_URI` in Vercel. Allow the Vercel deployment to reach Atlas using the network-access option appropriate for your Vercel plan; use static egress/IP allowlisting where available and a least-privilege database user. Set `JWT_SECRET` to a random secret of at least 32 characters. Keep both server-side; do not prefix them with `REACT_APP_`.
2. Create two Vercel Blob stores: a **public** store for community report photos and a **private** store for government ID attachments. Connect read-write tokens using the environment variable names `REPORT_BLOB_READ_WRITE_TOKEN` and `PRIVATE_BLOB_READ_WRITE_TOKEN` in Production and Preview. Add Development tokens locally only if testing direct-to-Blob uploads.
3. Use `MONGODB_URI` plus `ADMIN_EMAIL` and `ADMIN_PASSWORD` in a trusted local `.env.local` to run `npm run seed:admin` once against Atlas. Deploy the project root using Node.js 24.

Report photos and ID images upload directly from the browser to Blob, avoiding Vercel Function request-size limits. MongoDB stores their record metadata and the private Blob path for ID attachments. Do not make the ID store public or expose its token to the browser.

The local Express workflow still uses SQLite and local folders for compatibility. Those local-only records and files are not included in the Vercel API. Before switching an existing installation, migrate any required legacy records or files that reference `server/data/ebc.sqlite`, `server/private-uploads/`, or `/uploads/` to the production stores.

## Local API and report storage

`npm run dev` starts the local Express server (`server/index.cjs`) and React development server. The local API continues to use SQLite, local report uploads, and private ID files. Its default database is `server/data/ebc.sqlite`; local private files are stored in `server/private-uploads/` and report photos in `public/uploads/`. The Node.js 24 requirement is for this local SQLite workflow.

New local incident reports use multipart form data; the server validates decoded image content and accepts JPEG/PNG/WebP images up to 5 MB each and three photos per report. Local report records and staff review data are stored in SQLite. Vercel deployments instead use the MongoDB API and Blob uploads described above; they do not persist data to these local folders.

Local staff sessions are issued only after checking the configured environment credentials. The former client-side demo sign-in is not used in production. The API has one existing staff role and does not add roles. There is no citizen notification service connected to photo review marks.

## Routes

- `/` — public services, document requests, resident sign-in, and facility reservations
- `/#track-request` — document, report, and ambulance request tracking
- `/admin/login` — staff sign-in
- `/admin` — staff overview
- `/admin/requests` — request register and review drawer
- `/admin/bookings` — facility reservation calendar
- `/admin/reports` — report register, photo review, status updates, and internal notes
- `/admin/ambulance` — ambulance request queue
- `/admin/residents` — resident directory and request history

The public site supports English and Tagalog. The language preference is stored in `localStorage` as `ebc_lang`; the staff console is English.

## Document request printing

Set `MONGODB_URI` in `.env.local`, then run `npm run db:document-requests:up` once to seed barangay print settings and editable default certificate templates. Initial values can be supplied with `BARANGAY_NAME`, `BARANGAY_CITY`, `BARANGAY_PROVINCE`, `BARANGAY_LOGO_URL`, `PUNONG_BARANGAY_NAME`, `BARANGAY_SECRETARY_NAME`, and `EBC_CERTIFICATE_PRINT_STATUSES`. Staff can update settings and wording from **Admin → Requests → Certificate settings and templates**. The settings migration can be rolled back with `npm run db:document-requests:down`; rollback removes only rows originally seeded by that migration.

## Checks

```sh
npm test -- --watchAll=false
npm run test:server
npm run build
```
