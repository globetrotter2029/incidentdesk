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
const express = require("express");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");
const supertest = require("supertest");

const config = require("../src/config/env");
const { csrfProtection } = require("../src/middleware/csrf");
const {
  createIncidentRouter,
} = require("../src/routes/incidentRoutes");

const ENGINEER_ID = "507f1f77bcf86cd799439011";
const ADMIN_ID = "507f1f77bcf86cd799439012";
const ASSIGNEE_ID = "507f1f77bcf86cd799439013";
const CSRF_TOKEN = "a".repeat(64);

function publicUser(id, role) {
  return {
    _id: id,
    name: role === "admin" ? "Morgan Admin" : "Avery Engineer",
    email: role === "admin" ? "morgan@example.com" : "avery@example.com",
    role,
    passwordHash: "hashed-value",
    createdAt: new Date("2026-01-10T09:30:00.000Z"),
    updatedAt: new Date("2026-01-10T09:30:00.000Z"),
  };
}

function createTestApp(options = {}) {
  const creator = options.creator || publicUser(ENGINEER_ID, "engineer");
  const assignee = options.assignee;

  const UserModel = {
    async findById(id) {
      if (id === creator._id) {
        return creator;
      }
      if (id === ASSIGNEE_ID) {
        return assignee || publicUser(ASSIGNEE_ID, "engineer");
      }
      if (options.users && options.users[id]) {
        return options.users[id];
      }
      return null;
    },
  };

  const IncidentModel = {
    async create(data) {
      if (options.create) {
        return options.create(data);
      }

      return {
        _id: "507f1f77bcf86cd799439020",
        title: data.title,
        description: data.description,
        service: data.service,
        severity: data.severity,
        status: data.status,
        assignee: data.assignee,
        creator: data.creator,
        rootCause: "",
        fix: "",
        prevention: "",
        resolvedAt: null,
        closedAt: null,
        createdAt: new Date("2026-01-10T10:00:00.000Z"),
        updatedAt: new Date("2026-01-10T10:00:00.000Z"),
      };
    },
  };

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(csrfProtection);
  app.use(
    "/api/incidents",
    createIncidentRouter({
      IncidentModel,
      UserModel,
    }),
  );

  return app;
}

function authCookie(user) {
  const token = jwt.sign(
    { sub: user._id, role: user.role },
    config.jwtSecret,
    { algorithm: "HS256", expiresIn: "1h" },
  );
  return [`token=${token}`, `csrfToken=${CSRF_TOKEN}`];
}

function validIncident(overrides = {}) {
  return {
    title: "Public API unavailable",
    description: "Requests to the public API are returning 503 responses.",
    service: "Public API",
    severity: "SEV1",
    ...overrides,
  };
}

test("engineer can successfully create an incident", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const app = createTestApp({ creator });

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(validIncident())
    .expect(201);

  assert.equal(response.body.data.status, "Open");
  assert.equal(response.body.data.creator.id, ENGINEER_ID);
  assert.equal(response.body.data.assignee, null);
});

test("admin can successfully create an incident", async () => {
  const creator = publicUser(ADMIN_ID, "admin");
  const app = createTestApp({ creator });

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(validIncident())
    .expect(201);

  assert.equal(response.body.data.status, "Open");
  assert.equal(response.body.data.creator.id, ADMIN_ID);
  assert.equal(response.body.data.creator.role, "admin");
});

test("missing required incident fields return 422", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const app = createTestApp({ creator });

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({})
    .expect(422);

  assert.equal(response.body.error.code, "VALIDATION_ERROR");
  assert.ok(
    response.body.error.details.some((detail) => detail.field === "title"),
  );
  assert.ok(
    response.body.error.details.some((detail) => detail.field === "severity"),
  );
});

test("missing description produces a field-specific validation error", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const app = createTestApp({ creator });
  const incident = validIncident();
  delete incident.description;

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(incident)
    .expect(422);

  assert.equal(response.body.error.code, "VALIDATION_ERROR");
  assert.ok(
    response.body.error.details.some(
      (detail) => detail.field === "description",
    ),
  );
});

