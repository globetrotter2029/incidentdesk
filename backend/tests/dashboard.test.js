process.env.MONGODB_URI =
  process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/incidentdesk-test";
process.env.JWT_SECRET =
  process.env.JWT_SECRET || "test-secret-long-enough-for-jwt-signing-123";
process.env.JWT_EXPIRES_IN =
  process.env.JWT_EXPIRES_IN || "1h";
process.env.CLIENT_URL =
  process.env.CLIENT_URL || "http://localhost:5173";
process.env.NODE_ENV = "test";

const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");
const supertest = require("supertest");
const config = require("../src/config/env");
const { createDashboardRouter } = require("../src/routes/dashboardRoutes");
const { getDashboardSummary } = require("../src/services/dashboardService");

const ENGINEER_ID = "507f1f77bcf86cd799439011";

function createDashboardApp() {
  const app = express();
  app.use(cookieParser());
  app.use(
    "/api/dashboard",
    createDashboardRouter({
      UserModel: {
        async findById(id) {
          return id === ENGINEER_ID
            ? { _id: ENGINEER_ID, name: "Avery Engineer", role: "engineer" }
            : null;
        },
      },
      IncidentModel: {
        async aggregate() {
          return [
            {
              openBySeverity: [{ _id: "SEV1", count: 1 }],
              mttr: [],
            },
          ];
        },
      },
    }),
  );
  return app;
}

test("dashboard summary includes every severity and rounds MTTR to hours", async () => {
  const summary = await getDashboardSummary({
    IncidentModel: {
      async aggregate() {
        return [
          {
            openBySeverity: [
              { _id: "SEV1", count: 2 },
              { _id: "SEV3", count: 4 },
            ],
            mttr: [{ averageMilliseconds: 12.345 * 60 * 60 * 1000 }],
          },
        ];
      },
    },
  });

  assert.deepEqual(summary, {
    openBySeverity: {
      SEV1: 2,
      SEV2: 0,
      SEV3: 4,
      SEV4: 0,
    },
    mttr: { value: 12.35, unit: "hours" },
  });
});

test("dashboard summary returns null MTTR when no resolved incidents exist", async () => {
  const summary = await getDashboardSummary({
    IncidentModel: {
      async aggregate() {
        return [{ openBySeverity: [], mttr: [] }];
      },
    },
  });

  assert.equal(summary.mttr.value, null);
});

test("dashboard endpoint requires authentication and returns the documented summary", async () => {
  const app = createDashboardApp();
  const token = jwt.sign(
    { sub: ENGINEER_ID, role: "engineer" },
    config.jwtSecret,
    { algorithm: "HS256", expiresIn: "1h" },
  );

  const unauthenticated = await supertest(app).get("/api/dashboard");
  assert.equal(unauthenticated.status, 401);

  const response = await supertest(app)
    .get("/api/dashboard")
    .set("Cookie", `token=${token}`);

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, {
    openBySeverity: { SEV1: 1, SEV2: 0, SEV3: 0, SEV4: 0 },
    mttr: { value: null, unit: "hours" },
  });
});
