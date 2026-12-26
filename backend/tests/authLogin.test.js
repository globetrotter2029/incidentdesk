process.env.MONGODB_URI =
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/incidentdesk-test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-secret-long-enough-for-jwt-signing-123";
process.env.JWT_EXPIRES_IN =
  process.env.JWT_EXPIRES_IN || "1h";
process.env.CLIENT_URL =
  process.env.CLIENT_URL || "http://localhost:5173";
process.env.NODE_ENV = "test";
process.env.COOKIE_SECURE = "false";

const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const supertest = require("supertest");
const express = require("express");

const app = require("../src/app");
const User = require("../src/models/User");
const config = require("../src/config/env");
const authRoutes = require("../src/routes/authRoutes");

const originalFindOne = User.findOne;
const originalFindById = User.findById;
const originalCreate = User.create;

function publicUser(overrides = {}) {
  return {
    _id: "507f1f77bcf86cd799439011",
    name: "Avery Engineer",
    email: "avery@example.com",
    role: "engineer",
    passwordHash: "$2b$12$placeholder",
    createdAt: new Date("2026-01-10T09:30:00.000Z"),
    updatedAt: new Date("2026-01-10T09:30:00.000Z"),
    ...overrides,
  };
}

function mockFindOneWithSelectedHash(user) {
  User.findOne = function () {
    if (!user) {
      return Promise.resolve(null);
    }

    return {
      select: async function () {
        return user;
      },
    };
  };
}

const csrfToken = "a".repeat(64);

function csrfCookie() {
  return `csrfToken=${csrfToken}`;
}

