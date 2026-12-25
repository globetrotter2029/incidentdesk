const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000"
).replace(/\/+$/, "");

const STATE_CHANGING_METHODS = new Set(["POST", "PATCH", "DELETE"]);
const CSRF_ERROR_CODES = new Set([
  "CSRF_COOKIE_MISSING",
  "CSRF_TOKEN_MISSING",
  "CSRF_COOKIE_INVALID",
  "CSRF_TOKEN_INVALID",
  "CSRF_TOKEN_MISMATCH",
]);

let csrfToken = null;

export class ApiError extends Error {
  constructor(message, { status = 0, code = "API_ERROR", details = [] } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = Array.isArray(details) ? details : [];
  }
}

async function parseResponse(response) {
  if (response.status === 204) {
    return null;
  }

  let payload;

  try {
    payload = await response.json();
  } catch {
    throw new ApiError("The server returned an unreadable response.", {
      status: response.status,
      code: "INVALID_RESPONSE",
    });
  }

  if (!response.ok) {
    const error = payload?.error;
    throw new ApiError(
      typeof error?.message === "string"
        ? error.message
        : "The request could not be completed.",
      {
        status: response.status,
        code: typeof error?.code === "string" ? error.code : "API_ERROR",
        details: error?.details,
      },
    );
  }

  if (!payload || typeof payload !== "object" || !("data" in payload)) {
    throw new ApiError("The server returned an unexpected response.", {
      status: response.status,
      code: "INVALID_RESPONSE",
    });
  }

  return payload;
}

async function fetchResponse(path, options) {
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      credentials: "include",
    });
  } catch {
    throw new ApiError(
      "Unable to reach IncidentDesk. Check your connection and try again.",
      { code: "NETWORK_ERROR" },
    );
  }
}

async function requestCsrfToken() {
  const response = await fetchResponse("/api/auth/csrf", {
    method: "GET",
  });
  const envelope = await parseResponse(response);
  const token = envelope?.data?.csrfToken;

  if (typeof token !== "string" || token.length === 0) {
    throw new ApiError("The server did not provide a CSRF token.", {
      status: response.status,
      code: "INVALID_RESPONSE",
    });
  }

  csrfToken = token;
}

export async function initializeCsrf() {
  await requestCsrfToken();
}

export async function apiRequest(path, { method = "GET", ...options } = {}) {
  const normalizedMethod = method.toUpperCase();
  const requiresCsrf = STATE_CHANGING_METHODS.has(normalizedMethod);

  if (requiresCsrf && !csrfToken) {
    await requestCsrfToken();
  }

  const headers = new Headers(options.headers);
  if (options.body !== undefined && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (requiresCsrf) {
    headers.set("X-CSRF-Token", csrfToken);
  }

  const fetchOptions = { ...options, method: normalizedMethod, headers };
  let response = await fetchResponse(path, fetchOptions);

  if (requiresCsrf) {
    try {
      return await parseResponse(response);
    } catch (error) {
      if (!(error instanceof ApiError) || !CSRF_ERROR_CODES.has(error.code)) {
        throw error;
      }

      await requestCsrfToken();
      headers.set("X-CSRF-Token", csrfToken);
      response = await fetchResponse(path, fetchOptions);
    }
  }

  return parseResponse(response);
}

export const authApi = {
  getCurrentUser() {
    return apiRequest("/api/auth/me");
  },
  login(credentials) {
    return apiRequest("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(credentials),
    });
  },
  register(registration) {
    return apiRequest("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(registration),
    });
  },
  logout() {
    return apiRequest("/api/auth/logout", { method: "POST" });
  },
};

function buildQueryString(parameters) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(parameters)) {
    if (value !== undefined && value !== null && value !== "") {
      query.set(key, String(value));
    }
  }
  const serialized = query.toString();
  return serialized ? `?${serialized}` : "";
}

export const dashboardApi = {
  getSummary() {
    return apiRequest("/api/dashboard");
  },
};

export const incidentApi = {
  list(parameters = {}) {
    return apiRequest(`/api/incidents${buildQueryString(parameters)}`);
  },
  get(id) {
    return apiRequest(`/api/incidents/${encodeURIComponent(id)}`);
  },
  create(incident) {
    return apiRequest("/api/incidents", {
      method: "POST",
      body: JSON.stringify(incident),
    });
  },
  update(id, updates) {
    return apiRequest(`/api/incidents/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(updates),
    });
  },
  changeStatus(id, status) {
    return apiRequest(`/api/incidents/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
  },
  addComment(id, comment) {
    return apiRequest(`/api/incidents/${encodeURIComponent(id)}/comments`, {
      method: "POST",
      body: JSON.stringify({ comment }),
    });
  },
  updatePostmortem(id, postmortem) {
    return apiRequest(`/api/incidents/${encodeURIComponent(id)}/postmortem`, {
      method: "PATCH",
      body: JSON.stringify(postmortem),
    });
  },
  delete(id) {
    return apiRequest(`/api/incidents/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
  },
};
