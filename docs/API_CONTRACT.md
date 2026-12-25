# IncidentDesk REST API Contract

## 1. Base URL and JSON conventions

The API base URL is `/api`.

Request and response bodies use `Content-Type: application/json`, except cookie-only authentication responses and logout responses.

### Successful response envelope

Endpoints that return a body use:

```json
{
  "data": {},
  "meta": {}
}
```

`meta` is omitted when it is not needed. The following are successful payload examples:

- A single resource: `"data"` contains one object.
- A collection: `"data"` contains an array.
- Pagination: collection `"meta"` contains pagination fields.
- A session or mutation: `"data"` contains the updated resource or session summary.

### Error response envelope

All errors use:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "The request contains invalid fields.",
    "details": [
      {
        "field": "email",
        "message": "Email must be a valid email address."
      }
    ]
  }
}
```

`details` may be omitted when a field-level list is not applicable.

Use these HTTP status codes:

- `200` — successful request or update
- `201` — resource created
- `204` — successful operation with no response body
- `400` — malformed request or invalid input
- `401` — missing or invalid authentication
- `403` — insufficient permission or missing/mismatched CSRF token
- `404` — invalid route or resource ID that does not exist
- `409` — duplicate unique value or invalid workflow transition/unchanged status
- `422` — invalid enum, model, or workflow validation such as an incomplete closure postmortem
- `500` — unexpected server error

An invalid MongoDB ObjectId in a path parameter or reference must return `400` with:

```json
{
  "error": {
    "code": "INVALID_ID",
    "message": "One or more IDs are invalid.",
    "details": [
      {
        "field": "id",
        "message": "id must be a valid MongoDB ObjectId."
      }
    ]
  }
}
```

## 2. Authentication, cookie, and CSRF conventions

Authentication uses a short-lived JWT stored in an HttpOnly cookie named `token`; it is inaccessible to browser JavaScript and must not be returned in JSON or stored in browser storage. The JWT cookie uses `Path=/` and `SameSite=Lax`, and sets `Secure` in production but not for local HTTP development.

The CSRF cookie is named `csrfToken` and is JavaScript-readable. It uses `Path=/` and `SameSite=Lax`, and sets `Secure` in production but not for local HTTP development.

Logout clears both cookies using their existing names, `Path=/`, `SameSite=Lax`, and the same production `Secure` setting used when each cookie was set. Each clearing response uses `Max-Age=0` and an `Expires` value in the past.

### CSRF flow

1. The React client calls `GET /api/auth/csrf`.
2. The server returns a CSRF token and sets a readable CSRF cookie.
3. The React client keeps the token in memory and sends it on every state-changing request:
   - `POST`
   - `PATCH`
   - `DELETE`
4. The request header is `X-CSRF-Token`.
5. The server compares the submitted token with the CSRF cookie or signed CSRF value and rejects missing or mismatched tokens with `403`.

Login and registration are state-changing requests and therefore also require `X-CSRF-Token` after the client obtains the CSRF token.

All browser requests must include cookies with `credentials: "include"`.

## 3. Shared resource shapes

### Public user shape

Password hashes and other sensitive fields are never included.

```json
{
  "id": "64b12a2f3c0d5f0012345001",
  "name": "Avery Engineer",
  "email": "avery@example.com",
  "role": "engineer",
  "createdAt": "2026-01-10T09:30:00.000Z",
  "updatedAt": "2026-01-10T09:30:00.000Z"
}
```

### Incident shape

This shape matches `backend/src/models/Incident.js`. References are returned as full public user objects by read and mutation responses. Assignee may be `null`.

```json
{
  "id": "64b12a2f3c0d5f0012345010",
  "title": "Public API unavailable",
  "description": "Requests to the public API are returning 503 responses.",
  "service": "Public API",
  "severity": "SEV1",
  "status": "Investigating",
  "assignee": {
    "id": "64b12a2f3c0d5f0012345001",
    "name": "Avery Engineer",
    "email": "avery@example.com",
    "role": "engineer"
  },
  "creator": {
    "id": "64b12a2f3c0d5f0012345002",
    "name": "Morgan Admin",
    "email": "morgan@example.com",
    "role": "admin"
  },
  "rootCause": "",
  "fix": "",
  "prevention": "",
  "resolvedAt": null,
  "closedAt": null,
  "createdAt": "2026-01-10T10:00:00.000Z",
  "updatedAt": "2026-01-10T10:15:00.000Z"
}
```

The model stores postmortem fields directly as `rootCause`, `fix`, and `prevention`. API responses use those same field names.

### Timeline shape

Timeline entries match `backend/src/models/IncidentEvent.js`. `actor` is the responsible user.

Comment entry:

```json
{
  "id": "64b12a2f3c0d5f0012345020",
  "type": "comment",
  "comment": "Restarted the API instances.",
  "actor": {
    "id": "64b12a2f3c0d5f0012345001",
    "name": "Avery Engineer",
    "role": "engineer"
  },
  "createdAt": "2026-01-10T10:20:00.000Z"
}
```

Status entry:

```json
{
  "id": "64b12a2f3c0d5f0012345021",
  "type": "status",
  "previousStatus": "Open",
  "newStatus": "Investigating",
  "actor": {
    "id": "64b12a2f3c0d5f0012345001",
    "name": "Avery Engineer",
    "role": "engineer"
  },
  "createdAt": "2026-01-10T10:05:00.000Z"
}
```

## 4. Pagination

List endpoints use these query parameters:

| Name | Type | Default | Rules |
|---|---|---:|---|
| `page` | integer | `1` | Minimum `1` |
| `limit` | integer | `20` | Minimum `1`, maximum `100` |

Paginated responses use:

```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 0,
    "pages": 0
  }
}
```

## 5. Authentication endpoints

### POST `/api/auth/register`

**Purpose:** Create a public engineer account.

**Authentication:** Not required.

**Required role:** None.

**CSRF:** Required.

**Request body:**

```json
{
  "name": "Avery Engineer",
  "email": "avery@example.com",
  "password": "A-strong-password"
}
```

The server must ignore or reject `role`, `passwordHash`, and other fields not in the contract. Public registration always assigns `role: "engineer"`.

**Success:** `201`

```json
{
  "data": {
    "user": {
      "id": "64b12a2f3c0d5f0012345001",
      "name": "Avery Engineer",
      "email": "avery@example.com",
      "role": "engineer",
      "createdAt": "2026-01-10T09:30:00.000Z",
      "updatedAt": "2026-01-10T09:30:00.000Z"
    }
  }
}
```

**Status and validation cases:**

- `400` — malformed JSON or missing fields
- `422` — name is outside 2–50 characters, email is invalid, or password is empty/too short
- `409` — normalized email already exists
- `403` — missing or mismatched CSRF token
- `500` — unexpected server or database error

The API never returns `password` or `passwordHash`.

### POST `/api/auth/login`

**Purpose:** Validate credentials and set the HttpOnly JWT cookie.

**Authentication:** Not required.

**Required role:** None.

**CSRF:** Required.

**Request body:**

```json
{
  "email": "avery@example.com",
  "password": "A-strong-password"
}
```

**Success:** `200`

```json
{
  "data": {
    "user": {
      "id": "64b12a2f3c0d5f0012345001",
      "name": "Avery Engineer",
      "email": "avery@example.com",
      "role": "engineer",
      "createdAt": "2026-01-10T09:30:00.000Z",
      "updatedAt": "2026-01-10T09:30:00.000Z"
    }
  }
}
```

The response sets the HttpOnly JWT cookie. Login uses a generic credential error.

**Status and validation cases:**

- `400` — malformed JSON or missing email/password
- `401` — credentials are invalid
- `403` — missing or mismatched CSRF token
- `429` — login attempts are rate-limited
- `500` — unexpected server or database error

### POST `/api/auth/logout`

**Purpose:** Clear the authenticated session.

**Authentication:** Required.

**Required role:** Any authenticated engineer or admin.

**CSRF:** Required.

**Request body:** No body.

**Success:** `204`, with no response body.

**Status and validation cases:**

- `401` — missing or invalid JWT cookie
- `403` — missing or mismatched CSRF token
- `500` — unexpected server or database error

### GET `/api/auth/me`

**Purpose:** Return the currently authenticated user and verify the session.

**Authentication:** Required.

**Required role:** Any authenticated engineer or admin.

**CSRF:** Not required.

**Request parameters:** None.

**Request body:** No body.

**Success:** `200`

```json
{
  "data": {
    "user": {
      "id": "64b12a2f3c0d5f0012345001",
      "name": "Avery Engineer",
      "email": "avery@example.com",
      "role": "engineer",
      "createdAt": "2026-01-10T09:30:00.000Z",
      "updatedAt": "2026-01-10T09:30:00.000Z"
    }
  }
}
```

**Status and validation cases:**

- `401` — missing or invalid JWT cookie
- `500` — unexpected server or database error

### GET `/api/auth/csrf`

**Purpose:** Issue a CSRF token for state-changing requests.

**Authentication:** Not required for the token endpoint; a logged-in session may call it again.

**Required role:** None.

**CSRF:** Not required.

**Request parameters:** None.

**Request body:** No body.

**Success:** `200`

```json
{
  "data": {
    "csrfToken": "generated-random-csrf-token"
  }
}
```

The response also sets a readable CSRF cookie or equivalent CSRF mechanism. The React client sends `X-CSRF-Token` and includes cookies.

**Status and validation cases:**

- `500` — unexpected server or CSRF generation error

## 6. Incident endpoints

### GET `/api/incidents`

**Purpose:** Search and filter incidents with pagination.

**Authentication:** Required.

**Required role:** Engineer or admin.

**CSRF:** Not required.

**Request query parameters:**

| Name | Example | Rules |
|---|---|---|
| `search` | `API unavailable` | Searches incident title and description; service may be included by the search implementation |
| `service` | `Public API` | Exact, trimmed service filter |
| `severity` | `SEV1` | `SEV1`, `SEV2`, `SEV3`, or `SEV4` |
| `status` | `Investigating` | `Open`, `Investigating`, `Resolved`, or `Closed` |
| `assignee` | `64b12a2f3c0d5f0012345001` | Valid engineer user ID or the documented unassigned value |
| `page` | `1` | Integer, minimum `1` |
| `limit` | `20` | Integer, `1`–`100` |
| `sort` | `-createdAt` | Allowed: `createdAt`, `-createdAt`, `updatedAt`, `-updatedAt`, `severity`, `-severity`. Sorts by `severity` or `updatedAt` use `createdAt` descending as the deterministic secondary sort. |

`assignee=unassigned` may be used for incidents with `assignee: null`. An ordinary assignee value must be a valid `User` ObjectId for an engineer.

**Request body:** No body.

**Success:** `200`

```json
{
  "data": [
    {
      "id": "64b12a2f3c0d5f0012345010",
      "title": "Public API unavailable",
      "description": "Requests to the public API are returning 503 responses.",
      "service": "Public API",
      "severity": "SEV1",
      "status": "Investigating",
      "assignee": {
        "id": "64b12a2f3c0d5f0012345001",
        "name": "Avery Engineer",
        "email": "avery@example.com",
        "role": "engineer"
      },
      "creator": {
        "id": "64b12a2f3c0d5f0012345002",
        "name": "Morgan Admin",
        "email": "morgan@example.com",
        "role": "admin"
      },
      "rootCause": "",
      "fix": "",
      "prevention": "",
      "resolvedAt": null,
      "closedAt": null,
      "createdAt": "2026-01-10T10:00:00.000Z",
      "updatedAt": "2026-01-10T10:15:00.000Z"
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "pages": 1
  }
}
```

**Status and validation cases:**

- `400` — invalid query type, invalid ObjectId, invalid sort, or invalid pagination
- `401` — not authenticated
- `422` — unsupported severity/status/service filter value
- `500` — unexpected server or database error

### POST `/api/incidents`

**Purpose:** Create a new incident.

**Authentication:** Required.

**Required role:** Engineer or admin.

**CSRF:** Required.

**Request body:**

```json
{
  "title": "Public API unavailable",
  "description": "Requests to the public API are returning 503 responses.",
  "service": "Public API",
  "severity": "SEV1",
  "assignee": "64b12a2f3c0d5f0012345001"
}
```

Rules:

- `title` is required, trimmed, and has a maximum of 200 characters.
- `description` is required, trimmed, and has a maximum of 10,000 characters.
- `service` is required, trimmed, and has a maximum of 100 characters.
- `severity` is required and must be `SEV1`, `SEV2`, `SEV3`, or `SEV4`.
- `assignee` is optional. If supplied, it must be a valid ID for an existing user with role `engineer`; `null` means unassigned.
- `status` must not be accepted by this endpoint. New incidents always start at `Open`.
- `creator` is set from the authenticated user and must not be supplied by the client.
- `rootCause`, `fix`, `prevention`, `resolvedAt`, and `closedAt` must not be set through creation.

**Success:** `201`

```json
{
  "data": {
    "id": "64b12a2f3c0d5f0012345010",
    "title": "Public API unavailable",
    "description": "Requests to the public API are returning 503 responses.",
    "service": "Public API",
    "severity": "SEV1",
    "status": "Open",
    "assignee": {
      "id": "64b12a2f3c0d5f0012345001",
      "name": "Avery Engineer",
      "email": "avery@example.com",
      "role": "engineer"
    },
    "creator": {
      "id": "64b12a2f3c0d5f0012345002",
      "name": "Morgan Admin",
      "email": "morgan@example.com",
      "role": "admin"
    },
    "rootCause": "",
    "fix": "",
    "prevention": "",
    "resolvedAt": null,
    "closedAt": null,
    "createdAt": "2026-01-10T10:00:00.000Z",
    "updatedAt": "2026-01-10T10:00:00.000Z"
  }
}
```

**Status and validation cases:**

- `400` — malformed JSON or invalid assignee ObjectId
- `401` — not authenticated
- `403` — missing/mismatched CSRF token
- `422` — missing or too-long fields, invalid severity, assignee is not an engineer, or forbidden fields are supplied
- `404` — assignee ID does not exist
- `500` — unexpected server or database error

### GET `/api/incidents/:id`

**Purpose:** Get one incident and its timeline.

**Authentication:** Required.

**Required role:** Engineer or admin.

**CSRF:** Not required.

**Request path parameters:**

- `id`: valid MongoDB ObjectId.

**Request body:** No body.

**Success:** `200`

```json
{
  "data": {
    "incident": {
      "id": "64b12a2f3c0d5f0012345010",
      "title": "Public API unavailable",
      "description": "Requests to the public API are returning 503 responses.",
      "service": "Public API",
      "severity": "SEV1",
      "status": "Investigating",
      "assignee": {
        "id": "64b12a2f3c0d5f0012345001",
        "name": "Avery Engineer",
        "email": "avery@example.com",
        "role": "engineer"
      },
      "creator": {
        "id": "64b12a2f3c0d5f0012345002",
        "name": "Morgan Admin",
        "email": "morgan@example.com",
        "role": "admin"
      },
      "rootCause": "",
      "fix": "",
      "prevention": "",
      "resolvedAt": null,
      "closedAt": null,
      "createdAt": "2026-01-10T10:00:00.000Z",
      "updatedAt": "2026-01-10T10:15:00.000Z"
    },
    "timeline": [
      {
        "id": "64b12a2f3c0d5f0012345021",
        "type": "status",
        "previousStatus": "Open",
        "newStatus": "Investigating",
        "actor": {
          "id": "64b12a2f3c0d5f0012345001",
          "name": "Avery Engineer",
          "role": "engineer"
        },
        "createdAt": "2026-01-10T10:05:00.000Z"
      }
    ]
  }
}
```

Timeline entries are ordered oldest to newest.

**Status and validation cases:**

- `400` — invalid incident ObjectId
- `401` — not authenticated
- `404` — incident not found
- `500` — unexpected server or database error

### PATCH `/api/incidents/:id`

**Purpose:** Update editable incident details.

**Authentication:** Required.

**Required role:** Engineer or admin.

**CSRF:** Required.

**Request path parameters:**

- `id`: valid MongoDB ObjectId.

**Request body:**

```json
{
  "title": "Public API outage",
  "description": "Public API requests are unavailable in all regions.",
  "service": "Public API",
  "severity": "SEV1",
  "assignee": "64b12a2f3c0d5f0012345001"
}
```

All fields are optional in a PATCH, but at least one supported field must be supplied.

Allowed fields:

- `title`
- `description`
- `service`
- `severity`
- `assignee`

Forbidden fields include `status`, `creator`, `rootCause`, `fix`, `prevention`, `resolvedAt`, and `closedAt`. Use the dedicated status and postmortem endpoints.

**Success:** `200`

```json
{
  "data": {
    "id": "64b12a2f3c0d5f0012345010",
    "title": "Public API outage",
    "description": "Public API requests are unavailable in all regions.",
    "service": "Public API",
    "severity": "SEV1",
    "status": "Investigating",
    "assignee": {
      "id": "64b12a2f3c0d5f0012345001",
      "name": "Avery Engineer",
      "email": "avery@example.com",
      "role": "engineer"
    },
    "creator": {
      "id": "64b12a2f3c0d5f0012345002",
      "name": "Morgan Admin",
      "email": "morgan@example.com",
      "role": "admin"
    },
    "rootCause": "",
    "fix": "",
    "prevention": "",
    "resolvedAt": null,
    "closedAt": null,
    "createdAt": "2026-01-10T10:00:00.000Z",
    "updatedAt": "2026-01-10T10:25:00.000Z"
  }
}
```

**Status and validation cases:**

- `400` — malformed JSON or invalid incident/assignee ObjectId
- `401` — not authenticated
- `403` — missing/mismatched CSRF token
- `404` — incident or assignee not found
- `422` — no supported fields, field length violated, invalid severity, assignee is not an engineer, or forbidden fields supplied
- `500` — unexpected server or database error

### DELETE `/api/incidents/:id`

**Purpose:** Permanently delete an incident and its timeline entries.

**Authentication:** Required.

**Required role:** Admin only.

**CSRF:** Required.

**Request path parameters:**

- `id`: valid MongoDB ObjectId.

**Request body:** No body.

**Success:** `204`, with no response body.

**Status and validation cases:**

- `400` — invalid incident ObjectId
- `401` — not authenticated
- `403` — engineer or missing/mismatched CSRF token
- `404` — incident not found
- `500` — unexpected server or database error

### PATCH `/api/incidents/:id/status`

**Purpose:** Move an incident through the allowed status workflow and add a timeline status event.

**Authentication:** Required.

**Required role:** Engineer or admin.

**CSRF:** Required.

**Request path parameters:**

- `id`: valid MongoDB ObjectId.

**Request body:**

```json
{
  "status": "Resolved"
}
```

Allowed transitions:

| Current status | Allowed next status |
|---|---|
| `Open` | `Investigating` |
| `Investigating` | `Resolved` |
| `Resolved` | `Closed` or `Investigating` |
| `Closed` | No transitions |

When resolving, set `resolvedAt` to the server time. Reopening from `Resolved` to `Investigating` clears `resolvedAt`. The transition back to `Resolved` sets a fresh `resolvedAt`.

Moving to `Closed` requires the postmortem to be saved first with `PATCH /api/incidents/:id/postmortem`. The close request contains only:

```json
{
  "status": "Closed"
}
```

Before applying the closure transition, the backend verifies that the three stored fields `rootCause`, `fix`, and `prevention` all contain non-whitespace text after trimming. The status request must not accept or supply postmortem fields.

**Success:** `200`

```json
{
  "data": {
    "incident": {
      "id": "64b12a2f3c0d5f0012345010",
      "title": "Public API outage",
      "description": "Public API requests are unavailable in all regions.",
      "service": "Public API",
      "severity": "SEV1",
      "status": "Resolved",
      "assignee": {
        "id": "64b12a2f3c0d5f0012345001",
        "name": "Avery Engineer",
        "role": "engineer"
      },
      "creator": {
        "id": "64b12a2f3c0d5f0012345002",
        "name": "Morgan Admin",
        "role": "admin"
      },
      "rootCause": "The API process exhausted available memory.",
      "fix": "Reduced the connection pool and added a health check.",
      "prevention": "Added memory alarms and a capacity test.",
      "resolvedAt": "2026-01-10T11:30:00.000Z",
      "closedAt": null,
      "createdAt": "2026-01-10T10:00:00.000Z",
      "updatedAt": "2026-01-10T11:30:00.000Z"
    },
    "timelineEvent": {
      "id": "64b12a2f3c0d5f0012345022",
      "type": "status",
      "previousStatus": "Investigating",
      "newStatus": "Resolved",
      "actor": {
        "id": "64b12a2f3c0d5f0012345001",
        "name": "Avery Engineer",
        "role": "engineer"
      },
      "createdAt": "2026-01-10T11:30:00.000Z"
    }
  }
}
```

**Status and validation cases:**

- `400` — invalid incident ObjectId or malformed JSON
- `401` — not authenticated
- `403` — insufficient permission or missing/mismatched CSRF token
- `404` — incident not found
- `409` — invalid workflow transition or requested status is unchanged
- `422` — invalid status enum or incomplete postmortem for closure
- `500` — unexpected server or database error

### POST `/api/incidents/:id/comments`

**Purpose:** Add a comment to an incident timeline.

**Authentication:** Required.

**Required role:** Engineer or admin.

**CSRF:** Required.

**Request path parameters:**

- `id`: valid MongoDB ObjectId.

**Request body:**

```json
{
  "comment": "Restarted the API instances and reduced the connection pool."
}
```

The comment is trimmed and must contain at least one non-whitespace character.

**Success:** `201`

```json
{
  "data": {
    "id": "64b12a2f3c0d5f0012345023",
    "type": "comment",
    "comment": "Restarted the API instances and reduced the connection pool.",
    "actor": {
      "id": "64b12a2f3c0d5f0012345001",
      "name": "Avery Engineer",
      "role": "engineer"
    },
    "createdAt": "2026-01-10T11:45:00.000Z"
  }
}
```

**Status and validation cases:**

- `400` — invalid incident ObjectId or malformed JSON
- `401` — not authenticated
- `403` — missing/mismatched CSRF token
- `404` — incident not found
- `422` — comment missing or whitespace-only
- `500` — unexpected server or database error

### PATCH `/api/incidents/:id/postmortem`

**Purpose:** Create or update root cause, fix, and prevention fields.

**Authentication:** Required.

**Required role:** Engineer or admin.

**CSRF:** Required.

**Request path parameters:**

- `id`: valid MongoDB ObjectId.

**Request body:**

```json
{
  "rootCause": "The API process exhausted available memory.",
  "fix": "Reduced the connection pool and added a health check.",
  "prevention": "Added memory alarms and a capacity test."
}
```

Each supplied field (`rootCause`, `fix`, and `prevention`) must be a string. Partial updates are allowed, and empty strings may be used to clear an unfinished draft. Before closing, the backend must verify all three stored fields contain non-whitespace text after trimming; a close operation returns `422` if any stored field is empty or whitespace-only.

**Success:** `200`

```json
{
  "data": {
    "id": "64b12a2f3c0d5f0012345010",
    "rootCause": "The API process exhausted available memory.",
    "fix": "Reduced the connection pool and added a health check.",
    "prevention": "Added memory alarms and a capacity test.",
    "updatedAt": "2026-01-10T12:00:00.000Z"
  }
}
```

**Status and validation cases:**

- `400` — invalid incident ObjectId or malformed JSON
- `401` — not authenticated
- `403` — missing/mismatched CSRF token
- `404` — incident not found
- `422` — no supported fields or a supplied field is not a string
- `500` — unexpected server or database error

## 7. Dashboard endpoint

### GET `/api/dashboard`

**Purpose:** Summarize active incidents by severity and show mean time to resolve.

**Authentication:** Required.

**Required role:** Engineer or admin.

**CSRF:** Not required.

**Request parameters:** None.

**Request body:** No body.

**Success:** `200`

```json
{
  "data": {
    "openBySeverity": {
      "SEV1": 2,
      "SEV2": 5,
      "SEV3": 7,
      "SEV4": 3
    },
    "mttr": {
      "value": 3.5,
      "unit": "hours"
    }
  }
}
```

Active incidents are incidents with `status: "Open"` or `status: "Investigating"`. Closed incidents are excluded. Counts include only each active incident once in its current severity.

MTTR is calculated from the incident `createdAt` time to the latest successful resolution:

```text
resolvedAt - createdAt
```

Assumptions:

- `resolvedAt` is set whenever an incident successfully moves to `Resolved`.
- Reopening from `Resolved` to `Investigating` clears `resolvedAt`.
- Resolving again sets a new `resolvedAt`, replacing the previous resolution timestamp.
- Closed incidents retain `resolvedAt`; reopening then closing may replace it again before closure.
- Incidents with no current `resolvedAt` are excluded from the MTTR average.
- MTTR is the arithmetic mean of resolved elapsed times and is reported in hours rounded to two decimal places.
- If no incident has a current `resolvedAt`, return `value: null` rather than `0`.

**Status and validation cases:**

- `401` — not authenticated
- `500` — unexpected server or database error

## 8. Existing-model consistency notes

The contract maps the proposed API to the current models with these interpretations:

- `User` uses `name`, `email`, `passwordHash`, `role`, and timestamps. Public API responses omit `passwordHash`. `password` is the plaintext registration/login request field and is never persisted.
- `Incident` uses `title`, `description`, `service`, `severity`, `status`, `assignee`, `creator`, `rootCause`, `fix`, `prevention`, `resolvedAt`, `closedAt`, and timestamps.
- `IncidentEvent` uses `incident`, `actor`, `type`, `comment`, `previousStatus`, `newStatus`, and timestamps.
- `assignee` is optional in `Incident`, so list and detail responses allow `null`.
- The current `IncidentEvent` type enums and status enums match the contract.
- The proposed API does not add IncidentEvent fields that are not present in the model.
- No existing source file is changed by this contract; implementation should later create routes, controllers, services, and middleware as separate work.
