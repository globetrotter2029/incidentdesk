# IncidentDesk

[![GitHub repository](https://img.shields.io/badge/GitHub-globetrotter2029%2Fincidentdesk-181717?logo=github)](https://github.com/globetrotter2029/incidentdesk)

IncidentDesk is a full-stack MERN incident management application for recording service incidents, coordinating response, tracking status changes and comments, and documenting postmortems. It includes a React dashboard backed by MongoDB data for active incident counts by severity and mean time to resolve (MTTR).

## Problem and intended users

Incident response information can be scattered across chat, tickets, and individual notes. IncidentDesk gives engineering teams one place to capture an incident, identify its service and severity, assign an engineer, record response activity, and preserve resolution and prevention details.

The application has two user roles:

- **Engineers** can create, view, assign, edit, and work incidents.
- **Admins** can do the same work and can also permanently delete incidents.

Public registration creates engineer accounts; registration does not automatically log the user in. Admin accounts are created separately with the admin seed command.

## Features

### Accounts and security

- Engineer registration and email/password login.
- JWT authentication in an HttpOnly `token` cookie; the JWT is not returned in JSON or stored in browser storage.
- CSRF protection for `POST`, `PATCH`, and `DELETE` requests using the readable `csrfToken` cookie and `X-CSRF-Token` header.
- Browser API requests include cookies.
- Role checks on protected backend routes. Incident deletion is restricted to admins.
- Login rate limiting: five attempts per 15-minute window.

### Incident management

- Create an incident with a title, description, service, severity, and optional engineer assignee. New incidents start in `Open`.
- Edit title, description, service, severity, and assignee; an incident can be unassigned.
- View incident details, creator and assignee information, timestamps, and the event timeline.
- Severity levels: `SEV1`, `SEV2`, `SEV3`, and `SEV4`.
- Search titles and descriptions; filter by severity, status, exact service name, and engineer ID or `unassigned`.
- Paginated results and sorting by supported creation date, update date, or severity order.
- Add comments and record status changes in the incident timeline.
- Save partial postmortem drafts for root cause, fix, and prevention.
- Admin-only permanent deletion of an incident and its timeline.

### Status workflow

The backend enforces these transitions:

```text
Open -> Investigating
Investigating -> Resolved
Resolved -> Closed
Resolved -> Investigating (reopen)
Closed -> no transitions
```

More precisely, `Open` can move only to `Investigating`; `Investigating` can move only to `Resolved`; `Resolved` can move to `Closed` or back to `Investigating`; and `Closed` has no outgoing transitions. Status changes use the dedicated status endpoint. The three postmortem fields must contain non-whitespace text before closure, and the frontend saves the postmortem before requesting `Closed`.

### Dashboard

- Active incident totals and counts by severity (`Open` and `Investigating`).
- MTTR from incident creation to its current successful resolution, reported in hours and rounded to two decimal places. Incidents without a current `resolvedAt` are excluded; the API returns `null` when there are no resolved incidents to average.
- A severity visualization and recent incidents, all populated from the backend API.

## Technologies

### Frontend

- React 19
- React Router 7
- Vite 6
- Browser Fetch API

### Backend

- Node.js and Express 5
- Mongoose 8
- `bcryptjs` for password hashing
- `jsonwebtoken` for JWT signing and verification
- `cookie-parser`, `cors`, `dotenv`, and `express-rate-limit`

### Database and tests

- MongoDB, accessed through Mongoose
- Node.js built-in `node:test` runner and Supertest for backend tests

## Architecture

```text
incidentdesk/
├── backend/
│   ├── src/
│   │   ├── app.js
│   │   ├── server.js
│   │   ├── config/            # Environment validation and MongoDB connection
│   │   ├── controllers/       # Auth, dashboard, and incident HTTP handlers
│   │   ├── middleware/        # Authentication, CSRF, and role checks
│   │   ├── models/            # User, Incident, and IncidentEvent schemas
│   │   ├── routes/            # Auth, dashboard, and incident routes
│   │   ├── seed/              # Admin creation and password reset scripts
│   │   ├── services/          # Auth, dashboard, and incident business logic
│   │   └── validators/        # Registration validation
│   ├── tests/                 # Auth, model, dashboard, and incident tests
│   ├── .env.example
│   └── package.json
├── docs/
│   └── API_CONTRACT.md        # Detailed request, response, and error contract
├── frontend/
│   ├── src/
│   │   ├── api/               # Centralized Fetch API client
│   │   ├── components/        # Shared app shell, tables, forms, and UI
│   │   ├── context/           # Authentication context
│   │   ├── pages/             # Auth, dashboard, and incident pages
│   │   ├── App.jsx
│   │   ├── main.jsx
│   │   └── styles.css
│   ├── .env.example
│   └── package.json
└── README.md
```

The backend separates HTTP routing/controllers from service logic and Mongoose models. The frontend keeps API requests in one client, authentication in context, and shared UI in components.

## Screenshots

### Admin Dashboard
![Admin Dashboard](screenshots/dashboard.png)

### Incident Details and Activity Timeline
![Incident Details](screenshots/incident-details.png)

### Incident List and Filters
![Incident List](screenshots/incident-list.png)

## Prerequisites

- Git
- Node.js with support for `node --watch` and Vite 6 (Node.js 20 LTS is recommended)
- npm
- MongoDB and `mongosh`

## Installation and environment setup

Clone the repository:

```sh
git clone https://github.com/globetrotter2029/incidentdesk.git
cd incidentdesk
```

Install dependencies separately in each package; there is no root npm package:

```sh
cd backend
npm install
```

Create `backend/.env` from `backend/.env.example`. In PowerShell:

```powershell
Copy-Item .env.example .env
```

On macOS/Linux, use `cp .env.example .env`. Edit the copied file and replace every placeholder before starting the application. In particular, `JWT_SECRET` must be a non-placeholder value of at least 32 characters. Do not commit `.env` files or share their contents.

### Backend environment variables

The backend loads `backend/.env`. The checked-in example contains the following settings:

| Variable | Required by application | Purpose and accepted values |
|---|---:|---|
| `MONGODB_URI` | Yes | MongoDB connection URI. The example points to a local `incidentdesk` database. |
| `JWT_SECRET` | Yes | Secret used to sign JWTs; at least 32 characters and not a known placeholder. |
| `CLIENT_URL` | Yes | Frontend origin allowed by CORS, such as the local Vite origin. Must be a valid HTTP or HTTPS URL. |
| `NODE_ENV` | Yes | One of `development`, `test`, or `production`. |
| `PORT` | No | Backend listening port; defaults to `5000`, and otherwise must be an integer from 1 to 65535. |
| `JWT_EXPIRES_IN` | No | JWT lifetime; defaults to `1h` and must be positive and no longer than one hour. Accepted forms include seconds, minutes, hours, or a number of seconds. |
| `COOKIE_SECURE` | No | Set to `true` to mark cookies Secure. Cookies are also Secure automatically in production; the example sets this to `false` for local HTTP development. |
| `ADMIN_NAME` | For admin creation | Display name used by the admin seed command. |
| `ADMIN_EMAIL` | For admin creation and password reset | Admin account email; validated and normalized to lowercase. |
| `ADMIN_PASSWORD` | For admin creation and password reset | Admin password; validated using the registration policy (at least eight characters). Use a real secret only in the ignored local `.env`, never in source control. |

### Frontend environment variables

The frontend loads `frontend/.env`. Copy `frontend/.env.example` to `frontend/.env` if you want to configure the API host.

| Variable | Default | Purpose |
|---|---|---|
| `VITE_API_BASE_URL` | `http://localhost:5000` | Backend origin. The client appends the implemented `/api/...` paths. |

## MongoDB setup

Incident status changes, comments, and deletion update multiple documents transactionally. A standalone MongoDB server does not support these transactions. Use a replica-set or sharded deployment, including for local development.

For a local single-node replica set:

1. Configure the MongoDB server with replica-set name `rs0` (for example, `replication.replSetName: rs0` in its configuration) and restart it.
2. Connect with `mongosh` and initialize the replica set once with `rs.initiate()`.
3. Keep `MONGODB_URI` pointed at that MongoDB instance.

Use your deployment's normal MongoDB setup process for Atlas or other hosted MongoDB services, and verify that the deployment supports transactions.

## Create or reset an admin account

The backend template includes placeholder values for `ADMIN_NAME`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`. Replace them with values appropriate for your local environment before running a command.

From the `backend/` directory, create an admin account:

```sh
npm run seed:admin
```

The seed command creates an `admin` account only if the normalized email does not already exist. It refuses to overwrite an existing account or promote an engineer.

To reset the password of an existing admin account, update `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.env`, then run:

```sh
npm run reset:admin-password
```

The reset command validates the email and password, requires the existing account to have the `admin` role, and updates only its password hash. Both commands keep passwords and hashes out of their output.

## Run the application

Start the backend and frontend in **separate terminals** after environment and MongoDB setup.

**Terminal 1 — backend:**

```sh
cd backend
npm run dev
```

The server connects to MongoDB before listening. The default port is `5000`.

**Terminal 2 — frontend:**

```sh
cd frontend
npm install
npm run dev
```

Vite prints the local frontend URL when it starts (normally `http://localhost:5173`). Keep `CLIENT_URL` in the backend environment matched to that origin. The frontend's default API base is `http://localhost:5000`.

## Tests and production build

Run the backend test suite from `backend/`:

```sh
npm test
```

Create the frontend production build from `frontend/`:

```sh
npm run build
```

There is no frontend test script in the current `frontend/package.json`; the production build checks that Vite can compile the application.

## API overview

The complete contract, including payloads, response envelopes, validation errors, and status codes, is in [`docs/API_CONTRACT.md`](docs/API_CONTRACT.md). Body-bearing successes use `{ "data": ..., "meta": ... }` (with `meta` omitted when unnecessary); errors use `{ "error": { "code", "message", "details" } }`. Logout and incident deletion return `204` with no body.

All protected routes use the HttpOnly JWT cookie. State-changing requests require CSRF protection. Engineer and admin access is checked by the backend, not trusted from client-supplied role values.

| Method and path | Purpose | Access |
|---|---|---|
| `GET /api/auth/csrf` | Issue a CSRF token and cookie. | Public |
| `POST /api/auth/register` | Register a public engineer account. | CSRF required |
| `POST /api/auth/login` | Authenticate and set the HttpOnly JWT cookie. | CSRF required; rate limited |
| `GET /api/auth/me` | Return the current public user. | Authenticated |
| `POST /api/auth/logout` | Clear auth and CSRF cookies. | Authenticated; CSRF required |
| `GET /api/dashboard` | Return active counts by severity and MTTR. | Engineer or admin |
| `GET /api/incidents` | Search/filter and paginate incidents. | Engineer or admin |
| `POST /api/incidents` | Create an incident; starts in `Open`. | Engineer or admin; CSRF required |
| `GET /api/incidents/:id` | Return an incident and oldest-first timeline. | Engineer or admin |
| `PATCH /api/incidents/:id` | Update title, description, service, severity, or assignee. | Engineer or admin; CSRF required |
| `PATCH /api/incidents/:id/status` | Apply one valid workflow transition. | Engineer or admin; CSRF required |
| `POST /api/incidents/:id/comments` | Add a comment timeline event. | Engineer or admin; CSRF required |
| `PATCH /api/incidents/:id/postmortem` | Save or partially update postmortem fields. | Engineer or admin; CSRF required |
| `DELETE /api/incidents/:id` | Permanently delete the incident and its timeline. | Admin only; CSRF required |

Incident list query parameters are `search`, `severity`, `status`, `service`, `assignee`, `page`, `limit`, and `sort`. Search covers title and description. Service matching is exact. Assignee accepts an engineer ObjectId or `unassigned`. Page defaults to `1`; limit defaults to `20` and is capped at `100`. Sort accepts `createdAt`, `-createdAt`, `updatedAt`, `-updatedAt`, `severity`, and `-severity`.

## Known limitations

- There is no user-directory endpoint. Assignment and assignee filtering therefore use an engineer's MongoDB ObjectId (or `unassigned`) rather than a browsable user picker.
- The project has no automated frontend test script or automated browser-test suite; browser coverage is manual.
- Transaction-dependent status changes, comments, and incident deletion require MongoDB transaction support; they fail on a standalone server.
- Public registration always creates an engineer. Admin creation and password reset are command-line operations.
- No deployed application URL is configured or documented.

## Code0 AI development experience

Code0 was used as development assistance for implementation and integration tasks. Verification is reported separately from Code0's assistance; Code0 is not represented as having independently run or passed tests or browser checks.

### 1. Database models and MongoDB integration

- **Code0 assisted with:** Reviewing how the `User`, `Incident`, and `IncidentEvent` models fit the API and frontend data flow, and integrating dashboard aggregation with the existing incident collection.
- **I independently verified:** The full backend test suite includes model validation tests in `backend/tests/models.test.js`; `npm test` passed 141 tests on the last recorded run. These tests do not establish that a separately configured MongoDB replica set is available.
- **Outcome:** The app uses the existing Mongoose models and their public field shapes. Transaction-dependent operations are documented as requiring a replica set or sharded deployment.

### 2. Authentication and security

- **Code0 assisted with:** The cookie-based authentication flow, CSRF-aware frontend requests, role-aware UI behavior, and the admin seed/password-reset utilities.
- **I independently verified:** The backend suite covers registration, login, HttpOnly cookie behavior, CSRF checks, role enforcement, and admin seed/reset cases. The last recorded `npm test` run passed 141 tests.
- **Outcome:** JWTs remain in HttpOnly cookies; state-changing browser requests use CSRF protection; public registration creates engineers, and the backend restricts incident deletion to admins.

### 3. Incident lifecycle and business rules

- **Code0 assisted with:** Connecting the React incident detail and edit flows to the implemented API, including status changes, comments, timeline refreshes, and save-before-close postmortem behavior.
- **I independently verified:** Existing backend tests cover allowed and rejected status transitions, postmortem closure requirements, comments, incident updates, deletion authorization, and list filters. These tests passed as part of the last recorded 141-test suite.
- **Outcome:** The UI uses the dedicated status endpoint and exposes only the transitions allowed by the backend. Closure sends the postmortem update before requesting `Closed`.

### 4. React frontend implementation

- **Code0 assisted with:** Building the responsive React application shell, protected navigation, dashboard, incident list/forms/details, timeline, loading/error states, and light-theme styling.
- **I independently verified:** I manually verified these flows in the browser: registration, login and logout; dashboard loading; incident creation and editing; search and severity filtering; status transitions; comments and postmortem closure; and admin incident deletion. The frontend production build also completed successfully. These were manual browser checks, not automated browser tests.
- **Outcome:** The React application builds and the listed end-to-end flows have been manually exercised in a browser.

### 5. Dashboard API and testing

- **Code0 assisted with:** Implementing the dashboard endpoint described in the API contract, connecting it to MongoDB aggregation, and adding focused service/route tests.
- **I independently verified:** `backend/tests/dashboard.test.js` checks severity counts, MTTR rounding/null behavior, and authenticated route behavior; all passed in the last recorded backend suite.
- **Outcome:** `GET /api/dashboard` returns active incident counts for `SEV1`–`SEV4` and MTTR in hours according to the documented contract.
