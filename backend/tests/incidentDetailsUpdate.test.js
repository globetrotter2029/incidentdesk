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
const INCIDENT_ID = "507f1f77bcf86cd799439020";
const CSRF_TOKEN = "a".repeat(64);

function publicUser(id, role) {
  return {
    _id: id,
    name: role === "admin" ? "Morgan Admin" : "Avery Engineer",
    email: role === "admin" ? "morgan@example.com" : "avery@example.com",
    role,
  };
}

function incident(overrides = {}) {
  return {
    _id: INCIDENT_ID,
    title: "Public API unavailable",
    description: "Requests are failing.",
    service: "Public API",
    severity: "SEV1",
    status: "Investigating",
    assignee: publicUser(ASSIGNEE_ID, "engineer"),
    creator: publicUser(ADMIN_ID, "admin"),
    rootCause: "",
    fix: "",
    prevention: "",
    resolvedAt: null,
    closedAt: null,
    createdAt: new Date("2026-01-10T10:00:00.000Z"),
    updatedAt: new Date("2026-01-10T10:15:00.000Z"),
    ...overrides,
  };
}

function authCookie(user) {
  const token = jwt.sign(
    { sub: user._id, role: user.role },
    config.jwtSecret,
    { algorithm: "HS256", expiresIn: "1h" },
  );
  return [`token=${token}`, `csrfToken=${CSRF_TOKEN}`];
}

function createTestApp(options = {}) {
  const currentUser =
    options.currentUser ||
    publicUser(ENGINEER_ID, "engineer");
  const assignee =
    options.assignee ||
    publicUser(ASSIGNEE_ID, "engineer");
  const operationLog = [];
  const transactionState = {
    started: false,
    committed: false,
    aborted: false,
    endSessionCalls: 0,
  };
  let stagedTimelineDelete = false;
  let stagedIncidentDelete = false;

  const UserModel = {
    async findById(id) {
      if (id === currentUser._id) {
        return currentUser;
      }
      if (id === ASSIGNEE_ID) {
        return assignee;
      }
      if (options.users && options.users[id]) {
        return options.users[id];
      }
      return null;
    },
  };

  let storedIncident =
    options.incident === undefined ? incident() : options.incident;

  const IncidentModel = {
    async findById(id) {
      if (options.getIncidentError) {
        throw options.getIncidentError;
      }
      return id === INCIDENT_ID ? storedIncident : null;
    },
    findByIdAndUpdate(id, update) {
      if (options.updateIncidentError) {
        return Promise.reject(options.updateIncidentError);
      }
      const chain = {
        populate() {
          return chain;
        },
        then(resolve) {
          if (id !== INCIDENT_ID) {
            return Promise.resolve(null).then(resolve);
          }
          if (storedIncident) {
            storedIncident = {
              ...storedIncident,
              ...update.$set,
              updatedAt: new Date("2026-01-10T10:30:00.000Z"),
            };
          }
          return Promise.resolve(storedIncident).then(resolve);
        },
      };
      return chain;
    },
    async findByIdAndDelete(id) {
      operationLog.push("incident-delete");
      if (options.deleteIncidentError) {
        throw options.deleteIncidentError;
      }
      if (id !== INCIDENT_ID || !storedIncident) {
        return null;
      }
      stagedIncidentDelete = true;
      return incident();
    },
  };

  const timelineEvents =
    options.timelineEvents === undefined
      ? [
          {
            _id: "507f1f77bcf86cd799439030",
            incident: INCIDENT_ID,
            actor: publicUser(ENGINEER_ID, "engineer"),
            type: "status",
            previousStatus: "Open",
            newStatus: "Investigating",
            createdAt: new Date("2026-01-10T10:05:00.000Z"),
          },
        ]
      : options.timelineEvents;

  const IncidentEventModel = {
    find(filter) {
      const chain = {
        populate() {
          return chain;
        },
        sort(sort) {
          chain.appliedSort = sort;
          return chain;
        },
        then(resolve) {
          if (filter.incident !== INCIDENT_ID) {
            return Promise.resolve([]).then(resolve);
          }
          const sorted = [...timelineEvents].sort(
            (left, right) =>
              left.createdAt - right.createdAt ||
              String(left._id).localeCompare(String(right._id)),
          );
          return Promise.resolve(sorted).then(resolve);
        },
      };
      return chain;
    },
    async deleteMany(filter) {
      operationLog.push("timeline-delete");
      if (options.deleteTimelineError) {
        throw options.deleteTimelineError;
      }
      stagedTimelineDelete = true;
      return { acknowledged: true, deletedCount: timelineEvents.length };
    },
  };

  const startSession = async function () {
    return {
      async withTransaction(callback) {
        transactionState.started = true;
        try {
          await callback();
          transactionState.committed = true;

          if (stagedTimelineDelete) {
            transactionState.timelineDeleted = true;
          }
          if (stagedIncidentDelete) {
            transactionState.incidentDeleted = true;
            storedIncident = null;
          }
        } catch (error) {
          transactionState.aborted = true;
          stagedTimelineDelete = false;
          stagedIncidentDelete = false;
          throw error;
        }
      },
      async endSession() {
        transactionState.ended = true;
        transactionState.endSessionCalls += 1;
        if (options.endSessionError) {
          throw options.endSessionError;
        }
      },
    };
  };

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    "/api/incidents",
    createIncidentRouter({
      IncidentModel,
      IncidentEventModel,
      UserModel,
      startSession,
    }),
  );

  return {
    app,
    operationLog,
    transactionState,
    getStoredIncident: () => storedIncident,
  };
}

