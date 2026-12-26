const assert = require("node:assert/strict");
const test = require("node:test");
const bcrypt = require("bcryptjs");

const {
  register,
  serializePublicUser,
  RegistrationValidationError,
  DuplicateEmailError,
} = require("../src/services/authService");
const { validateRegistration } = require("../src/validators/authValidators");

function createUserModel(existingUser = null) {
  return {
    async findOne() {
      return existingUser;
    },
    async create(data) {
      return {
        _id: "507f1f77bcf86cd799439011",
        name: data.name,
        email: data.email,
        passwordHash: data.passwordHash,
        role: data.role,
        createdAt: new Date("2026-01-10T09:30:00.000Z"),
        updatedAt: new Date("2026-01-10T09:30:00.000Z"),
      };
    },
  };
}

test("valid registration data passes validation", () => {
  const result = validateRegistration({
    name: "  Avery Engineer  ",
    email: "  AVERY@EXAMPLE.COM ",
    password: "Password123!",
  });

  assert.equal(result.isValid, true);
  assert.deepEqual(result.errors, {});
  assert.equal(result.value.name, "Avery Engineer");
  assert.equal(result.value.email, "avery@example.com");
});

test("invalid name is rejected", () => {
  const result = validateRegistration({
    name: "A",
    email: "avery@example.com",
    password: "Password123!",
  });

  assert.equal(result.isValid, false);
  assert.ok(result.errors.name);
});

test("invalid email is rejected", () => {
  const result = validateRegistration({
    name: "Avery Engineer",
    email: "not-an-email",
    password: "Password123!",
  });

  assert.equal(result.isValid, false);
  assert.ok(result.errors.email);
});

test("short password is rejected", () => {
  const result = validateRegistration({
    name: "Avery Engineer",
    email: "avery@example.com",
    password: "short",
  });

  assert.equal(result.isValid, false);
  assert.ok(result.errors.password);
});

test("null and array registration inputs return field-specific errors", () => {
  for (const input of [null, [], "not-an-object", 42]) {
    const result = validateRegistration(input);

    assert.equal(result.isValid, false);
    assert.ok(result.errors.name);
    assert.ok(result.errors.email);
    assert.ok(result.errors.password);
  }
});

test("email is normalized before registration", async () => {
  let receivedEmail;
  const UserModel = createUserModel();
  UserModel.create = async (data) => {
    receivedEmail = data.email;
    return {
      _id: "507f1f77bcf86cd799439011",
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      role: data.role,
      createdAt: new Date("2026-01-10T09:30:00.000Z"),
      updatedAt: new Date("2026-01-10T09:30:00.000Z"),
    };
  };

  await register(
    {
      name: "Avery Engineer",
      email: "  AVERY@EXAMPLE.COM ",
      password: "Password123!",
    },
    { UserModel },
  );

  assert.equal(receivedEmail, "avery@example.com");
});

test("password is hashed and plaintext is not stored", async () => {
  let receivedPasswordHash;
  const UserModel = createUserModel();
  UserModel.create = async (data) => {
    receivedPasswordHash = data.passwordHash;
    return {
      _id: "507f1f77bcf86cd799439011",
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      role: data.role,
      createdAt: new Date("2026-01-10T09:30:00.000Z"),
      updatedAt: new Date("2026-01-10T09:30:00.000Z"),
    };
  };

  const plaintextPassword = "Password123!";
  await register(
    {
      name: "Avery Engineer",
      email: "avery@example.com",
      password: plaintextPassword,
    },
    { UserModel },
  );

  assert.notEqual(receivedPasswordHash, plaintextPassword);
  assert.equal(await bcrypt.compare(plaintextPassword, receivedPasswordHash), true);
});

test("client-provided admin role cannot create an admin", async () => {
  let receivedRole;
  const UserModel = createUserModel();
  UserModel.create = async (data) => {
    receivedRole = data.role;
    return {
      _id: "507f1f77bcf86cd799439011",
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      role: data.role,
      createdAt: new Date("2026-01-10T09:30:00.000Z"),
      updatedAt: new Date("2026-01-10T09:30:00.000Z"),
    };
  };

  const publicUser = await register(
    {
      name: "Avery Engineer",
      email: "avery@example.com",
      password: "Password123!",
      role: "admin",
    },
    { UserModel },
  );

  assert.equal(receivedRole, "engineer");
  assert.equal(publicUser.role, "engineer");
});

test("duplicate email is handled correctly", async () => {
  await assert.rejects(
    register(
      {
        name: "Avery Engineer",
        email: "avery@example.com",
        password: "Password123!",
      },
      {
        UserModel: createUserModel({
          _id: "507f1f77bcf86cd799439011",
          email: "avery@example.com",
        }),
      },
    ),
    (error) => {
      assert.equal(error instanceof DuplicateEmailError, true);
      assert.equal(error.statusCode, 409);
      return true;
    },
  );
});

test("MongoDB duplicate-key race returns DuplicateEmailError", async () => {
  const UserModel = {
    async findOne() {
      return null;
    },
    async create() {
      const error = new Error("Duplicate key");
      error.code = 11000;
      throw error;
    },
  };

  await assert.rejects(
    register(
      {
        name: "Avery Engineer",
        email: "avery@example.com",
        password: "Password123!",
      },
      { UserModel },
    ),
    (error) => {
      assert.equal(error instanceof DuplicateEmailError, true);
      assert.equal(error.statusCode, 409);
      return true;
    },
  );
});

test("public serialization never exposes passwordHash", () => {
  const publicUser = serializePublicUser({
    _id: "507f1f77bcf86cd799439011",
    name: "Avery Engineer",
    email: "avery@example.com",
    passwordHash: "hashed-value",
    password: "plaintext-value",
    role: "engineer",
    createdAt: new Date("2026-01-10T09:30:00.000Z"),
    updatedAt: new Date("2026-01-10T09:30:00.000Z"),
  });

  assert.deepEqual(Object.keys(publicUser).sort(), [
    "createdAt",
    "email",
    "id",
    "name",
    "role",
    "updatedAt",
  ]);
  assert.equal("passwordHash" in publicUser, false);
  assert.equal("password" in publicUser, false);
});

test("registration validation errors are field-specific", async () => {
  await assert.rejects(
    register(
      {
        name: "A",
        email: "invalid",
        password: "short",
      },
      { UserModel: createUserModel() },
    ),
    (error) => {
      assert.equal(error instanceof RegistrationValidationError, true);
      assert.equal(error.statusCode, 422);
      assert.ok(error.errors.name);
      assert.ok(error.errors.email);
      assert.ok(error.errors.password);
      return true;
    },
  );
});
