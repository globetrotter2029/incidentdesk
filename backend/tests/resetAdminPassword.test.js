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
const bcrypt = require("bcryptjs");
const {
  AdminAccountNotFoundError,
  AdminPasswordResetConfigurationError,
  AdminRoleMismatchError,
  resetAdminPassword,
  runAdminPasswordReset,
} = require("../src/seed/resetAdminPassword");

const resetEnvironment = {
  ADMIN_EMAIL: " ADMIN@EXAMPLE.COM ",
  ADMIN_PASSWORD: "updated-test-password",
};

test("password reset requires ADMIN_EMAIL and ADMIN_PASSWORD", async () => {
  let connected = false;

  await assert.rejects(
    runAdminPasswordReset({
      env: {},
      config: { mongoUri: "mongodb://test" },
      connectDB: async () => { connected = true; },
      closeConnection: async () => {},
    }),
    (error) => {
      assert.ok(error instanceof AdminPasswordResetConfigurationError);
      assert.match(error.message, /ADMIN_EMAIL/);
      assert.match(error.message, /ADMIN_PASSWORD/);
      return true;
    },
  );

  assert.equal(connected, false);
});

test("password reset rejects invalid email and weak password via registration validation", async () => {
  await assert.rejects(
    resetAdminPassword(
      { ADMIN_EMAIL: "not-an-email", ADMIN_PASSWORD: "short" },
      { UserModel: { findOne() { throw new Error("Must not query."); } } },
    ),
    (error) => {
      assert.ok(error instanceof AdminPasswordResetConfigurationError);
      assert.match(error.message, /valid email address/);
      assert.match(error.message, /at least 8 characters/);
      return true;
    },
  );
});

test("password reset fails safely when the account does not exist", async () => {
  let updated = false;

  await assert.rejects(
    resetAdminPassword(resetEnvironment, {
      UserModel: {
        async findOne({ email }) {
          assert.equal(email, "admin@example.com");
          return null;
        },
        async updateOne() {
          updated = true;
        },
      },
    }),
    AdminAccountNotFoundError,
  );

  assert.equal(updated, false);
});

test("password reset refuses to change a non-admin account", async () => {
  let updated = false;
  let hashCalled = false;

  await assert.rejects(
    resetAdminPassword(resetEnvironment, {
      UserModel: {
        async findOne() {
          return { email: "admin@example.com", role: "engineer" };
        },
        async updateOne() {
          updated = true;
        },
      },
      bcryptImpl: {
        async hash() {
          hashCalled = true;
        },
      },
    }),
    AdminRoleMismatchError,
  );

  assert.equal(updated, false);
  assert.equal(hashCalled, false);
});

test("password reset hashes at cost 12 and updates only passwordHash", async () => {
  const user = { email: "admin@example.com", role: "admin" };
  let query;
  let update;
  let disconnected = false;
  const result = await runAdminPasswordReset({
    env: resetEnvironment,
    config: { mongoUri: "mongodb://test" },
    connectDB: async () => {},
    closeConnection: async () => { disconnected = true; },
    UserModel: {
      async findOne(filter) {
        query = filter;
        return user;
      },
      async updateOne(filter, changes, options) {
        update = { filter, changes, options };
        return { matchedCount: 1 };
      },
    },
  });

  assert.equal(disconnected, true);
  assert.deepEqual(query, { email: "admin@example.com" });
  assert.deepEqual(update.filter, {
    email: "admin@example.com",
    role: "admin",
  });
  assert.deepEqual(Object.keys(update.changes.$set), ["passwordHash"]);
  assert.equal(update.options.runValidators, true);
  assert.equal(result.email, "admin@example.com");
  assert.equal(result.role, "admin");
  const hash = update.changes.$set.passwordHash;
  assert.equal(await bcrypt.getRounds(hash), 12);
  assert.equal(await bcrypt.compare(resetEnvironment.ADMIN_PASSWORD, hash), true);
});
