const assert = require("node:assert/strict");
const test = require("node:test");
const express = require("express");
const supertest = require("supertest");

const requireRole = require("../src/middleware/requireRole");

function createTestApp(user) {
  const app = express();

  app.use((req, res, next) => {
    if (user !== undefined) {
      req.user = user;
    }
    return next();
  });

  app.get(
    "/engineer",
    requireRole("engineer", "admin"),
    (req, res) => res.status(200).json({ data: { ok: true } }),
  );

  app.get(
    "/admin",
    requireRole("admin"),
    (req, res) => res.status(200).json({ data: { ok: true } }),
  );

  app.get(
    "/engineers-only",
    requireRole("engineer"),
    (req, res) => res.status(200).json({ data: { ok: true } }),
  );

  return app;
}

test("unauthenticated access returns 401", async () => {
  const app = createTestApp();

  const response = await supertest(app)
    .get("/engineer")
    .expect(401);

  assert.equal(response.body.error.code, "UNAUTHENTICATED");
});

test("engineer can access engineer-permitted routes", async () => {
  const app = createTestApp({
    role: "engineer",
  });

  await supertest(app)
    .get("/engineer")
    .expect(200);

  await supertest(app)
    .get("/engineers-only")
    .expect(200);
});

test("engineer is denied admin-only access", async () => {
  const app = createTestApp({
    role: "engineer",
  });

  const response = await supertest(app)
    .get("/admin")
    .expect(403);

  assert.equal(response.body.error.code, "FORBIDDEN");
});

test("admin can access admin-only routes", async () => {
  const app = createTestApp({
    role: "admin",
  });

  await supertest(app)
    .get("/admin")
    .expect(200);
});

test("missing role is denied", async () => {
  const app = createTestApp({});

  const response = await supertest(app)
    .get("/engineer")
    .expect(403);

  assert.equal(response.body.error.code, "FORBIDDEN");
});

test("invalid role is denied", async () => {
  const app = createTestApp({
    role: "manager",
  });

  const response = await supertest(app)
    .get("/engineer")
    .expect(403);

  assert.equal(response.body.error.code, "FORBIDDEN");
});
