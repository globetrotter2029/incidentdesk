const jwt = require("jsonwebtoken");
const config = require("../config/env");
const User = require("../models/User");

function authenticationError() {
  return {
    error: {
      code: "UNAUTHENTICATED",
      message: "Authentication is required.",
    },
  };
}

function authenticate(options = {}) {
  const UserModel = options.UserModel || User;

  return async function authenticateRequest(req, res, next) {
    const token = req.cookies?.token;

    if (!token) {
      return res.status(401).json(authenticationError());
    }

    let payload;

    try {
      payload = jwt.verify(token, config.jwtSecret, {
        algorithms: ["HS256"],
      });
    } catch {
      return res.status(401).json(authenticationError());
    }

    if (
      !payload ||
      typeof payload !== "object" ||
      Array.isArray(payload) ||
      typeof payload.sub !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(payload.sub)
    ) {
      return res.status(401).json(authenticationError());
    }

    try {
      const user = await UserModel.findById(payload.sub);

      if (!user) {
        return res.status(401).json(authenticationError());
      }

      req.user = user;
      return next();
    } catch {
      return res.status(500).json({
        error: {
          code: "SERVER_ERROR",
          message: "Unable to authenticate the user.",
        },
      });
    }
  };
}

module.exports = authenticate;
