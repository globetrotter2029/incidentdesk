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
  AdminAlreadyExistsError,
  AdminSeedConfigurationError,
  createAdminAccount,
  runAdminSeed,
} = require("../src/seed/adminSeed");

const adminEnvironment = {
  ADMIN_NAME: "IncidentDesk Admin",
  ADMIN_EMAIL: " ADMIN@EXAMPLE.COM ",
  ADMIN_PASSWORD: "seed-test-password",
};

test("admin seed requires all admin environment variables", async () => {
  let databaseQueried = false;

  await assert.rejects(
    createAdminAccount(
      { ADMIN_NAME: "IncidentDesk Admin", ADMIN_EMAIL: "admin@example.com" },
      {
        UserModel: {
          async findOne() {
            databaseQueried = true;
          },
        },
      },
    ),
    (error) => {
      assert.ok(error instanceof AdminSeedConfigurationError);
      assert.match(error.message, /ADMIN_PASSWORD/);
      return true;
    },
  );

  assert.equal(databaseQueried, false);
});

test("admin seed rejects weak passwords under the registration policy", async () => {
  await assert.rejects(
    createAdminAccount(
      { ...adminEnvironment, ADMIN_PASSWORD: "short" },
      { UserModel: { findOne() { throw new Error("Must not query."); } } },
    ),
    (error) => {
      assert.ok(error instanceof AdminSeedConfigurationError);
      assert.match(error.message, /at least 8 characters/);
      return true;
    },
  );
});

test("duplicate email is rejected without changing or promoting the existing account", async () => {
  const existingEngineer = {
    email: "admin@example.com",
    role: "engineer",
    passwordHash: "unchanged-hash",
  };
  let createCalled = false;
  let hashCalled = false;
  let connected = false;
  let disconnected = false;

  await assert.rejects(
    runAdminSeed({
      env: adminEnvironment,
      config: { mongoUri: "mongodb://test" },
      connectDB: async () => { connected = true; },
      closeConnection: async () => { disconnected = true; },
      UserModel: {
        async findOne({ email }) {
          assert.equal(email, "admin@example.com");
          return existingEngineer;
        },
        async create() {
          createCalled = true;
        },
      },
      bcryptImpl: {
        async hash() {
          hashCalled = true;
        },
      },
    }),
    AdminAlreadyExistsError,
  );

  assert.equal(connected, true);
  assert.equal(disconnected, true);
  assert.equal(existingEngineer.role, "engineer");
  assert.equal(existingEngineer.passwordHash, "unchanged-hash");
  assert.equal(createCalled, false);
  assert.equal(hashCalled, false);
});

test("admin seed creates a normalized admin account with a bcrypt cost of 12", async () => {
  let created;
  let disconnected = false;

  const publicUser = await runAdminSeed({
    env: adminEnvironment,
    config: { mongoUri: "mongodb://test" },
    connectDB: async () => {},
    closeConnection: async () => { disconnected = true; },
    UserModel: {
      async findOne({ email }) {
        assert.equal(email, "admin@example.com");
        return null;
      },
      async create(user) {
        created = {
          _id: "507f1f77bcf86cd799439011",
          ...user,
          createdAt: new Date("2026-01-01T00:00:00.000Z"),
          updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        };
        return created;
      },
    },
  });

  assert.equal(disconnected, true);
  assert.equal(created.name, "IncidentDesk Admin");
  assert.equal(created.email, "admin@example.com");
  assert.equal(created.role, "admin");
  assert.equal(await bcrypt.getRounds(created.passwordHash), 12);
  assert.equal(
    await bcrypt.compare(adminEnvironment.ADMIN_PASSWORD, created.passwordHash),
    true,
  );
  assert.equal("passwordHash" in publicUser, false);
});
