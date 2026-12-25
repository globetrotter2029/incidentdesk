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
    status: "Open",
    assignee: publicUser(ASSIGNEE_ID, "engineer"),
    creator: publicUser(ADMIN_ID, "admin"),
    rootCause: "",
    fix: "",
    prevention: "",
    resolvedAt: null,
    closedAt: null,
    createdAt: new Date("2026-01-10T10:00:00.000Z"),
    updatedAt: new Date("2026-01-10T10:00:00.000Z"),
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

function createStatusApp(options = {}) {
  const currentUser =
    options.currentUser ||
    publicUser(ENGINEER_ID, "engineer");
  let storedIncident =
    options.incident === undefined ? incident() : options.incident;
  let storedTimeline =
    options.timelineEvents
      ? [...options.timelineEvents]
      : [];
  const operationLog = [];
  const sessionState = {
    startCalls: 0,
    endCalls: 0,
    callbackCalls: 0,
    updateSession: null,
    eventSession: null,
  };

  const UserModel = {
    async findById(id) {
      return id === currentUser._id
        ? currentUser
        : null;
    },
  };

  const IncidentModel = {
    findById(id) {
      const chain = {
        session(session) {
          chain.appliedSession = session;
          return chain;
        },
        async then(resolve) {
          const result =
            id === INCIDENT_ID ? storedIncident : null;
          return Promise.resolve(result).then(resolve);
        },
      };
      if (options.getIncidentError) {
        return Promise.reject(options.getIncidentError);
      }
      return chain;
    },
    findByIdAndUpdate(id, update, updateOptions) {
      const chain = {
        populate() {
          return chain;
        },
        session(session) {
          chain.appliedSession = session;
          return chain;
        },
        async then(resolve) {
          sessionState.updateSession = updateOptions.session;
          if (id !== INCIDENT_ID || !storedIncident) {
            return Promise.resolve(null).then(resolve);
          }
          if (options.updateIncidentError) {
            throw options.updateIncidentError;
          }

          const staged = {
            ...storedIncident,
            ...update.$set,
          };
          storedIncident = staged;
          return Promise.resolve(staged).then(resolve);
        },
      };
      return chain;
    },
  };

  const IncidentEventModel = {
    async create(events, createOptions) {
      sessionState.eventSession = createOptions.session;
      operationLog.push("timeline-create");
      if (options.createEventError) {
        throw options.createEventError;
      }
      const event = events[0];
      storedTimeline = [
        ...storedTimeline,
        {
          _id: "507f1f77bcf86cd799439030",
          ...event,
        },
      ];
      return [{
        _id: "507f1f77bcf86cd799439030",
        ...event,
        actor: currentUser,
      }];
    },
  };

  const session = {
    async withTransaction(callback) {
      sessionState.callbackCalls += 1;
      if (options.transactionError) {
        throw options.transactionError;
      }

      const beforeIncident = storedIncident
        ? { ...storedIncident }
        : null;
      const beforeTimeline = [...storedTimeline];
      try {
        await callback();
      } catch (error) {
        storedIncident = beforeIncident;
        storedTimeline = beforeTimeline;
        throw error;
      }
    },
    async endSession() {
      sessionState.endCalls += 1;
      if (options.endSessionError) {
        throw options.endSessionError;
      }
    },
  };

  const startSession = async function () {
    sessionState.startCalls += 1;
    if (options.startSessionError) {
      throw options.startSessionError;
    }
    return options.noTransactionSession
      ? {}
      : session;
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
    sessionState,
    getIncident: () => storedIncident,
    getTimeline: () => storedTimeline,
  };
}

test("Open to Investigating creates status timeline event", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({ currentUser: engineer });

  const response = await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Investigating" })
    .expect(200);

  assert.equal(response.body.data.incident.status, "Investigating");
  assert.equal(response.body.data.timelineEvent.previousStatus, "Open");
  assert.equal(response.body.data.timelineEvent.newStatus, "Investigating");
  assert.equal(response.body.data.timelineEvent.actor.id, ENGINEER_ID);
  assert.ok(setup.sessionState.updateSession);
  assert.ok(setup.sessionState.eventSession);
  assert.strictEqual(
    setup.sessionState.updateSession,
    setup.sessionState.eventSession,
  );
  assert.equal(setup.sessionState.endCalls, 1);
});

test("Investigating to Resolved sets resolvedAt", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({
    currentUser: engineer,
    incident: incident({ status: "Investigating" }),
  });

  const response = await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Resolved" })
    .expect(200);

  assert.equal(response.body.data.incident.status, "Resolved");
  assert.ok(response.body.data.incident.resolvedAt);
  assert.equal(response.body.data.timelineEvent.previousStatus, "Investigating");
  assert.equal(response.body.data.timelineEvent.newStatus, "Resolved");
});

test("Resolved to Investigating clears resolvedAt", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({
    currentUser: engineer,
    incident: incident({
      status: "Resolved",
      resolvedAt: new Date("2026-01-10T11:00:00.000Z"),
    }),
  });

  const response = await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Investigating" })
    .expect(200);

  assert.equal(response.body.data.incident.status, "Investigating");
  assert.equal(response.body.data.incident.resolvedAt, null);
});

