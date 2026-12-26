const express = require("express");
const authenticate = require("../middleware/authenticate");
const requireRole = require("../middleware/requireRole");
const { csrfProtection } = require("../middleware/csrf");
const {
  createIncidentController,
  listIncidentController,
  getIncidentController,
  updateIncidentController,
  deleteIncidentController,
  changeIncidentStatusController,
  createIncidentCommentController,
  updateIncidentPostmortemController,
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

  router.get(
    "/:id",
    authenticate({ UserModel: options.UserModel }),
    requireRole("engineer", "admin"),
    getIncidentController(options),
  );

  router.patch(
    "/:id",
    csrfProtection,
    authenticate({ UserModel: options.UserModel }),
    requireRole("engineer", "admin"),
    updateIncidentController(options),
  );

  router.patch(
    "/:id/status",
    csrfProtection,
    authenticate({ UserModel: options.UserModel }),
    requireRole("engineer", "admin"),
    changeIncidentStatusController(options),
  );

  router.post(
    "/:id/comments",
    csrfProtection,
    authenticate({ UserModel: options.UserModel }),
    requireRole("engineer", "admin"),
    createIncidentCommentController(options),
  );

  router.patch(
    "/:id/postmortem",
    csrfProtection,
    authenticate({ UserModel: options.UserModel }),
    requireRole("engineer", "admin"),
    updateIncidentPostmortemController(options),
  );

  router.delete(
    "/:id",
    csrfProtection,
    authenticate({ UserModel: options.UserModel }),
    requireRole("admin"),
    deleteIncidentController(options),
  );

  return router;
}

const router = createIncidentRouter();

module.exports = router;
module.exports.createIncidentRouter = createIncidentRouter;
