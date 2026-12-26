const bcrypt = require("bcryptjs");
const User = require("../models/User");
const { validateRegistration } = require("../validators/authValidators");

class RegistrationValidationError extends Error {
  constructor(errors) {
    super("Registration data is invalid.");
    this.name = "RegistrationValidationError";
    this.code = "VALIDATION_ERROR";
    this.statusCode = 422;
    this.errors = errors;
  }
}

class DuplicateEmailError extends Error {
  constructor() {
    super("A user with this email already exists.");
    this.name = "DuplicateEmailError";
    this.code = "EMAIL_ALREADY_EXISTS";
    this.statusCode = 409;
  }
}

class InvalidCredentialsError extends Error {
  constructor() {
    super("Invalid email or password.");
    this.name = "InvalidCredentialsError";
    this.code = "INVALID_CREDENTIALS";
    this.statusCode = 401;
  }
}

function serializePublicUser(user) {
  if (!user) {
    return null;
  }

  const plainUser =
    typeof user.toObject === "function" ? user.toObject() : { ...user };

  return {
    id: plainUser._id ? String(plainUser._id) : plainUser.id,
    name: plainUser.name,
    email: plainUser.email,
    role: plainUser.role,
    createdAt: plainUser.createdAt,
    updatedAt: plainUser.updatedAt,
  };
}

async function register(input, options = {}) {
  const validation = validateRegistration(input);

  if (!validation.isValid) {
    throw new RegistrationValidationError(validation.errors);
  }

  const UserModel = options.UserModel || User;
  const normalizedEmail = validation.value.email;

  const existingUser = await UserModel.findOne({ email: normalizedEmail });

  if (existingUser) {
    throw new DuplicateEmailError();
  }

  const passwordHash = await bcrypt.hash(validation.value.password, 12);

  try {
    const user = await UserModel.create({
      name: validation.value.name,
      email: normalizedEmail,
      passwordHash,
      role: "engineer",
    });

    return serializePublicUser(user);
  } catch (error) {
    if (error && error.code === 11000) {
      throw new DuplicateEmailError();
    }

    throw error;
  }
}

async function login(input, options = {}) {
  const email =
    typeof input?.email === "string"
      ? input.email.trim().toLowerCase()
      : "";
  const password =
    typeof input?.password === "string" ? input.password : "";

  if (!email || !password) {
    throw new InvalidCredentialsError();
  }

  const UserModel = options.UserModel || User;
  const query = UserModel.findOne({ email });
  const user =
    query && typeof query.select === "function"
      ? await query.select("+passwordHash")
      : await query;

  if (!user || !user.passwordHash) {
    throw new InvalidCredentialsError();
  }

  const passwordMatches = await bcrypt.compare(
    password,
    user.passwordHash,
  );

  if (!passwordMatches) {
    throw new InvalidCredentialsError();
  }

  return serializePublicUser(user);
}

module.exports = {
  register,
  login,
  serializePublicUser,
  RegistrationValidationError,
  DuplicateEmailError,
  InvalidCredentialsError,
};
