# ODILJON QORI — Phase 01-H Zero-Manual-Secrets Architecture

## 1. Overview
ODILJON QORI runs on Google Cloud Run with **zero mandatory manual secrets**:
- No manual Firebase Service Account JSON or private keys are required or accepted.
- No manual initial admin username, password, or static session signing secret is required or accepted.
- Firebase Admin SDK initializes natively via `applicationDefault()` using Cloud Run's attached runtime Service Account.
- Client Firebase Web App configuration is discovered dynamically through the Firebase Management REST API (`/api/firebase-config`) with fallback to `firebase-applet-config.json` or build-time `VITE_FIREBASE_*` environment variables.

## 2. Minimum Required Cloud Run IAM Roles & APIs
Grant only these least-privilege roles to the Cloud Run runtime Service Account:

| Capability | Required API / Role | Purpose |
|---|---|---|
| Firebase Web App Discovery | `firebase.googleapis.com` + `roles/firebase.viewer` | Auto-discover Web App SDK config without manual env secrets |
| Firestore Admin Persistence | `firestore.googleapis.com` + `roles/datastore.user` | Persist admin owner record, sessions, surahs, audio metadata, and CMS collections |
| Firebase Authentication Admin | `identitytoolkit.googleapis.com` + `roles/firebaseauth.admin` | Verify Google ID tokens and set `{ admin: true, role: 'admin' }` custom claims |
| Storage Bucket Validation | `roles/storage.objectAdmin` (scoped to project bucket) | Verify and manage Odiljon Qori MP3 audio files |

## 3. Single Permanent Administrator & One-Time Owner Bootstrap
- Public self-registration is permanently disabled (`/api/admin/register`, `/api/admin/create`, `/api/admin/users` always return `403`).
- On first run (no permanent owner registered yet), ownership can be claimed **exactly once** via Google Sign-In:
  1. **Configured owner mode** (optional `ADMIN_OWNER_EMAIL` non-secret runtime env var): only the Google account matching that verified email can claim ownership.
  2. **One-time bootstrap code mode** (default when `ADMIN_OWNER_EMAIL` is unset): the server prints a cryptographically random, single-use, 15-minute confirmation code to server logs only (never exposed in HTTP responses or client JS).
- Once claimed, the permanent owner UID/email is locked in Firestore (`admin_auth/owner`), Firebase Auth custom claims are assigned, and every subsequent bootstrap attempt returns `403`.

## 4. Session, Cookie, CSRF & Rate-Limit Hardening
- **Opaque Sessions**: Random `sid.secret` tokens stored as SHA-256 hashes (`admin_sessions/{sid}` in Firestore). Raw tokens are never logged or returned in JSON bodies.
- **Cookies**: `HttpOnly; Path=/; SameSite=None; Secure; Partitioned` on HTTPS/Cloud Run (`SameSite=Lax` on plain HTTP localhost).
- **Restart-Safe Revocation**: Logout deletes the session document; "Revoke all sessions" increments `tokenVersion` on `admin_auth/owner`, invalidating every device across Cloud Run container restarts.
- **CSRF Defense**: State-changing admin/CMS routes validate same-origin `Origin`/`Referer`, `X-Requested-With: XMLHttpRequest`, and double-submit `X-CSRF-Token` matching the CSRF cookie.
- **Spoof-Resistant Rate Limiting**: Client IP is resolved right-to-left using `TRUSTED_PROXY_HOPS` (default `1` on Cloud Run), preventing leftmost `X-Forwarded-For` header spoofing.

## 5. Protected Prayer Times & Verified Content Integrity
- Admin-entered city prayer schedules are stored in `prayer_times_overrides/{cityId}` with `protectedByAdmin: true`. Automatic astronomical calculation never overwrites admin-verified times.
- Surah text for all 114 surahs is served from verified Uthmani + Shayx Muhammad Sodiq (`uz.sodik`) sources via `/api/quran/surah/:number`, merged with Firestore admin edits without ever generating placeholder verses.
