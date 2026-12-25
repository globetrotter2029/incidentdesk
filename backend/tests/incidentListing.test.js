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
  };
}

function incident(overrides = {}) {
  return {
    _id: "507f1f77bcf86cd799439020",
    title: "Public API unavailable",
    description: "Requests to the public API are failing.",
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

function createListApp(incidentRows = [], options = {}) {
  const findCalls = [];
  const sortCalls = [];
  let countFilter;

  const IncidentModel = {
    find(filter) {
      findCalls.push(filter);
      const chain = {
        populate() {
          return chain;
        },
        sort(sort) {
          chain.appliedSort = sort;
          sortCalls.push(sort);
          return chain;
        },
        skip(skip) {
          chain.appliedSkip = skip;
          return chain;
        },
        limit(limit) {
          chain.appliedLimit = limit;
          return chain;
        },
        then(resolve) {
          const page = chain.appliedSkip || 0;
          const size = chain.appliedLimit || incidentRows.length;
          return Promise.resolve(
            incidentRows.slice(page, page + size),
          ).then(resolve);
        },
      };
      return chain;
    },
    async countDocuments(filter) {
      countFilter = filter;
      return options.total === undefined
        ? incidentRows.length
        : options.total;
    },
  };

  const creator =
    options.creator ||
    publicUser(
      options.role === "admin" ? ADMIN_ID : ENGINEER_ID,
      options.role || "engineer",
    );

  const UserModel = {
    async findById(id) {
      if (id === creator._id) {
        return creator;
      }
      if (options.assigneeUsers && options.assigneeUsers[id]) {
        return options.assigneeUsers[id];
      }
      return null;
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

  return {
    app,
    creator,
    findCalls,
    sortCalls,
    getCountFilter: () => countFilter,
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

test("engineer and admin can list incidents", async () => {
  for (const role of ["engineer", "admin"]) {
    const setup = createListApp([incident()], { role });

    const response = await supertest(setup.app)
      .get("/api/incidents")
      .set("Cookie", authCookie(setup.creator))
      .expect(200);

    assert.equal(response.body.data.length, 1);
    assert.equal(response.body.meta.total, 1);
  }
});

test("unauthenticated listing returns 401", async () => {
  const setup = createListApp([incident()]);

  await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", `csrfToken=${CSRF_TOKEN}`)
    .expect(401);
});

test("search matches title and description", async () => {
  const setup = createListApp([incident()]);

  for (const search of ["Public API", "failing"]) {
    await supertest(setup.app)
      .get("/api/incidents")
      .set("Cookie", authCookie(setup.creator))
      .query({ search })
      .expect(200);
  }

  assert.equal(setup.findCalls.length, 2);
  assert.ok(setup.findCalls[0].$or);
  assert.equal(setup.findCalls[1].$or.length, 2);
});

test("each supported incident filter is applied", async () => {
  const setup = createListApp(
    [incident()],
    {
      assigneeUsers: {
        [ASSIGNEE_ID]: publicUser(ASSIGNEE_ID, "engineer"),
      },
    },
  );

  await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", authCookie(setup.creator))
    .query({
      severity: "SEV1",
      status: "Investigating",
      service: "Public API",
      assignee: ASSIGNEE_ID,
    })
    .expect(200);

  assert.equal(setup.findCalls[0].severity, "SEV1");
  assert.equal(setup.findCalls[0].status, "Investigating");
  assert.equal(setup.findCalls[0].service, "Public API");
  assert.equal(
    setup.findCalls[0].assignee.toString(),
    ASSIGNEE_ID,
  );
});

test("valid existing engineer assignee is accepted", async () => {
  const setup = createListApp(
    [incident()],
    {
      assigneeUsers: {
        [ASSIGNEE_ID]: publicUser(ASSIGNEE_ID, "engineer"),
      },
    },
  );

  const response = await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", authCookie(setup.creator))
    .query({ assignee: ASSIGNEE_ID })
    .expect(200);

  assert.equal(response.body.error, undefined);
  assert.equal(setup.findCalls[0].assignee.toString(), ASSIGNEE_ID);
});

test("valid ObjectId belonging to an admin assignee is rejected", async () => {
  const setup = createListApp(
    [incident()],
    {
      assigneeUsers: {
        [ASSIGNEE_ID]: publicUser(ASSIGNEE_ID, "admin"),
      },
    },
  );

  const response = await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", authCookie(setup.creator))
    .query({ assignee: ASSIGNEE_ID })
    .expect(422);

  assert.equal(response.body.error.code, "ASSIGNEE_NOT_ENGINEER");
});

test("valid-format ObjectId belonging to no user is rejected", async () => {
  const setup = createListApp([incident()], { assigneeUsers: {} });

  const response = await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", authCookie(setup.creator))
    .query({ assignee: ASSIGNEE_ID })
    .expect(404);

  assert.equal(response.body.error.code, "ASSIGNEE_NOT_FOUND");
});

test("assignee=unassigned filters for null assignees", async () => {
  const setup = createListApp([incident({ assignee: null })]);

  const response = await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", authCookie(setup.creator))
    .query({ assignee: "unassigned" })
    .expect(200);

  assert.equal(setup.findCalls[0].assignee, null);
});

test("multiple filters and search are combined", async () => {
  const setup = createListApp([incident()]);

  await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", authCookie(setup.creator))
    .query({
      search: "API",
      severity: "SEV2",
      status: "Resolved",
      service: "Public API",
    })
    .expect(200);

  const filter = setup.findCalls[0];
  assert.equal(filter.severity, "SEV2");
  assert.equal(filter.status, "Resolved");
  assert.equal(filter.service, "Public API");
  assert.ok(filter.$or);
});

test("pagination metadata and page boundaries are returned", async () => {
  const setup = createListApp(
    [
      incident({ _id: "507f1f77bcf86cd799439021" }),
      incident({ _id: "507f1f77bcf86cd799439022" }),
      incident({ _id: "507f1f77bcf86cd799439023" }),
    ],
    { total: 3 },
  );

  const response = await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", authCookie(setup.creator))
    .query({ page: "2", limit: "1" })
    .expect(200);

  assert.equal(response.body.meta.page, 2);
  assert.equal(response.body.meta.limit, 1);
  assert.equal(response.body.meta.total, 3);
  assert.equal(response.body.meta.pages, 3);
  assert.equal(response.body.data.length, 1);
});

test("invalid page, limit, and filter values are rejected", async () => {
  const setup = createListApp([incident()]);

  for (const query of [
    { page: "0" },
    { page: "one" },
    { limit: "101" },
    { limit: "one" },
    { severity: "SEV0" },
    { status: "Assigned" },
    { assignee: "invalid" },
    { sort: "$where" },
  ]) {
    const response = await supertest(setup.app)
      .get("/api/incidents")
      .set("Cookie", authCookie(setup.creator))
      .query(query)
      .expect(400);

    assert.equal(response.body.error.code, "VALIDATION_ERROR");
  }
});

test("unknown query parameters are rejected", async () => {
  const setup = createListApp([incident()]);

  const response = await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", authCookie(setup.creator))
    .query({ $where: "1==1" })
    .expect(400);

  assert.equal(response.body.error.code, "VALIDATION_ERROR");
});

test("default sort is createdAt then _id descending", async () => {
  const setup = createListApp([incident()]);

  await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", authCookie(setup.creator))
    .expect(200);

  assert.deepEqual(setup.sortCalls[0], {
    createdAt: -1,
    _id: -1,
  });
});

test("all documented sort options use their expected sort order", async () => {
  const expectedSorts = {
    createdAt: { createdAt: 1, _id: -1 },
    "-createdAt": { createdAt: -1, _id: -1 },
    updatedAt: { updatedAt: 1, createdAt: -1, _id: -1 },
    "-updatedAt": { updatedAt: -1, createdAt: -1, _id: -1 },
    severity: { severity: 1, createdAt: -1, _id: -1 },
    "-severity": { severity: -1, createdAt: -1, _id: -1 },
  };

  for (const [sort, expected] of Object.entries(expectedSorts)) {
    const setup = createListApp([incident()]);

    await supertest(setup.app)
      .get("/api/incidents")
      .set("Cookie", authCookie(setup.creator))
      .query({ sort })
      .expect(200);

    assert.deepEqual(setup.sortCalls[0], expected);
  }
});

test("updatedAt and severity sorting use createdAt as secondary sorting", async () => {
  for (const sort of ["updatedAt", "-updatedAt", "severity", "-severity"]) {
    const setup = createListApp([incident()]);

    await supertest(setup.app)
      .get("/api/incidents")
      .set("Cookie", authCookie(setup.creator))
      .query({ sort })
      .expect(200);

    assert.equal(setup.sortCalls[0].createdAt, -1);
    assert.equal(setup.sortCalls[0]._id, -1);
  }
});

test("public user serialization excludes passwordHash", async () => {
  const setup = createListApp([incident()]);

  const response = await supertest(setup.app)
    .get("/api/incidents")
    .set("Cookie", authCookie(setup.creator))
    .expect(200);

  const returned = response.body.data[0];
  assert.equal("passwordHash" in returned.assignee, false);
  assert.equal("passwordHash" in returned.creator, false);
});