test("GET incident retrieves incident and oldest-to-newest timeline", async () => {
  const currentUser = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({
    currentUser,
    timelineEvents: [
      {
        _id: "507f1f77bcf86cd799439032",
        incident: INCIDENT_ID,
        actor: publicUser(ENGINEER_ID, "engineer"),
        type: "status",
        previousStatus: "Investigating",
        newStatus: "Resolved",
        createdAt: new Date("2026-01-10T11:00:00.000Z"),
      },
      {
        _id: "507f1f77bcf86cd799439031",
        incident: INCIDENT_ID,
        actor: publicUser(ENGINEER_ID, "engineer"),
        type: "comment",
        comment: "Investigating the API.",
        createdAt: new Date("2026-01-10T10:30:00.000Z"),
      },
    ],
  });

  const response = await supertest(setup.app)
    .get(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(currentUser))
    .expect(200);

  assert.equal(response.body.data.incident.id, INCIDENT_ID);
  assert.equal(response.body.data.timeline.length, 2);
  assert.equal(
    response.body.data.timeline[0].comment,
    "Investigating the API.",
  );
  assert.equal(
    response.body.data.timeline[1].newStatus,
    "Resolved",
  );
});

test("GET incident with no timeline events returns an empty timeline", async () => {
  const currentUser = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({
    currentUser,
    timelineEvents: [],
  });

  const response = await supertest(setup.app)
    .get(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(currentUser))
    .expect(200);

  assert.deepEqual(response.body.data.timeline, []);
});

test("GET malformed incident ID returns 400", async () => {
  const currentUser = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({ currentUser });

  const response = await supertest(setup.app)
    .get("/api/incidents/not-an-object-id")
    .set("Cookie", authCookie(currentUser))
    .expect(400);

  assert.equal(response.body.error.code, "INVALID_ID");
});

test("GET nonexistent incident returns 404", async () => {
  const currentUser = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({
    currentUser,
    incident: null,
  });

  await supertest(setup.app)
    .get(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(currentUser))
    .expect(404);
});

test("PATCH updates only supplied editable fields", async () => {
  const currentUser = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({ currentUser });

  const response = await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(currentUser))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({
      title: "  Updated title  ",
      description: "  Updated description  ",
    })
    .expect(200);

  assert.equal(response.body.data.title, "Updated title");
  assert.equal(response.body.data.description, "Updated description");
  assert.equal(response.body.data.service, "Public API");
  assert.equal(response.body.data.status, "Investigating");
});

test("PATCH rejects server-controlled fields and unknown fields", async () => {
  const currentUser = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({ currentUser });

  for (const body of [
    { status: "Closed" },
    { creator: ADMIN_ID },
    { rootCause: "new cause" },
    { resolvedAt: "2026-01-10T12:00:00.000Z" },
    { unknownField: "value" },
  ]) {
    const response = await supertest(setup.app)
      .patch(`/api/incidents/${INCIDENT_ID}`)
      .set("Cookie", authCookie(currentUser))
      .set("X-CSRF-Token", CSRF_TOKEN)
      .send(body)
      .expect(422);

    assert.equal(response.body.error.code, "VALIDATION_ERROR");
  }
});

test("PATCH rejects empty or invalid supplied values", async () => {
  const currentUser = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({ currentUser });

  for (const body of [
    { title: "   " },
    { description: "" },
    { service: 42 },
    { severity: "SEV0" },
  ]) {
    await supertest(setup.app)
      .patch(`/api/incidents/${INCIDENT_ID}`)
      .set("Cookie", authCookie(currentUser))
      .set("X-CSRF-Token", CSRF_TOKEN)
      .send(body)
      .expect(422);
  }
});

test("PATCH accepts valid assignee and unassigns with null", async () => {
  const currentUser = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({ currentUser });

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(currentUser))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ assignee: ASSIGNEE_ID })
    .expect(200);

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(currentUser))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ assignee: null })
    .expect(200);
});

