const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const config = require("../config/env");
const connectDB = require("../config/db");
const User = require("../models/User");
const { validateRegistration } = require("../validators/authValidators");

const BCRYPT_COST = 12;

class AdminPasswordResetConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = "AdminPasswordResetConfigurationError";
  }
}

class AdminAccountNotFoundError extends Error {
  constructor() {
    super("No account exists for the configured admin email.");
    this.name = "AdminAccountNotFoundError";
  }
}

class AdminRoleMismatchError extends Error {
  constructor() {
    super("The account for the configured email is not an admin; no changes were made.");
    this.name = "AdminRoleMismatchError";
  }
}

class AdminAccountChangedError extends Error {
  constructor() {
    super("The admin account changed during reset; the password was not updated.");
    this.name = "AdminAccountChangedError";
  }
}

function readResetCredentials(env = process.env) {
  const required = ["ADMIN_EMAIL", "ADMIN_PASSWORD"];
  const missing = required.filter(
    (name) => typeof env[name] !== "string" || env[name].trim() === "",
  );

  if (missing.length > 0) {
    throw new AdminPasswordResetConfigurationError(
      `Missing required environment variables: ${missing.join(", ")}.`,
    );
  }

  const validation = validateRegistration({
    name: "Admin",
    email: env.ADMIN_EMAIL,
    password: env.ADMIN_PASSWORD,
  });
  const errors = Object.entries(validation.errors)
    .filter(([field]) => field !== "name")
    .map(([field, message]) => {
      const envName = field === "email" ? "ADMIN_EMAIL" : "ADMIN_PASSWORD";
      return `${envName}: ${message}`;
    });

  if (errors.length > 0) {
    throw new AdminPasswordResetConfigurationError(
      `Admin password reset configuration is invalid. ${errors.join(" ")}`,
    );
  }

  return {
    email: validation.value.email,
    password: validation.value.password,
  };
}

async function applyPasswordReset(
  credentials,
  { UserModel = User, bcryptImpl = bcrypt } = {},
) {
  const user = await UserModel.findOne({ email: credentials.email });

  if (!user) {
    throw new AdminAccountNotFoundError();
  }

  if (user.role !== "admin") {
    throw new AdminRoleMismatchError();
  }

  const passwordHash = await bcryptImpl.hash(
    credentials.password,
    BCRYPT_COST,
  );
  const result = await UserModel.updateOne(
    { email: credentials.email, role: "admin" },
    { $set: { passwordHash } },
    { runValidators: true },
  );

  if (!result || result.matchedCount !== 1) {
    throw new AdminAccountChangedError();
  }

  return { email: credentials.email, role: "admin" };
}

async function resetAdminPassword(
  env = process.env,
  options = {},
) {
  return applyPasswordReset(readResetCredentials(env), options);
}

async function runAdminPasswordReset(options = {}) {
  const env = options.env || process.env;
  const credentials = readResetCredentials(env);
  const settings = options.config || config;
  const connect = options.connectDB || connectDB;
  const closeConnection =
    options.closeConnection || (() => mongoose.disconnect());

  try {
    await connect(settings.mongoUri);
    return await applyPasswordReset(credentials, options);
  } finally {
    await closeConnection();
  }
}

async function main() {
  try {
    await runAdminPasswordReset();
    console.log("Admin password reset successfully.");
  } catch (error) {
    if (
      error instanceof AdminPasswordResetConfigurationError ||
      error instanceof AdminAccountNotFoundError ||
      error instanceof AdminRoleMismatchError ||
      error instanceof AdminAccountChangedError
    ) {
      console.error(error.message);
    } else {
      console.error(
        "Admin password reset failed due to a database or unexpected error.",
      );
    }
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  AdminAccountChangedError,
  AdminAccountNotFoundError,
  AdminPasswordResetConfigurationError,
  AdminRoleMismatchError,
  readResetCredentials,
  resetAdminPassword,
  runAdminPasswordReset,
};
