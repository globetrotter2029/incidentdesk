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
const { createIncidentRouter } = require("../src/routes/incidentRoutes");
const app = require("../src/app");

const ENGINEER_ID = "507f1f77bcf86cd799439011";
const ADMIN_ID = "507f1f77bcf86cd799439012";
const INCIDENT_ID = "507f1f77bcf86cd799439020";
const STATUS_EVENT_ID = "507f1f77bcf86cd799439030";
const COMMENT_EVENT_ID = "507f1f77bcf86cd799439031";
const CSRF_TOKEN = "a".repeat(64);

function publicUser(id = ENGINEER_ID, role = "engineer") {
  return {
    _id: id,
    name: role === "admin" ? "Morgan Admin" : "Avery Engineer",
    email: role === "admin" ? "morgan@example.com" : "avery@example.com",
    role,
    passwordHash: "must-not-be-returned",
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
    assignee: null,
    creator: publicUser(),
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

function createTestApp(options = {}) {
  const currentUser = options.currentUser || publicUser();
  let storedIncident =
    options.incident === undefined ? incident() : options.incident;
  const storedEvents = [...(options.timelineEvents || [])];
  const state = {
    commentCreateCalls: 0,
    commentReadSession: null,
    commentWriteSession: null,
    commentEventSession: null,
    timelineSort: null,
    postmortemUpdate: null,
    postmortemOptions: null,
    sessions: [],
    transactionsCommitted: 0,
    sessionsEnded: 0,
    operations: [],
  };
  let eventSequence = 30;

  const UserModel = {
    async findById(id) {
      return id === currentUser._id ? currentUser : null;
    },
  };

  const IncidentModel = {
    async create(data) {
      storedIncident = incident({
        ...data,
        _id: INCIDENT_ID,
        creator: currentUser,
        assignee: null,
        rootCause: "",
        fix: "",
        prevention: "",
        resolvedAt: null,
        closedAt: null,
      });
      return storedIncident;
    },
    findById(id) {
      const chain = {
        session(session) {
          state.commentReadSession ||= session;
          return chain;
        },
        populate() {
          return chain;
        },
        then(resolve, reject) {
          state.operations.push("incident-read");
          if (options.getIncidentError) {
            return Promise.reject(options.getIncidentError).then(resolve, reject);
          }
          return Promise.resolve(
            id === INCIDENT_ID ? storedIncident : null,
          ).then(resolve, reject);
        },
      };
      return chain;
    },
    findByIdAndUpdate(id, update, updateOptions) {
      const chain = {
        appliedSession: null,
        populate() {
          return chain;
        },
        session(session) {
          chain.appliedSession = session;
          return chain;
        },
        then(resolve, reject) {
          const fields = Object.keys(update.$set);
          const session = updateOptions.session || chain.appliedSession;
          if (fields.length === 1 && fields[0] === "updatedAt") {
            state.commentWriteSession = session;
            state.operations.push("incident-touch");
          } else {
            if (
              fields.some((field) =>
                ["rootCause", "fix", "prevention"].includes(field),
              )
            ) {
              state.postmortemUpdate = update;
              state.postmortemOptions = updateOptions;
            }
            state.operations.push("incident-update");
          }
          if (options.updateIncidentError) {
            return Promise.reject(options.updateIncidentError).then(
              resolve,
              reject,
            );
          }
          if (id !== INCIDENT_ID || !storedIncident) {
            return Promise.resolve(null).then(resolve, reject);
          }

          storedIncident = {
            ...storedIncident,
            ...update.$set,
            updatedAt:
              update.$set.updatedAt ||
              new Date("2026-01-10T12:00:00.000Z"),
          };
          return Promise.resolve(storedIncident).then(resolve, reject);
        },
      };
      return chain;
    },
  };

  const IncidentEventModel = {
    async create(events, createOptions = {}) {
      if (options.createEventError) {
        throw options.createEventError;
      }

      const createdEvents = events.map((event) => {
        const created = {
          _id: `507f1f77bcf86cd7994390${String(++eventSequence).padStart(2, "0")}`,
          ...event,
          actor: currentUser._id,
          createdAt:
            event.createdAt || new Date("2026-01-10T11:45:00.000Z"),
        };
        if (event.type === "comment") {
          state.commentCreateCalls += 1;
          state.commentEventSession = createOptions.session;
          state.operations.push("comment-event-create");
        }
        storedEvents.push({ ...created, actor: currentUser });
        return created;
      });
      return createdEvents;
    },
    find(filter) {
      const chain = {
        populate() {
          return chain;
        },
        sort(sort) {
          chain.appliedSort = sort;
          state.timelineSort = sort;
          return chain;
        },
        then(resolve, reject) {
          const events = storedEvents
            .filter((event) => String(event.incident) === String(filter.incident))
            .sort(
              (left, right) =>
                left.createdAt - right.createdAt ||
                String(left._id).localeCompare(String(right._id)),
            );
          return Promise.resolve(events).then(resolve, reject);
        },
      };
      return chain;
    },
  };

  const startSession = async () => {
    if (options.startSessionError) {
      throw options.startSessionError;
    }

    const session = {
      async withTransaction(callback) {
        const previousIncident = storedIncident
          ? { ...storedIncident }
          : null;
        const previousEvents = [...storedEvents];
        try {
          await callback();
          state.transactionsCommitted += 1;
        } catch (error) {
          storedIncident = previousIncident;
          storedEvents.splice(0, storedEvents.length, ...previousEvents);
          throw error;
        }
      },
      async endSession() {
        state.sessionsEnded += 1;
      },
    };
    state.sessions.push(session);
    return session;
  };

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(csrfProtection);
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
    state,
    getIncident: () => storedIncident,
    getEvents: () => storedEvents,
  };
}

test("comment is trimmed, attributed, and appears in the ordered incident timeline", async () => {
  const engineer = publicUser();
  const setup = createTestApp({
    currentUser: engineer,
    timelineEvents: [{
      _id: STATUS_EVENT_ID,
      incident: INCIDENT_ID,
      type: "status",
      previousStatus: "Open",
      newStatus: "Investigating",
      actor: engineer,
      createdAt: new Date("2026-01-10T10:05:00.000Z"),
    }],
  });

  const response = await supertest(setup.app)
    .post(`/api/incidents/${INCIDENT_ID}/comments`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ comment: "  Restarted the API instances.  " })
    .expect(201);

  assert.deepEqual(response.body.data, {
    id: COMMENT_EVENT_ID,
    type: "comment",
    comment: "Restarted the API instances.",
    actor: {
      id: ENGINEER_ID,
      name: "Avery Engineer",
      role: "engineer",
    },
    createdAt: "2026-01-10T11:45:00.000Z",
  });
  assert.equal("passwordHash" in response.body.data.actor, false);

  const detail = await supertest(setup.app)
    .get(`/api/incidents/${INCIDENT_ID}`)
    .set("Cookie", authCookie(engineer))
    .expect(200);

  assert.deepEqual(
    detail.body.data.timeline.map((event) => event.type),
    ["status", "comment"],
  );
  assert.equal(
    detail.body.data.timeline[1].actor.id,
    ENGINEER_ID,
  );
  assert.deepEqual(setup.state.timelineSort, {
    createdAt: 1,
    _id: 1,
  });
  assert.strictEqual(
    setup.state.commentReadSession,
    setup.state.commentWriteSession,
  );
  assert.strictEqual(
    setup.state.commentWriteSession,
    setup.state.commentEventSession,
  );
  assert.deepEqual(
    setup.state.operations.slice(0, 3),
    ["incident-read", "incident-touch", "comment-event-create"],
  );
});