test("CSRF endpoint returns a token and sets the readable cookie", async () => {
  const response = await supertest(app)
    .get("/api/auth/csrf")
    .expect(200);

  assert.equal(typeof response.body.data.csrfToken, "string");
  assert.ok(response.body.data.csrfToken.length >= 32);
  assert.match(response.headers["set-cookie"][0], /csrfToken=/);
  assert.match(response.headers["set-cookie"][0], /SameSite=Lax/);
  assert.match(response.headers["set-cookie"][0], /Path=\//);
  assert.doesNotMatch(response.headers["set-cookie"][0], /HttpOnly/i);
});

test("CSRF middleware accepts matching cookie and header", async () => {
  const isolatedApp = express();
  isolatedApp.use(express.json());
  isolatedApp.use(require("cookie-parser")());
  isolatedApp.use(require("../src/middleware/csrf").csrfProtection);
  isolatedApp.post("/protected", (req, res) => res.status(200).json({ ok: true }));

  await supertest(isolatedApp)
    .post("/protected")
    .set("Cookie", csrfCookie())
    .set("X-CSRF-Token", csrfToken)
    .expect(200);
});

test("CSRF middleware rejects a missing cookie", async () => {
  const isolatedApp = express();
  isolatedApp.use(express.json());
  isolatedApp.use(require("cookie-parser")());
  isolatedApp.use(require("../src/middleware/csrf").csrfProtection);
  isolatedApp.post("/protected", (req, res) => res.status(200).json({ ok: true }));

  const response = await supertest(isolatedApp)
    .post("/protected")
    .set("X-CSRF-Token", csrfToken)
    .expect(403);

  assert.equal(response.body.error.code, "CSRF_COOKIE_MISSING");
});

test("CSRF middleware rejects a missing header", async () => {
  const isolatedApp = express();
  isolatedApp.use(express.json());
  isolatedApp.use(require("cookie-parser")());
  isolatedApp.use(require("../src/middleware/csrf").csrfProtection);
  isolatedApp.post("/protected", (req, res) => res.status(200).json({ ok: true }));

  const response = await supertest(isolatedApp)
    .post("/protected")
    .set("Cookie", csrfCookie())
    .expect(403);

  assert.equal(response.body.error.code, "CSRF_TOKEN_MISSING");
});

test("CSRF middleware rejects mismatched values", async () => {
  const isolatedApp = express();
  isolatedApp.use(express.json());
  isolatedApp.use(require("cookie-parser")());
  isolatedApp.use(require("../src/middleware/csrf").csrfProtection);
  isolatedApp.post("/protected", (req, res) => res.status(200).json({ ok: true }));

  const response = await supertest(isolatedApp)
    .post("/protected")
    .set("Cookie", csrfCookie())
    .set("X-CSRF-Token", "b".repeat(64))
    .expect(403);

  assert.equal(response.body.error.code, "CSRF_TOKEN_MISMATCH");
});

test("CSRF middleware rejects a malformed cookie", async () => {
  const isolatedApp = express();
  isolatedApp.use(express.json());
  isolatedApp.use(require("cookie-parser")());
  isolatedApp.use(require("../src/middleware/csrf").csrfProtection);
  isolatedApp.post("/protected", (req, res) => res.status(200).json({ ok: true }));

  const response = await supertest(isolatedApp)
    .post("/protected")
    .set("Cookie", "csrfToken=not-valid-hex")
    .set("X-CSRF-Token", csrfToken)
    .expect(403);

  assert.equal(response.body.error.code, "CSRF_COOKIE_INVALID");
});

test("CSRF middleware rejects a malformed header", async () => {
  const isolatedApp = express();
  isolatedApp.use(express.json());
  isolatedApp.use(require("cookie-parser")());
  isolatedApp.use(require("../src/middleware/csrf").csrfProtection);
  isolatedApp.post("/protected", (req, res) => res.status(200).json({ ok: true }));

  const response = await supertest(isolatedApp)
    .post("/protected")
    .set("Cookie", csrfCookie())
    .set("X-CSRF-Token", "g".repeat(64))
    .expect(403);

  assert.equal(response.body.error.code, "CSRF_TOKEN_INVALID");
});

test("CSRF middleware does not block safe methods", async () => {
  const isolatedApp = express();
  isolatedApp.use(require("../src/middleware/csrf").csrfProtection);
  isolatedApp.get("/safe", (req, res) => res.status(200).json({ ok: true }));

  await supertest(isolatedApp)
    .get("/safe")
    .expect(200);
});

test("registration, login, and logout require CSRF protection", async () => {
  await supertest(app)
    .post("/api/auth/register")
    .send({
      name: "Avery Engineer",
      email: "avery@example.com",
      password: "Password123!",
    })
    .expect(403);

  await supertest(app)
    .post("/api/auth/login")
    .send({
      email: "avery@example.com",
      password: "Password123!",
    })
    .expect(403);

  await supertest(app)
    .post("/api/auth/logout")
    .expect(403);
});

test("successful login creates an HttpOnly JWT cookie", async () => {
  const passwordHash = await bcrypt.hash("Password123!", 12);
  mockFindOneWithSelectedHash(
    publicUser({
      passwordHash,
    }),
  );

  const response = await supertest(app)
    .post("/api/auth/login")
    .set("Cookie", csrfCookie())
    .set("X-CSRF-Token", csrfToken)
    .send({
      email: "  AVERY@EXAMPLE.COM ",
      password: "Password123!",
    })
    .expect(200);

  assert.equal(response.body.data.user.email, "avery@example.com");
  assert.equal("passwordHash" in response.body.data.user, false);
  assert.equal("password" in response.body.data.user, false);
  assert.match(response.headers["set-cookie"][0], /token=/);
  assert.match(response.headers["set-cookie"][0], /HttpOnly/);
  assert.match(response.headers["set-cookie"][0], /SameSite=Lax/);
  assert.match(response.headers["set-cookie"][0], /Path=\//);
});

test("unknown email and incorrect password return the same generic error", async () => {
  mockFindOneWithSelectedHash(null);

  const unknownResponse = await supertest(app)
    .post("/api/auth/login")
    .set("Cookie", csrfCookie())
    .set("X-CSRF-Token", csrfToken)
    .send({
      email: "unknown@example.com",
      password: "Password123!",
    })
    .expect(401);

  const passwordHash = await bcrypt.hash("CorrectPassword123!", 12);
  mockFindOneWithSelectedHash(publicUser({ passwordHash }));

  const incorrectResponse = await supertest(app)
    .post("/api/auth/login")
    .set("Cookie", csrfCookie())
    .set("X-CSRF-Token", csrfToken)
    .send({
      email: "avery@example.com",
      password: "WrongPassword123!",
    })
    .expect(401);

  assert.deepEqual(unknownResponse.body, incorrectResponse.body);
  assert.equal(unknownResponse.body.error.code, "INVALID_CREDENTIALS");
});

test("missing authentication cookie returns 401", async () => {
  const response = await supertest(app)
    .get("/api/auth/me")
    .expect(401);

  assert.equal(response.body.error.code, "UNAUTHENTICATED");
});

test("invalid JWT returns 401", async () => {
  const response = await supertest(app)
    .get("/api/auth/me")
    .set("Cookie", "token=invalid-token")
    .expect(401);

  assert.equal(response.body.error.code, "UNAUTHENTICATED");
});

test("JWT with a missing subject returns 401", async () => {
  const token = jwt.sign(
    { role: "engineer" },
    config.jwtSecret,
    { algorithm: "HS256", expiresIn: "1h" },
  );

  const response = await supertest(app)
    .get("/api/auth/me")
    .set("Cookie", `token=${token}`)
    .expect(401);

  assert.equal(response.body.error.code, "UNAUTHENTICATED");
});

test("JWT with a malformed subject returns 401", async () => {
  const token = jwt.sign(
    { sub: "not-an-object-id", role: "engineer" },
    config.jwtSecret,
    { algorithm: "HS256", expiresIn: "1h" },
  );

  const response = await supertest(app)
    .get("/api/auth/me")
    .set("Cookie", `token=${token}`)
    .expect(401);

  assert.equal(response.body.error.code, "UNAUTHENTICATED");
});

test("expired JWT returns 401", async () => {
  const expiredToken = jwt.sign(
    { sub: "507f1f77bcf86cd799439011", role: "engineer" },
    config.jwtSecret,
    { expiresIn: "-1s" },
  );

  const response = await supertest(app)
    .get("/api/auth/me")
    .set("Cookie", `token=${expiredToken}`)
    .expect(401);

  assert.equal(response.body.error.code, "UNAUTHENTICATED");
});

test("current-user endpoint authenticates and returns public user", async () => {
  const token = jwt.sign(
    { sub: "507f1f77bcf86cd799439011", role: "engineer" },
    config.jwtSecret,
    { expiresIn: "1h" },
  );

  User.findById = async function () {
    return publicUser();
  };

  const response = await supertest(app)
    .get("/api/auth/me")
    .set("Cookie", `token=${token}`)
    .expect(200);

  assert.equal(response.body.data.user.id, "507f1f77bcf86cd799439011");
  assert.equal("passwordHash" in response.body.data.user, false);
});

test("logout requires authentication and clears the JWT cookie", async () => {
  const token = jwt.sign(
    { sub: "507f1f77bcf86cd799439011", role: "engineer" },
    config.jwtSecret,
    { expiresIn: "1h" },
  );

  User.findById = async function () {
    return publicUser();
  };

  const response = await supertest(app)
    .post("/api/auth/logout")
    .set("Cookie", [`token=${token}`, csrfCookie()])
    .set("X-CSRF-Token", csrfToken)
    .expect(204);

  assert.equal(response.text, "");
  assert.match(response.headers["set-cookie"][0], /token=/);
  assert.match(response.headers["set-cookie"][0], /Path=\//);
  assert.match(response.headers["set-cookie"][0], /SameSite=Lax/);
  assert.match(response.headers["set-cookie"][0], /Expires=/);
  assert.match(response.headers["set-cookie"][0], /Max-Age=0/i);
  assert.ok(
    response.headers["set-cookie"].some((header) =>
      header.includes("csrfToken="),
    ),
  );
});

test("CORS allows the configured origin", async () => {
  const response = await supertest(app)
    .get("/api/auth/me")
    .set("Origin", config.clientUrl)
    .expect(401);

  assert.equal(
    response.headers["access-control-allow-origin"],
    config.clientUrl,
  );
  assert.equal(response.headers["access-control-allow-credentials"], "true");
});

test("CORS rejects an unapproved origin", async () => {
  await supertest(app)
    .get("/api/auth/me")
    .set("Origin", "http://unapproved.example.com")
    .expect(403);
});

test("login rate limit returns 429 after repeated attempts", async () => {
  const isolatedApp = express();
  isolatedApp.use(express.json());
  isolatedApp.post(
    "/login",
    authRoutes.createLoginRateLimiter({
      windowMs: 60 * 1000,
      limit: 2,
    }),
    (req, res) => res.status(401).json({
      error: {
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
      },
    }),
  );

  await supertest(isolatedApp)
    .post("/login")
    .send({
      email: "unknown@example.com",
      password: "Password123!",
    })
    .expect(401);

  await supertest(isolatedApp)
    .post("/login")
    .send({
      email: "unknown@example.com",
      password: "Password123!",
    })
    .expect(401);

  const response = await supertest(isolatedApp)
    .post("/login")
      .send({
        email: "unknown@example.com",
        password: "Password123!",
      })
    .expect(429);

  assert.equal(response.body.error.code, "RATE_LIMITED");
});

test("registration endpoint still creates an engineer", async () => {
  User.findOne = async function () {
    return null;
  };
  User.create = async function (data) {
    return publicUser({
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      role: data.role,
    });
  };

  const response = await supertest(app)
    .post("/api/auth/register")
    .set("Cookie", csrfCookie())
    .set("X-CSRF-Token", csrfToken)
    .send({
      name: "Avery Engineer",
      email: "  AVERY@EXAMPLE.COM ",
      password: "Password123!",
      role: "admin",
    })
    .expect(201);

  assert.equal(response.body.data.user.email, "avery@example.com");
  assert.equal(response.body.data.user.role, "engineer");
  assert.equal("passwordHash" in response.body.data.user, false);
});

test.after(() => {
  User.findOne = originalFindOne;
  User.findById = originalFindById;
  User.create = originalCreate;
});
