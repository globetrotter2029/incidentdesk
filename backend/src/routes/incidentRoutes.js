const express = require("express");
const authenticate = require("../middleware/authenticate");
const requireRole = require("../middleware/requireRole");
const { csrfProtection } = require("../middleware/csrf");
const {
  createIncidentController,
  listIncidentController,
} = require("../controllers/incidentController");

function createIncidentRouter(options = {}) {
  const router = express.Router();

  router.get(
    "/",
    authenticate({ UserModel: options.UserModel }),
    requireRole("engineer", "admin"),
    listIncidentController(options),
  );

  router.post(
    "/",
    csrfProtection,
    authenticate({ UserModel: options.UserModel }),
    requireRole("engineer", "admin"),
    createIncidentController(options),
  );

  return router;
}

const router = createIncidentRouter();

module.exports = router;
module.exports.createIncidentRouter = createIncidentRouter;