test("comment rejects malformed, blank, and extra-field request bodies", async () => {
  const engineer = publicUser();
  const setup = createTestApp({ currentUser: engineer });

  for (const body of [
    {},
    { comment: " \t " },
    { comment: 42 },
    { comment: "A valid note", actor: ENGINEER_ID },
  ]) {
    const response = await supertest(setup.app)
      .post(`/api/incidents/${INCIDENT_ID}/comments`)
      .set("Cookie", authCookie(engineer))
      .set("X-CSRF-Token", CSRF_TOKEN)
      .send(body)
      .expect(422);

    assert.equal(response.body.error.code, "VALIDATION_ERROR");
  }

  assert.equal(setup.state.commentCreateCalls, 0);
});

test("malformed JSON for comment and postmortem uses the API error envelope", async () => {
  for (const [method, path] of [
    ["post", `/api/incidents/${INCIDENT_ID}/comments`],
    ["patch", `/api/incidents/${INCIDENT_ID}/postmortem`],
  ]) {
    const response = await supertest(app)
      [method](path)
      .set("Content-Type", "application/json")
      .send('{"broken":')
      .expect(400);

    assert.deepEqual(response.body, {
      error: {
        code: "INVALID_JSON",
        message: "Request body must be valid JSON.",
      },
    });
  }
});