test("missing service produces a field-specific validation error", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const app = createTestApp({ creator });
  const incident = validIncident();
  delete incident.service;

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(incident)
    .expect(422);

  assert.equal(response.body.error.code, "VALIDATION_ERROR");
  assert.ok(
    response.body.error.details.some(
      (detail) => detail.field === "service",
    ),
  );
});

test("unknown incident fields are rejected", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const app = createTestApp({ creator });

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(validIncident({ unknownField: "not allowed" }))
    .expect(422);

  assert.equal(response.body.error.code, "VALIDATION_ERROR");
  assert.ok(
    response.body.error.details.some(
      (detail) => detail.field === "unknownField",
    ),
  );
});

test("forbidden postmortem and timestamp fields are rejected", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const forbiddenFields = [
    "rootCause",
    "fix",
    "prevention",
    "resolvedAt",
    "closedAt",
  ];

  for (const field of forbiddenFields) {
    const app = createTestApp({ creator });
    const response = await supertest(app)
      .post("/api/incidents")
      .set("Cookie", authCookie(creator))
      .set("X-CSRF-Token", CSRF_TOKEN)
      .send(validIncident({ [field]: "client value" }))
      .expect(422);

    assert.equal(response.body.error.code, "VALIDATION_ERROR");
    assert.ok(
      response.body.error.details.some(
        (detail) => detail.field === field,
      ),
      `Expected ${field} to be rejected`,
    );
  }
});

test("invalid severity returns 422", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const app = createTestApp({ creator });

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(validIncident({ severity: "SEV0" }))
    .expect(422);

  assert.ok(
    response.body.error.details.some((detail) => detail.field === "severity"),
  );
});

test("unauthenticated incident creation returns 401", async () => {
  const app = createTestApp();

  await supertest(app)
    .post("/api/incidents")
    .set("Cookie", `csrfToken=${CSRF_TOKEN}`)
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(validIncident())
    .expect(401);
});

test("client cannot override creator or status", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const app = createTestApp({ creator });

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(validIncident({
      creator: ADMIN_ID,
      status: "Closed",
    }))
    .expect(422);

  assert.equal(response.body.error.code, "VALIDATION_ERROR");
  assert.ok(
    response.body.error.details.some((detail) => detail.field === "creator"),
  );
  assert.ok(
    response.body.error.details.some((detail) => detail.field === "status"),
  );
});

test("valid engineer assignee is accepted", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const assignee = publicUser(ASSIGNEE_ID, "engineer");
  const app = createTestApp({ creator, assignee });

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(validIncident({ assignee: ASSIGNEE_ID }))
    .expect(201);

  assert.equal(response.body.data.assignee.id, ASSIGNEE_ID);
  assert.equal(response.body.data.assignee.role, "engineer");
});

test("nonexistent assignee returns 404", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const app = createTestApp({ creator });

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(validIncident({ assignee: "507f1f77bcf86cd799439099" }))
    .expect(404);

  assert.equal(response.body.error.code, "ASSIGNEE_NOT_FOUND");
});

test("admin cannot be used as an engineer assignee", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const app = createTestApp({
    creator,
    users: {
      "507f1f77bcf86cd799439098": publicUser(
        "507f1f77bcf86cd799439098",
        "admin",
      ),
    },
  });

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(validIncident({
      assignee: "507f1f77bcf86cd799439098",
    }))
    .expect(422);

  assert.equal(response.body.error.code, "ASSIGNEE_NOT_ENGINEER");
});

test("malformed assignee ID returns 400", async () => {
  const creator = publicUser(ENGINEER_ID, "engineer");
  const app = createTestApp({ creator });

  const response = await supertest(app)
    .post("/api/incidents")
    .set("Cookie", authCookie(creator))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send(validIncident({ assignee: "not-an-object-id" }))
    .expect(400);

  assert.equal(response.body.error.code, "INVALID_ID");
});