test("Resolved to Closed succeeds with a complete postmortem", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({
    currentUser: engineer,
    incident: incident({
      status: "Resolved",
      resolvedAt: new Date("2026-01-10T11:00:00.000Z"),
      rootCause: "Memory exhaustion",
      fix: "Reduced connection pool",
      prevention: "Added memory alarms",
    }),
  });

  const response = await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Closed" })
    .expect(200);

  assert.equal(response.body.data.incident.status, "Closed");
  assert.ok(response.body.data.incident.closedAt);
});

test("Resolved to Closed rejects each blank postmortem field", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");

  for (const field of ["rootCause", "fix", "prevention"]) {
    const postmortem = {
      status: "Resolved",
      rootCause: "Memory exhaustion",
      fix: "Reduced connection pool",
      prevention: "Added memory alarms",
    };
    postmortem[field] = "   ";

    const setup = createStatusApp({
      currentUser: engineer,
      incident: incident(postmortem),
    });

    const response = await supertest(setup.app)
      .patch(`/api/incidents/${INCIDENT_ID}/status`)
      .set("Cookie", authCookie(engineer))
      .set("X-CSRF-Token", CSRF_TOKEN)
      .send({ status: "Closed" })
      .expect(422);

    assert.equal(response.body.error.code, "INCOMPLETE_POSTMORTEM");
    assert.ok(
      response.body.error.details.some(
        (detail) => detail.field === field,
      ),
    );
  }
});

test("invalid status value returns 422", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({ currentUser: engineer });

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Assigned" })
    .expect(422);
});

test("extra request fields are rejected", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({ currentUser: engineer });

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({
      status: "Investigating",
      rootCause: "Unexpected field",
    })
    .expect(422);

  assert.equal(setup.getIncident().status, "Open");
  assert.deepEqual(setup.getTimeline(), []);
});

test("invalid and unchanged transitions return 409", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");

  for (const [currentStatus, requestedStatus] of [
    ["Open", "Resolved"],
    ["Investigating", "Closed"],
    ["Closed", "Investigating"],
    ["Open", "Open"],
  ]) {
    const setup = createStatusApp({
      currentUser: engineer,
      incident: incident({ status: currentStatus }),
    });

    await supertest(setup.app)
      .patch(`/api/incidents/${INCIDENT_ID}/status`)
      .set("Cookie", authCookie(engineer))
      .set("X-CSRF-Token", CSRF_TOKEN)
      .send({ status: requestedStatus })
      .expect(409);
  }
});

test("malformed incident ID and missing incident return contract errors", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const malformed = createStatusApp({ currentUser: engineer });

  await supertest(malformed.app)
    .patch("/api/incidents/not-an-id/status")
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Investigating" })
    .expect(400);

  const missing = createStatusApp({
    currentUser: engineer,
    incident: null,
  });
  await supertest(missing.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Investigating" })
    .expect(404);
});

test("transaction failure rolls back status and timeline and ends session", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({
    currentUser: engineer,
    incident: incident({ status: "Open" }),
    transactionError: new Error("transaction failed"),
  });

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Investigating" })
    .expect(500);

  assert.equal(setup.getIncident().status, "Open");
  assert.deepEqual(setup.getTimeline(), []);
  assert.equal(setup.sessionState.endCalls, 1);
});

test("timeline create failure rolls back both status and timeline", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({
    currentUser: engineer,
    incident: incident({ status: "Open" }),
    createEventError: new Error("timeline write failed"),
  });

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Investigating" })
    .expect(500);

  assert.equal(setup.getIncident().status, "Open");
  assert.deepEqual(setup.getTimeline(), []);
  assert.equal(setup.sessionState.endCalls, 1);
});

test("startSession failure returns safe 500", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({
    currentUser: engineer,
    startSessionError: new Error("cannot start transaction"),
  });

  const response = await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Investigating" })
    .expect(500);

  assert.equal(response.body.error.code, "STATUS_TRANSACTION_FAILED");
  assert.equal(setup.getIncident().status, "Open");
  assert.deepEqual(setup.getTimeline(), []);
});

test("endSession failure does not return false success", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({
    currentUser: engineer,
    endSessionError: new Error("cannot end session"),
  });

  const response = await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Investigating" })
    .expect(200);

  assert.equal(response.body.data.incident.status, "Investigating");
  assert.equal(response.body.data.timelineEvent.newStatus, "Investigating");
  assert.equal(setup.getIncident().status, "Investigating");
  assert.equal(setup.getTimeline().length, 1);
  assert.equal(setup.sessionState.endCalls, 1);
});

test("no transaction session is never silently accepted", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({
    currentUser: engineer,
    noTransactionSession: true,
  });

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Investigating" })
    .expect(500);
});

test("status endpoint requires authentication, role and CSRF", async () => {
  const engineer = publicUser(ENGINEER_ID, "engineer");
  const setup = createStatusApp({ currentUser: engineer });

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", `csrfToken=${CSRF_TOKEN}`)
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ status: "Investigating" })
    .expect(401);

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/status`)
    .set("Cookie", authCookie(engineer))
    .send({ status: "Investigating" })
    .expect(403);
});