test("comment rejects invalid and missing incident IDs", async () => {
  const engineer = publicUser();
  const setup = createTestApp({ currentUser: engineer });

  const invalid = await supertest(setup.app)
    .post("/api/incidents/not-an-id/comments")
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ comment: "A note" })
    .expect(400);

  assert.deepEqual(invalid.body, {
    error: {
      code: "INVALID_ID",
      message: "One or more IDs are invalid.",
      details: [{
        field: "id",
        message: "id must be a valid MongoDB ObjectId.",
      }],
    },
  });

  const invalidAssignee = await supertest(setup.app)
    .post("/api/incidents")
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({
      title: "Public API unavailable",
      description: "Requests are failing.",
      service: "Public API",
      severity: "SEV1",
      assignee: "not-an-id",
    })
    .expect(400);

  assert.deepEqual(invalidAssignee.body, {
    error: {
      code: "INVALID_ID",
      message: "One or more IDs are invalid.",
      details: [{
        field: "assignee",
        message: "assignee must be a valid MongoDB ObjectId.",
      }],
    },
  });

  const missing = createTestApp({
    currentUser: engineer,
    incident: null,
  });
  await supertest(missing.app)
    .post(`/api/incidents/${INCIDENT_ID}/comments`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ comment: "A note" })
    .expect(404);
});

test("comments require authentication, an allowed role, and CSRF", async () => {
  const setup = createTestApp();

  await supertest(setup.app)
    .post(`/api/incidents/${INCIDENT_ID}/comments`)
    .set("Cookie", `csrfToken=${CSRF_TOKEN}`)
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ comment: "A note" })
    .expect(401);

  await supertest(setup.app)
    .post(`/api/incidents/${INCIDENT_ID}/comments`)
    .set("Cookie", authCookie(publicUser()))
    .send({ comment: "A note" })
    .expect(403);

  const unauthorizedRole = publicUser(ENGINEER_ID, "viewer");
  const forbidden = createTestApp({ currentUser: unauthorizedRole });
  await supertest(forbidden.app)
    .post(`/api/incidents/${INCIDENT_ID}/comments`)
    .set("Cookie", authCookie(unauthorizedRole))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ comment: "A note" })
    .expect(403);
});

