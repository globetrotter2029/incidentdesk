const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const config = require("../config/env");
const connectDB = require("../config/db");
const User = require("../models/User");
const { validateRegistration } = require("../validators/authValidators");
const { serializePublicUser } = require("../services/authService");

const BCRYPT_COST = 12;

class AdminSeedConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = "AdminSeedConfigurationError";
  }
}

class AdminAlreadyExistsError extends Error {
  constructor() {
    super("An account with this email already exists; no changes were made.");
    this.name = "AdminAlreadyExistsError";
  }
}

function readAdminCredentials(env = process.env) {
  const required = ["ADMIN_NAME", "ADMIN_EMAIL", "ADMIN_PASSWORD"];
  const missing = required.filter(
    (name) => typeof env[name] !== "string" || env[name].trim() === "",
  );

  if (missing.length > 0) {
    throw new AdminSeedConfigurationError(
      `Missing required environment variables: ${missing.join(", ")}.`,
    );
  }

  const validation = validateRegistration({
    name: env.ADMIN_NAME,
    email: env.ADMIN_EMAIL,
    password: env.ADMIN_PASSWORD,
  });

  if (!validation.isValid) {
    const fieldNames = {
      name: "ADMIN_NAME",
      email: "ADMIN_EMAIL",
      password: "ADMIN_PASSWORD",
    };
    const details = Object.entries(validation.errors)
      .map(([field, message]) => `${fieldNames[field]}: ${message}`)
      .join(" ");
    throw new AdminSeedConfigurationError(
      `Admin environment configuration is invalid. ${details}`,
    );
  }

  return validation.value;
}

async function createAdminAccount(
  env = process.env,
  { UserModel = User, bcryptImpl = bcrypt } = {},
) {
  const credentials = readAdminCredentials(env);
  const existingUser = await UserModel.findOne({
    email: credentials.email,
  });

  if (existingUser) {
    throw new AdminAlreadyExistsError();
  }

  const passwordHash = await bcryptImpl.hash(
    credentials.password,
    BCRYPT_COST,
  );

  let user;
  try {
    user = await UserModel.create({
      name: credentials.name,
      email: credentials.email,
      passwordHash,
      role: "admin",
    });
  } catch (error) {
    if (error && error.code === 11000) {
      throw new AdminAlreadyExistsError();
    }
    throw error;
  }

  return serializePublicUser(user);
}

async function runAdminSeed(options = {}) {
  const settings = options.config || config;
  const connect = options.connectDB || connectDB;
  const closeConnection =
    options.closeConnection || (() => mongoose.disconnect());

  try {
    await connect(settings.mongoUri);
    const user = await createAdminAccount(options.env || process.env, options);
    console.log("Admin account created successfully.");
    return user;
  } finally {
    await closeConnection();
  }
}

async function main() {
  try {
    await runAdminSeed();
  } catch (error) {
    if (
      error instanceof AdminSeedConfigurationError ||
      error instanceof AdminAlreadyExistsError
    ) {
      console.error(error.message);
    } else {
      console.error(
        "Admin seed failed due to a database or unexpected error.",
      );
    }
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  AdminAlreadyExistsError,
  AdminSeedConfigurationError,
  createAdminAccount,
  readAdminCredentials,
  runAdminSeed,
};
