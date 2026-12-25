const incidentService = require("../services/incidentService");

function sendError(res, error) {
  if (error instanceof incidentService.IncidentValidationError) {
    return res.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        details: error.errors,
      },
    });
  }

  if (
    error instanceof incidentService.InvalidAssigneeIdError ||
    error instanceof incidentService.AssigneeNotFoundError ||
    error instanceof incidentService.AssigneeNotEngineerError
  ) {
    return res.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
  }

  return res.status(500).json({
    error: {
      code: "SERVER_ERROR",
      message: "An unexpected server error occurred.",
    },
  });
}

function createIncidentController(options = {}) {
  return async function create(req, res) {
    try {
      const incident = await incidentService.createIncident(
        req.body,
        req.user,
        options,
      );
      return res.status(201).json({ data: incident });
    } catch (error) {
      return sendError(res, error);
    }
  };
}

function listIncidentController(options = {}) {
  return async function list(req, res) {
    try {
      const result = await incidentService.listIncidents(req.query, options);
      return res.status(200).json({
        data: result.data,
        meta: result.meta,
      });
    } catch (error) {
      if (error instanceof incidentService.IncidentQueryError) {
        return res.status(error.statusCode).json({
          error: {
            code: error.code,
            message: error.message,
            details: error.details,
          },
        });
      }

      return sendError(res, error);
    }
  };
}

module.exports = {
  createIncidentController,
  listIncidentController,
};