test("PATCH rejects malformed, nonexistent, and admin assignees", async () => {
  const currentUser = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({
    currentUser,
    users: {
      "507f1f77bcf86cd799439098":
        publicUser("507f1f77bcf86cd799439098", "admin"),
    },
  });

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(currentUser))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ assignee: "bad-id" })
    .expect(400);

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(currentUser))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ assignee: "507f1f77bcf86cd799439099" })
    .expect(404);

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(currentUser))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ assignee: "507f1f77bcf86cd799439098" })
    .expect(422);
});

test("PATCH malformed and nonexistent incident IDs return contract errors", async () => {
  const currentUser = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({
    currentUser,
    incident: null,
  });

  await supertest(setup.app)
    .patch("/api/incidents/not-an-id")
    .set("Cookie", authCookie(currentUser))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ title: "Updated" })
    .expect(400);

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(currentUser))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ title: "Updated" })
    .expect(404);
});

test("admin can delete incident after deleting timeline events", async () => {
  const admin = publicUser(ADMIN_ID, "admin");
  const setup = createTestApp({ currentUser: admin });

  const response = await supertest(setup.app)
    .delete(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(admin))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .expect(204);

  assert.equal(response.text, "");
  assert.deepEqual(setup.operationLog, [
    "timeline-delete",
    "incident-delete",
  ]);
  assert.equal(setup.transactionState.committed, true);
  assert.equal(setup.transactionState.aborted, false);
  assert.equal(setup.transactionState.incidentDeleted, true);
  assert.equal(setup.transactionState.timelineDeleted, true);
  assert.equal(setup.getStoredIncident(), null);
  assert.equal(setup.transactionState.endSessionCalls, 1);
});

test("successful deletion remains successful if session cleanup fails", async () => {
  const admin = publicUser(ADMIN_ID, "admin");
  const setup = createTestApp({
    currentUser: admin,
    endSessionError: new Error("session cleanup failed"),
  });
  const originalConsoleError = console.error;
  const loggedErrors = [];
  console.error = (...args) => loggedErrors.push(args);

  let response;
  try {
    response = await supertest(setup.app)
      .delete(`/api/incidents/${INCIDENT_ID}`)
      .set("Cookie", authCookie(admin))
      .set("X-CSRF-Token", CSRF_TOKEN)
      .expect(204);
  } finally {
    console.error = originalConsoleError;
  }

  assert.equal(response.text, "");
  assert.equal(setup.transactionState.committed, true);
  assert.equal(setup.transactionState.incidentDeleted, true);
  assert.equal(setup.transactionState.timelineDeleted, true);
  assert.equal(setup.transactionState.endSessionCalls, 1);
  assert.equal(setup.getStoredIncident(), null);
  assert.equal(loggedErrors.length, 1);
  assert.match(loggedErrors[0][0], /incident deletion transaction/);
});

test("engineer cannot delete an incident", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createTestApp({ currentUser: engineer });

  await supertest(setup.app)
    .delete(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .expect(403);
});

test("delete rejects malformed and nonexistent incidents", async () => {
  const admin = publicUser(ADMIN_ID, "admin");

  const malformed = createTestApp({ currentUser: admin });
  await supertest(malformed.app)
    .delete("/api/incidents/not-an-id")
    .set("Cookie", authCookie(admin))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .expect(400);

  const missing = createTestApp({
    currentUser: admin,
    incident: null,
  });
  await supertest(missing.app)
    .delete(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(admin))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .expect(404);
});

test("timeline or incident delete database failures rollback and remain inconsistent-safe", async () => {
  const admin = publicUser(ADMIN_ID, "admin");

  const timelineFailure = createTestApp({
    currentUser: admin,
    deleteTimelineError: new Error("database unavailable"),
  });
  await supertest(timelineFailure.app)
    .delete(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(admin))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .expect(500);
  assert.equal(timelineFailure.transactionState.aborted, true);
  assert.equal(timelineFailure.transactionState.committed, false);
  assert.equal(timelineFailure.transactionState.incidentDeleted, undefined);
  assert.notEqual(timelineFailure.getStoredIncident(), null);

  const incidentFailure = createTestApp({
    currentUser: admin,
    deleteIncidentError: new Error("database unavailable"),
  });
  await supertest(incidentFailure.app)
    .delete(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(admin))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .expect(500);
  assert.equal(incidentFailure.transactionState.aborted, true);
  assert.equal(incidentFailure.transactionState.committed, false);
  assert.equal(incidentFailure.transactionState.timelineDeleted, undefined);
  assert.notEqual(incidentFailure.getStoredIncident(), null);
});
