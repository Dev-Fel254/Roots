# Roots & Branches — Interactive Family Heritage & Genealogy Platform

> **"Everyone it took to get us here."**

Roots & Branches is a full-stack, multi-user digital family archive built with React, TypeScript, Tailwind CSS, Framer Motion, React Flow, Express, and SQLite (`node:sqlite`). It preserves lineage, stories, and photographs in one shared database while making contributions simple enough for elderly relatives.

---

## Key Features

- **Interactive Family Tree (`@xyflow/react`)**: Progressive generation hierarchy, spouse clustering, branch filtering, generation jumping, lineage tracing with ancestor breadcrumbs, confidence indicators (solid = documented, dashed = oral history, dotted = incomplete, green dot = living), and a mobile-friendly Simple List View.
- **Bidirectional Family Relationships**: Connect parents **above** any relative (even the earliest registered person), children **below**, spouses, and siblings (both explicit and derived from shared parents), with cycle prevention.
- **Elderly-Friendly UX**: **Easy Mode** toggle, **A- / A+** text scaling, plain-language labels, one-question-at-a-time guided registration (`Add My Details`) with local draft preservation, and a 4-step illustrated Help page.
- **Mini Photo Editor (`react-easy-crop` + `sharp`)**: 1:1 square crop, drag-to-reposition, zoom, 90° rotate, reset, preview, and server-side WebP optimization (`uploads/profiles/` & `uploads/thumbs/`) while preserving original uploads (`uploads/originals/`).
- **Cartoon Avatar Customizer**: Illustrated SVG portraits with skin tone, hair style/colour, clothing, and accessories—automatically superseded whenever a real photograph is uploaded.
- **Mandatory Approval Queue**: Contributor and family-code submissions enter `pending` status for Family Administrator review (Approve, Decline, Request Clarification) with side-by-side change diffs and transactional database writes.
- **Family Stories & Heritage Archive**: Categorized stories distinguishing `Documented Fact` from `Oral Recollection`, linked directly to relatives and branches.
- **Independent Authentication & Roles**: Email/password accounts, invitation codes, low-friction Family Access Code entry, and role-based backend authorization (`admin`, `contributor`, `viewer`).
- **Preservation & Backups**: JSON archive export, full SQL dump export, server-side SQLite snapshot backups, and a read-only administrator SQL inspector.

---

## Project Structure

```
roots-and-branches/
├── server/
│   └── src/
│       ├── config/         # Environment configuration
│       ├── db/             # SQLite connection, migrations, seed & CLI
│       ├── middleware/     # Session auth, RBAC, rate limiting
│       ├── routes/         # auth, family, submissions, uploads, admin APIs
│       ├── services/       # treeEngine, imageService, submissionService, familyQueryService
│       └── utils/          # scrypt password & token security helpers
├── src/
│   ├── components/         # Layout, PersonAvatar, AvatarCustomizer, MiniPhotoEditor, PersonDetailModal
│   ├── context/            # AuthContext, PreferencesContext (Theme, Easy Mode, Text Size)
│   ├── lib/                # API fetch client with friendly error handling
│   └── pages/              # Home, FamilyTree, AddDetails, Stories, Search, About, Help, SignIn, Admin
├── tests/                  # Automated Vitest suite
├── data/                   # SQLite database file (created on startup)
└── uploads/                # Preserved originals, cropped profiles, thumbnails
```

---

## Setup & Running Locally

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment** (optional — sensible local defaults are provided):
   Copy `.env.example` to `.env` and set a strong `SESSION_SECRET` and `FAMILY_ACCESS_CODE` for production.
3. **Run database migrations & sample seed** (also runs automatically on server start):
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. **Start development server (backend + frontend)**:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:4000`
5. **Run tests**:
   ```bash
   npm test
   ```
6. **Build for production**:
   ```bash
   npm run build
   npm start
   ```

---

## Deploying to Vercel (Shared Cloud Database + Blob Storage)

Roots & Branches automatically switches from local SQLite + `./uploads` to **PostgreSQL + Vercel Blob** when cloud environment variables are configured, and includes `vercel.json` + `api/index.ts` for Vercel serverless deployment.

1. **Create a Vercel Project** from this repository.
2. **Add a Cloud PostgreSQL Database** in Vercel Marketplace / Storage (**Neon**, **Supabase**, or **Vercel Postgres**), which provides `DATABASE_URL` (or `POSTGRES_URL`). Migrations (`001_initial.pg.sql`) and initial settings run automatically on the first request.
3. **Add Vercel Blob Storage** in the Vercel Storage tab, which provides `BLOB_READ_WRITE_TOKEN` for persistent, CDN-served profile portraits and preserved original photos.
4. **Set Production Environment Variables** in Vercel Project Settings:
   - `SESSION_SECRET`: long random secret string
   - `FAMILY_ACCESS_CODE`: your private shared code for family contributors
   - `CLIENT_ORIGIN`: your deployed URL (e.g. `https://your-family-archive.vercel.app`)
   - `NODE_ENV`: `production`
5. **Deploy** — the Admin Approval Queue (`Live Sync`) and Family Tree automatically refresh in the background so you can review and authorize new family member submissions from anywhere.

---

## Sample Demonstration Data & Starting Clean

On first launch, a clearly labeled **SAMPLE DATA** family (12 fictional relatives across 4 generations) is seeded so you can explore every feature immediately.

- **Sample Demo Accounts** (shown on Sign In only while sample data is active):
  - Admin: `admin@samplefamily.org` / `HeritageAdmin2026!`
  - Contributor: `daniel@samplefamily.org` / `FamilyMember2026!`
  - Viewer: `guest@samplefamily.org` / `FamilyViewer2026!`
  - Shared Family Access Code: `ROOTS-FAMILY-2026`
- **Starting Your Real Family Archive**:
  - Go to **Sign In → First-Time Admin Setup** to create your own administrator account and clear all sample records in one click, OR sign in as Administrator and click **Remove Sample Data** under **Admin → Branches, Users & Setup**.
