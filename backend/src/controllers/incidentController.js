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
    error instanceof incidentService.InvalidIncidentIdError ||
    error instanceof incidentService.InvalidAssigneeIdError
  ) {
    const field =
      error instanceof incidentService.InvalidIncidentIdError
        ? "id"
        : "assignee";
    return res.status(error.statusCode).json({
      error: {
        code: "INVALID_ID",
        message: "One or more IDs are invalid.",
        details: [{
          field,
          message: `${field} must be a valid MongoDB ObjectId.`,
        }],
      },
    });
  }

  if (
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

  if (error instanceof incidentService.IncidentNotFoundError) {
    return res.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
  }

  if (
    error instanceof incidentService.DeletionTransactionError
  ) {
    return res.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
  }

  if (
    error instanceof incidentService.InvalidStatusError ||
    error instanceof incidentService.IncompletePostmortemError
  ) {
    return res.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details
          ? { details: error.details }
          : {}),
      },
    });
  }

  if (
    error instanceof incidentService.InvalidStatusTransitionError
  ) {
    return res.status(error.statusCode).json({
      error: {
        code: error.code,
        message: error.message,
      },
    });
  }

  if (
    error instanceof incidentService.StatusTransactionError ||
    error instanceof incidentService.CommentTransactionError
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

function getIncidentController(options = {}) {
  return async function getById(req, res) {
    try {
      const result = await incidentService.getIncidentById(
        req.params.id,
        options,
      );
      return res.status(200).json({ data: result });
    } catch (error) {
      return sendError(res, error);
    }
  };
}

function updateIncidentController(options = {}) {
  return async function update(req, res) {
    try {
      const incident = await incidentService.updateIncident(
        req.params.id,
        req.body,
        options,
      );
      return res.status(200).json({ data: incident });
    } catch (error) {
      return sendError(res, error);
    }
  };
}

function deleteIncidentController(options = {}) {
  return async function remove(req, res) {
    try {
      await incidentService.deleteIncident(req.params.id, options);
      return res.status(204).send();
    } catch (error) {
      return sendError(res, error);
    }
  };
}

function changeIncidentStatusController(options = {}) {
  return async function changeStatus(req, res) {
    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      Object.keys(req.body).length !== 1 ||
      !Object.prototype.hasOwnProperty.call(req.body, "status")
    ) {
      return res.status(422).json({
        error: {
          code: "INVALID_STATUS",
          message: "Request body must contain only a status field.",
        },
      });
    }

    try {
      const result = await incidentService.changeIncidentStatus(
        req.params.id,
        req.body.status,
        req.user,
        options,
      );
      return res.status(200).json({ data: result });
    } catch (error) {
      return sendError(res, error);
    }
  };
}

function createIncidentCommentController(options = {}) {
  return async function createComment(req, res) {
    try {
      const event = await incidentService.createIncidentComment(
        req.params.id,
        req.body,
        req.user,
        options,
      );
      return res.status(201).json({ data: event });
    } catch (error) {
      return sendError(res, error);
    }
  };
}

function updateIncidentPostmortemController(options = {}) {
  return async function updatePostmortem(req, res) {
    try {
      const incident = await incidentService.updateIncidentPostmortem(
        req.params.id,
        req.body,
        options,
      );
      return res.status(200).json({ data: incident });
    } catch (error) {
      return sendError(res, error);
    }
  };
}

module.exports = {
  createIncidentController,
  listIncidentController,
  getIncidentController,
  updateIncidentController,
  deleteIncidentController,
  changeIncidentStatusController,
  createIncidentCommentController,
  updateIncidentPostmortemController,
};
