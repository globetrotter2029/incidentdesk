const path = require("node:path");

require("dotenv").config({
  path: path.resolve(__dirname, "..", "..", ".env"),
});

const requiredVariables = [
  "MONGODB_URI",
  "JWT_SECRET",
  "CLIENT_URL",
  "NODE_ENV",
];

const missingVariables = requiredVariables.filter((name) => {
  return !process.env[name] || !process.env[name].trim();
});

if (missingVariables.length > 0) {
  throw new Error(
    `Missing required environment variables: ${missingVariables.join(", ")}`,
  );
}

const jwtSecret = process.env.JWT_SECRET.trim();
const knownJwtSecretPlaceholders = [
  "replace-with-a-long-random-secret",
  "your-jwt-secret",
  "change-me",
];

if (
  jwtSecret.length < 32 ||
  knownJwtSecretPlaceholders.includes(jwtSecret.toLowerCase())
) {
  throw new Error(
    "JWT_SECRET must be at least 32 characters and must not be a placeholder.",
  );
}

let clientUrl;

try {
  clientUrl = new URL(process.env.CLIENT_URL.trim());
} catch {
  throw new Error("CLIENT_URL must be a valid URL.");
}

if (!["http:", "https:"].includes(clientUrl.protocol)) {
  throw new Error("CLIENT_URL must use the http or https protocol.");
}

const nodeEnv = process.env.NODE_ENV.trim();
const allowedNodeEnvironments = ["development", "test", "production"];

if (!allowedNodeEnvironments.includes(nodeEnv)) {
  throw new Error(
    "NODE_ENV must be development, test, or production.",
  );
}

let port = 5000;

if (process.env.PORT !== undefined) {
  const portValue = process.env.PORT.trim();

  if (!/^\d+$/.test(portValue)) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  port = Number(portValue);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
}

const jwtExpiresInValue =
  process.env.JWT_EXPIRES_IN
    ? process.env.JWT_EXPIRES_IN.trim()
    : "1h";

function parseJwtLifetime(value) {
  if (/^\d+$/.test(value)) {
    const seconds = Number(value);
    return seconds > 0 && seconds <= 3600 ? seconds : null;
  }

  const match = /^([1-9]\d*)(s|m|h)$/.exec(value);

  if (!match) {
    return null;
  }

  const amount = Number(match[1]);
  const unit = match[2];
  const seconds =
    unit === "s"
      ? amount
      : unit === "m"
        ? amount * 60
        : amount * 60 * 60;

  return seconds > 0 && seconds <= 3600 ? seconds : null;
}

const jwtLifetimeSeconds = parseJwtLifetime(jwtExpiresInValue);

if (jwtLifetimeSeconds === null) {
  throw new Error(
    "JWT_EXPIRES_IN must be a positive duration of 1 hour or less.",
  );
}

module.exports = {
  mongoUri: process.env.MONGODB_URI.trim(),
  jwtSecret,
  jwtExpiresIn: jwtLifetimeSeconds,
  clientUrl: clientUrl.toString().replace(/\/$/, ""),
  cookieSecure:
    nodeEnv === "production" ||
    process.env.COOKIE_SECURE === "true",
  nodeEnv,
  port,
};
