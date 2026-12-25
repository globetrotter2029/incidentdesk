const crypto = require("node:crypto");

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const CSRF_TOKEN_PATTERN = /^[a-fA-F0-9]{64}$/;

function csrfCookieOptions(config) {
  return {
    httpOnly: false,
    sameSite: "lax",
    secure: config.cookieSecure,
    path: "/",
  };
}

function csrfError(res, code, message) {
  return res.status(403).json({
    error: {
      code,
      message,
    },
  });
}

function createCsrfToken() {
  return crypto.randomBytes(32).toString("hex");
}

function csrfProtection(req, res, next) {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    return next();
  }

  const cookieToken = req.cookies?.csrfToken;
  const headerToken = req.get("X-CSRF-Token");

  if (typeof cookieToken !== "string" || cookieToken.length === 0) {
    return csrfError(
      res,
      "CSRF_COOKIE_MISSING",
      "CSRF cookie is missing.",
    );
  }

  if (typeof headerToken !== "string" || headerToken.length === 0) {
    return csrfError(
      res,
      "CSRF_TOKEN_MISSING",
      "X-CSRF-Token header is missing.",
    );
  }

  if (!CSRF_TOKEN_PATTERN.test(cookieToken)) {
    return csrfError(
      res,
      "CSRF_COOKIE_INVALID",
      "CSRF cookie is invalid.",
    );
  }

  if (!CSRF_TOKEN_PATTERN.test(headerToken)) {
    return csrfError(
      res,
      "CSRF_TOKEN_INVALID",
      "X-CSRF-Token header is invalid.",
    );
  }

  if (cookieToken.length !== headerToken.length) {
    return csrfError(
      res,
      "CSRF_TOKEN_MISMATCH",
      "CSRF token is invalid.",
    );
  }

  const cookieBuffer = Buffer.from(cookieToken, "utf8");
  const headerBuffer = Buffer.from(headerToken, "utf8");

  if (!crypto.timingSafeEqual(cookieBuffer, headerBuffer)) {
    return csrfError(
      res,
      "CSRF_TOKEN_MISMATCH",
      "CSRF token is invalid.",
    );
  }

  return next();
}

module.exports = {
  csrfProtection,
  csrfCookieOptions,
  createCsrfToken,
};
