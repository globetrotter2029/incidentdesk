const jwt = require("jsonwebtoken");
const config = require("../config/env");
const authService = require("../services/authService");
const {
  csrfCookieOptions,
  createCsrfToken,
} = require("../middleware/csrf");
const {
  RegistrationValidationError,
  DuplicateEmailError,
  InvalidCredentialsError,
} = authService;

const jwtCookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: config.cookieSecure,
  path: "/",
};

function sendServerError(res) {
  return res.status(500).json({
    error: {
      code: "SERVER_ERROR",
      message: "An unexpected server error occurred.",
    },
  });
}

async function register(req, res) {
  try {
    const user = await authService.register(req.body);
    return res.status(201).json({ data: { user } });
  } catch (error) {
    if (error instanceof RegistrationValidationError) {
      return res.status(error.statusCode).json({
        error: {
          code: error.code,
          message: error.message,
          details: Object.entries(error.errors).map(([field, message]) => ({
            field,
            message,
          })),
        },
      });
    }

    if (error instanceof DuplicateEmailError) {
      return res.status(error.statusCode).json({
        error: {
          code: error.code,
          message: error.message,
        },
      });
    }

    return sendServerError(res);
  }
}

async function login(req, res) {
  try {
    const user = await authService.login(req.body);
    const userId = user.id;
    const token = jwt.sign(
      { sub: userId, role: user.role },
      config.jwtSecret,
      {
        algorithm: "HS256",
        expiresIn: config.jwtExpiresIn,
      },
    );

    res.cookie("token", token, jwtCookieOptions);
    return res.status(200).json({ data: { user } });
  } catch (error) {
    if (error instanceof InvalidCredentialsError) {
      return res.status(error.statusCode).json({
        error: {
          code: error.code,
          message: error.message,
        },
      });
    }

    return sendServerError(res);
  }
}

function logout(req, res) {
  res.cookie("token", "", {
    ...jwtCookieOptions,
    expires: new Date(0),
    maxAge: 0,
  });
  res.cookie("csrfToken", "", {
    ...csrfCookieOptions(config),
    expires: new Date(0),
    maxAge: 0,
  });
  return res.status(204).send();
}

function csrf(req, res) {
  const csrfToken = createCsrfToken();

  res.cookie("csrfToken", csrfToken, csrfCookieOptions(config));
  return res.status(200).json({
    data: {
      csrfToken,
    },
  });
}

function me(req, res) {
  return res.status(200).json({
    data: {
      user: authService.serializePublicUser(req.user),
    },
  });
}

module.exports = {
  register,
  login,
  logout,
  csrf,
  me,
};