test("admin can create comments and update postmortems", async () => {
  const admin = publicUser(ADMIN_ID, "admin");
  const commentSetup = createTestApp({ currentUser: admin });

  const comment = await supertest(commentSetup.app)
    .post(`/api/incidents/${INCIDENT_ID}/comments`)
    .set("Cookie", authCookie(admin))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ comment: "Reviewed the incident." })
    .expect(201);

  assert.equal(comment.body.data.actor.id, ADMIN_ID);
  assert.equal(comment.body.data.actor.role, "admin");

  const postmortemSetup = createTestApp({ currentUser: admin });
  const postmortem = await supertest(postmortemSetup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/postmortem`)
    .set("Cookie", authCookie(admin))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ rootCause: "A reviewed cause" })
    .expect(200);

  assert.equal(postmortem.body.data.rootCause, "A reviewed cause");
});

test("comment persistence failure returns a safe server error", async () => {
  const engineer = publicUser();
  const setup = createTestApp({
    currentUser: engineer,
    createEventError: new Error("database details must not escape"),
  });

  const response = await supertest(setup.app)
    .post(`/api/incidents/${INCIDENT_ID}/comments`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ comment: "A note" })
    .expect(500);

  assert.equal(
    response.body.error.code,
    "COMMENT_TRANSACTION_FAILED",
  );
  assert.equal(
    response.body.error.message,
    "Comment creation failed and was rolled back.",
  );
  assert.deepEqual(setup.getEvents(), []);
  assert.equal(
    setup.getIncident().updatedAt.toISOString(),
    "2026-01-10T10:00:00.000Z",
  );
  assert.equal(setup.state.transactionsCommitted, 0);
});

test("comment creation fails safely when transaction setup fails", async () => {
  const engineer = publicUser();
  const setup = createTestApp({
    currentUser: engineer,
    startSessionError: new Error("transactions are unavailable"),
  });

  const response = await supertest(setup.app)
    .post(`/api/incidents/${INCIDENT_ID}/comments`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ comment: "A note" })
    .expect(500);

  assert.equal(response.body.error.code, "COMMENT_TRANSACTION_FAILED");
  assert.deepEqual(setup.getEvents(), []);
  assert.equal(
    setup.getIncident().updatedAt.toISOString(),
    "2026-01-10T10:00:00.000Z",
  );
});

test("postmortem fields can be created and partially updated", async () => {
  const engineer = publicUser();
  const setup = createTestApp({ currentUser: engineer });

  const created = await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/postmortem`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({
      rootCause: "  Memory exhaustion  ",
      fix: "  Reduced the connection pool  ",
      prevention: "  Added memory alarms  ",
    })
    .expect(200);

  assert.deepEqual(created.body.data, {
    id: INCIDENT_ID,
    rootCause: "Memory exhaustion",
    fix: "Reduced the connection pool",
    prevention: "Added memory alarms",
    updatedAt: "2026-01-10T12:00:00.000Z",
  });
  assert.deepEqual(setup.state.postmortemOptions, {
    new: true,
    runValidators: true,
  });

  const partial = await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/postmortem`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ fix: "" })
    .expect(200);

  assert.equal(partial.body.data.rootCause, "Memory exhaustion");
  assert.equal(partial.body.data.fix, "");
  assert.equal(partial.body.data.prevention, "Added memory alarms");
  assert.equal(setup.state.postmortemUpdate.$set.fix, "");
  assert.deepEqual(setup.getEvents(), []);
});

test("incident creation through closure preserves the comment and postmortem lifecycle", async () => {
  const engineer = publicUser();
  const setup = createTestApp({
    currentUser: engineer,
    incident: null,
  });
  const cookie = authCookie(engineer);
  const csrf = (request) =>
    request.set("Cookie", cookie).set("X-CSRF-Token", CSRF_TOKEN);

  const created = await csrf(
    supertest(setup.app).post("/api/incidents"),
  )
    .send({
      title: "Public API unavailable",
      description: "Requests are failing.",
      service: "Public API",
      severity: "SEV1",
    })
    .expect(201);
  const incidentId = created.body.data.id;
  assert.equal(created.body.data.status, "Open");

  await csrf(
    supertest(setup.app).post(`/api/incidents/${incidentId}/comments`),
  )
    .send({ comment: "Mitigation is underway." })
    .expect(201);

  const changeStatus = (status) =>
    csrf(
      supertest(setup.app).patch(`/api/incidents/${incidentId}/status`),
    )
      .send({ status });

  await changeStatus("Investigating").expect(200);
  await changeStatus("Resolved").expect(200);

  const postmortem = await csrf(
    supertest(setup.app).patch(
      `/api/incidents/${incidentId}/postmortem`,
    ),
  )
    .send({
      rootCause: "A connection pool exhaustion.",
      fix: "Reduced the pool size.",
      prevention: "Added capacity alerts.",
    })
    .expect(200);
  assert.equal(postmortem.body.data.rootCause, "A connection pool exhaustion.");

  const closed = await changeStatus("Closed").expect(200);
  assert.equal(closed.body.data.incident.status, "Closed");
  assert.ok(closed.body.data.incident.closedAt);

  const detail = await supertest(setup.app)
    .get(`/api/incidents/${incidentId}`)
    .set("Cookie", cookie)
    .expect(200);
  assert.deepEqual(
    detail.body.data.timeline.map((event) => event.type),
    ["comment", "status", "status", "status"],
  );
  assert.equal(detail.body.data.incident.rootCause, "A connection pool exhaustion.");
  assert.equal(detail.body.data.incident.fix, "Reduced the pool size.");
  assert.equal(detail.body.data.incident.prevention, "Added capacity alerts.");
  assert.equal(setup.state.transactionsCommitted, 4);
  assert.equal(setup.state.sessionsEnded, 4);
});

test("postmortem rejects empty, unsupported, and non-string updates", async () => {
  const engineer = publicUser();
  const setup = createTestApp({ currentUser: engineer });

  for (const body of [
    {},
    { rootCause: null },
    { fix: 12 },
    { rootCause: "Cause", status: "Closed" },
    { creator: ENGINEER_ID },
  ]) {
    const response = await supertest(setup.app)
      .patch(`/api/incidents/${INCIDENT_ID}/postmortem`)
      .set("Cookie", authCookie(engineer))
      .set("X-CSRF-Token", CSRF_TOKEN)
      .send(body)
      .expect(422);

    assert.equal(response.body.error.code, "VALIDATION_ERROR");
  }

  assert.equal(setup.state.postmortemUpdate, null);
});

test("postmortem rejects invalid and missing incident IDs", async () => {
  const engineer = publicUser();
  const setup = createTestApp({ currentUser: engineer });

  await supertest(setup.app)
    .patch("/api/incidents/not-an-id/postmortem")
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ rootCause: "A cause" })
    .expect(400);

  const missing = createTestApp({
    currentUser: engineer,
    incident: null,
  });
  await supertest(missing.app)
    .patch(`/api/incidents/${INCIDENT_ID}/postmortem`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ rootCause: "A cause" })
    .expect(404);
});

test("postmortem requires authentication, an allowed role, and CSRF", async () => {
  const setup = createTestApp();

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/postmortem`)
    .set("Cookie", `csrfToken=${CSRF_TOKEN}`)
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ rootCause: "A cause" })
    .expect(401);

  await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/postmortem`)
    .set("Cookie", authCookie(publicUser()))
    .send({ rootCause: "A cause" })
    .expect(403);

  const unauthorizedRole = publicUser(ENGINEER_ID, "viewer");
  const forbidden = createTestApp({ currentUser: unauthorizedRole });
  await supertest(forbidden.app)
    .patch(`/api/incidents/${INCIDENT_ID}/postmortem`)
    .set("Cookie", authCookie(unauthorizedRole))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ rootCause: "A cause" })
    .expect(403);
});

test("postmortem database failures return a safe server error", async () => {
  const engineer = publicUser();
  const setup = createTestApp({
    currentUser: engineer,
    updateIncidentError: new Error("database details must not escape"),
  });

  const response = await supertest(setup.app)
    .patch(`/api/incidents/${INCIDENT_ID}/postmortem`)
    .set("Cookie", authCookie(engineer))
    .set("X-CSRF-Token", CSRF_TOKEN)
    .send({ rootCause: "A cause" })
    .expect(500);

  assert.equal(response.body.error.code, "SERVER_ERROR");
  assert.equal(setup.getIncident().rootCause, "");
});
