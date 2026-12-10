# Findly — Lost & Found, thoughtfully

Findly is a runnable, full-stack lost-and-found demo for an educational or community setting. It includes a responsive member experience, an admin workspace, a persistent local JSON database, in-app notifications, explainable multi-signal matching, private ownership verification, and a human-reviewed handover workflow.

## Run it

Requires Node.js 20 or newer. No package installation is needed.

```powershell
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000).

### Demo accounts

| Role | Email | Password |
|---|---|---|
| Community member | `alex@findly.demo` | `findly-demo` |
| Administrator | `admin@findly.demo` | `findly-admin` |

Jamie Chen (`jamie@findly.demo`, password `findly-demo`) is included as another sample community member.

## What works

- **Lost and found reporting:** Category, visible description, brand, color, date, location, optional item photo preview, an OpenStreetMap picker/geolocation, approximate coordinates, and a private ownership detail. Image uploads are limited to JPG, PNG, and WebP under 2 MB.
- **Explainable matching:** A server-side scoring engine combines category (24%), item-name similarity (20%), description overlap (18%), color (10%), approximate distance (10%), date proximity (10%), and brand (8%). Results include a ranked confidence score and the matching signals.
- **Privacy-conscious claims:** Other members cannot retrieve private identifying details or item images through the API. A lost-item reporter privately submits an identifying detail; repeated failed checks are flagged for administrator attention.
- **Recovery workflow:** Match found → verification → administrator approval → handover scheduling → recovered. Only an administrator can approve and schedule a verified claim.
- **In-app notifications and audit history:** Report, claim, and status events create notifications and administrator audit entries.
- **Admin controls:** Community counts, all reports, member list, recovery queue, status management, and activity history.
- **Data persistence:** The demo database is stored in `data.json` beside the server and initialized with sample records on first start.

## Configuration and production notes

`PORT` (default `3000`) and `HOST` (default `127.0.0.1`) are configurable environment variables. User-uploaded photos and reports stay on the local server; no third-party AI service or API key is required. The interactive map uses Leaflet and OpenStreetMap tiles via CDN and falls back to manual location entry if the map service is unavailable.

This intentionally self-contained demo uses an in-memory session store and a local JSON file instead of managed PostgreSQL, object storage, or a production identity provider. It demonstrates matching and orchestration behavior but does **not** call a vision model or an LLM; image matching is represented by safe image handling while text, metadata, time, and distance provide the demo score. Before a public deployment, replace demo credentials, use a managed database and private object storage, add CSRF/rate-limit protections and session persistence, configure HTTPS, and connect an approved image/embedding provider if needed. The built-in browser geolocation button is optional; coordinates can also be entered manually.
