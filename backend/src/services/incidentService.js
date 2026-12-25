const mongoose = require("mongoose");
const Incident = require("../models/Incident");
const User = require("../models/User");
const IncidentEvent = require("../models/IncidentEvent");
const { serializePublicUser } = require("./authService");

class IncidentValidationError extends Error {
  constructor(errors) {
    super("Incident data is invalid.");
    this.name = "IncidentValidationError";
    this.code = "VALIDATION_ERROR";
    this.statusCode = 422;
    this.errors = errors;
  }
}

class InvalidAssigneeIdError extends Error {
  constructor() {
    super("Assignee must be a valid MongoDB ObjectId.");
    this.name = "InvalidAssigneeIdError";
    this.code = "INVALID_ID";
    this.statusCode = 400;
  }
}

class AssigneeNotFoundError extends Error {
  constructor() {
    super("The assignee was not found.");
    this.name = "AssigneeNotFoundError";
    this.code = "ASSIGNEE_NOT_FOUND";
    this.statusCode = 404;
  }
}

class AssigneeNotEngineerError extends Error {
  constructor() {
    super("The assignee must be an engineer.");
    this.name = "AssigneeNotEngineerError";
    this.code = "ASSIGNEE_NOT_ENGINEER";
    this.statusCode = 422;
  }
}

const SEVERITIES = ["SEV1", "SEV2", "SEV3", "SEV4"];
const FORBIDDEN_FIELDS = [
  "status",
  "creator",
  "rootCause",
  "fix",
  "prevention",
  "resolvedAt",
  "closedAt",
];
const ALLOWED_FIELDS = [
  "title",
  "description",
  "service",
  "severity",
  "assignee",
];
const STATUSES = ["Open", "Investigating", "Resolved", "Closed"];
const SORT_VALUES = [
  "createdAt",
  "-createdAt",
  "updatedAt",
  "-updatedAt",
  "severity",
  "-severity",
];

class IncidentQueryError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = "IncidentQueryError";
    this.code = "VALIDATION_ERROR";
    this.statusCode = 400;
    this.details = details;
  }
}

class InvalidIncidentIdError extends Error {
  constructor() {
    super("Incident must be a valid MongoDB ObjectId.");
    this.name = "InvalidIncidentIdError";
    this.code = "INVALID_ID";
    this.statusCode = 400;
  }
}

class IncidentNotFoundError extends Error {
  constructor() {
    super("The incident was not found.");
    this.name = "IncidentNotFoundError";
    this.code = "INCIDENT_NOT_FOUND";
    this.statusCode = 404;
  }
}

class DeletionTransactionError extends Error {
  constructor(message = "Incident deletion failed and was rolled back.") {
    super(message);
    this.name = "DeletionTransactionError";
    this.code = "DELETE_TRANSACTION_FAILED";
    this.statusCode = 500;
  }
}

class InvalidStatusError extends Error {
  constructor() {
    super("Status must be Open, Investigating, Resolved, or Closed.");
    this.name = "InvalidStatusError";
    this.code = "INVALID_STATUS";
    this.statusCode = 422;
  }
}

class InvalidStatusTransitionError extends Error {
  constructor() {
    super("The requested status transition is invalid.");
    this.name = "InvalidStatusTransitionError";
    this.code = "INVALID_STATUS_TRANSITION";
    this.statusCode = 409;
  }
}

class IncompletePostmortemError extends Error {
  constructor(fields) {
    super("A complete postmortem is required before closing the incident.");
    this.name = "IncompletePostmortemError";
    this.code = "INCOMPLETE_POSTMORTEM";
    this.statusCode = 422;
    this.details = fields.map((field) => ({
      field,
      message: `${field} must contain non-whitespace text.`,
    }));
  }
}

class StatusTransactionError extends Error {
  constructor(message = "Status update failed and was rolled back.") {
    super(message);
    this.name = "StatusTransactionError";
    this.code = "STATUS_TRANSACTION_FAILED";
    this.statusCode = 500;
  }
}

class CommentTransactionError extends Error {
  constructor(message = "Comment creation failed and was rolled back.") {
    super(message);
    this.name = "CommentTransactionError";
    this.code = "COMMENT_TRANSACTION_FAILED";
    this.statusCode = 500;
  }
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parsePositiveInteger(value, field, defaultValue, maximum) {
  if (value === undefined) {
    return defaultValue;
  }

  if (
    typeof value !== "string" ||
    !/^\d+$/.test(value)
  ) {
    throw new IncidentQueryError(`${field} must be an integer.`, [
      { field, message: `${field} must be an integer.` },
    ]);
  }

  const parsed = Number(value);

  if (
    !Number.isInteger(parsed) ||
    parsed < 1 ||
    (maximum !== undefined && parsed > maximum)
  ) {
    const message =
      maximum === undefined
        ? `${field} must be at least 1.`
        : `${field} must be between 1 and ${maximum}.`;

    throw new IncidentQueryError(message, [
      { field, message },
    ]);
  }

  return parsed;
}

function buildListSort(sort) {
  switch (sort) {
    case "createdAt":
      return { createdAt: 1, _id: -1 };
    case "-updatedAt":
      return { updatedAt: -1, createdAt: -1, _id: -1 };
    case "updatedAt":
      return { updatedAt: 1, createdAt: -1, _id: -1 };
    case "severity":
      return { severity: 1, createdAt: -1, _id: -1 };
    case "-severity":
      return { severity: -1, createdAt: -1, _id: -1 };
    case "-createdAt":
    default:
      return { createdAt: -1, _id: -1 };
  }
}

function validateListQuery(query = {}) {
  const details = [];
  const filter = {};
  const allowedQueryFields = [
    "search",
    "severity",
    "status",
    "service",
    "assignee",
    "page",
    "limit",
    "sort",
  ];

  for (const field of Object.keys(query)) {
    if (!allowedQueryFields.includes(field)) {
      details.push({
        field,
        message: `${field} is not a supported query parameter.`,
      });
    }
  }

  if (query.search !== undefined) {
    if (typeof query.search !== "string" || query.search.trim() === "") {
      details.push({
        field: "search",
        message: "search must be a non-empty string.",
      });
    } else {
      const search = escapeRegex(query.search.trim());
      filter.$or = [
        { title: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
      ];
    }
  }

  if (query.severity !== undefined) {
    if (!SEVERITIES.includes(query.severity)) {
      details.push({
        field: "severity",
        message: "Severity must be SEV1, SEV2, SEV3, or SEV4.",
      });
    } else {
      filter.severity = query.severity;
    }
  }

  if (query.status !== undefined) {
    if (!STATUSES.includes(query.status)) {
      details.push({
        field: "status",
        message: "Status must be Open, Investigating, Resolved, or Closed.",
      });
    } else {
      filter.status = query.status;
    }
  }

  if (query.service !== undefined) {
    if (typeof query.service !== "string" || query.service.trim() === "") {
      details.push({
        field: "service",
        message: "service must be a non-empty string.",
      });
    } else {
      filter.service = query.service.trim();
    }
  }

  if (query.assignee !== undefined) {
    if (query.assignee === "unassigned") {
      filter.assignee = null;
    } else if (
      typeof query.assignee !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(query.assignee)
    ) {
      details.push({
        field: "assignee",
        message: "assignee must be a valid MongoDB ObjectId or unassigned.",
      });
    } else {
      filter.assignee = new mongoose.Types.ObjectId(query.assignee);
    }
  }

  let page;
  let limit;

  try {
    page = parsePositiveInteger(query.page, "page", 1);
  } catch (error) {
    details.push(...error.details);
  }

  try {
    limit = parsePositiveInteger(query.limit, "limit", 20, 100);
  } catch (error) {
    details.push(...error.details);
  }

  const sort = query.sort === undefined ? "-createdAt" : query.sort;

  if (typeof sort !== "string" || !SORT_VALUES.includes(sort)) {
    details.push({
      field: "sort",
      message: "sort is not supported.",
    });
  }

  if (details.length > 0) {
    throw new IncidentQueryError("One or more query parameters are invalid.", details);
  }

  return {
    filter,
    page,
    limit,
    sort: buildListSort(sort),
  };
}

async function executeIncidentQuery(IncidentModel, filter, sort, page, limit) {
  const findResult = IncidentModel.find(filter);

  if (findResult && typeof findResult.populate === "function") {
    findResult.populate("assignee", "name email role");
    findResult.populate("creator", "name email role");
  }

  if (findResult && typeof findResult.sort === "function") {
    findResult.sort(sort);
  }

  if (findResult && typeof findResult.skip === "function") {
    findResult.skip((page - 1) * limit);
  }

  if (findResult && typeof findResult.limit === "function") {
    findResult.limit(limit);
  }

  const incidents = await findResult;

  return Array.isArray(incidents) ? incidents : [];
}

async function listIncidents(query = {}, options = {}) {
  const validated = validateListQuery(query);
  const IncidentModel = options.IncidentModel || Incident;
  const UserModel = options.UserModel || User;

  if (
    validated.filter.assignee &&
    typeof validated.filter.assignee === "object"
  ) {
    const assigneeId = validated.filter.assignee.toString();
    const assigneeUser = await UserModel.findById(assigneeId);

    if (!assigneeUser) {
      throw new AssigneeNotFoundError();
    }

    if (assigneeUser.role !== "engineer") {
      throw new AssigneeNotEngineerError();
    }
  }

  const [incidents, total] = await Promise.all([
    executeIncidentQuery(
      IncidentModel,
      validated.filter,
      validated.sort,
      validated.page,
      validated.limit,
    ),
    typeof IncidentModel.countDocuments === "function"
      ? IncidentModel.countDocuments(validated.filter)
      : Promise.resolve(0),
  ]);

  const serialized = incidents.map((incident) =>
    serializeIncident(
      incident,
      incident.assignee &&
      typeof incident.assignee === "object"
        ? incident.assignee
        : null,
      incident.creator &&
      typeof incident.creator === "object"
        ? incident.creator
        : null,
    ),
  );

  return {
    data: serialized,
    meta: {
      page: validated.page,
      limit: validated.limit,
      total,
      pages: total === 0 ? 0 : Math.ceil(total / validated.limit),
    },
  };
}

function validateCreateIncident(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      isValid: false,
      errors: [
        { field: "body", message: "Request body must be a JSON object." },
      ],
      value: null,
    };
  }

  const errors = [];

  for (const field of FORBIDDEN_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(input, field)) {
      errors.push({
        field,
        message: `${field} cannot be set during incident creation.`,
      });
    }
  }

  for (const field of Object.keys(input)) {
    if (!ALLOWED_FIELDS.includes(field)) {
      errors.push({
        field,
        message: `${field} is not allowed during incident creation.`,
      });
    }
  }

  const title =
    typeof input.title === "string" ? input.title.trim() : "";
  const description =
    typeof input.description === "string" ? input.description.trim() : "";
  const service =
    typeof input.service === "string" ? input.service.trim() : "";
  const severity =
    typeof input.severity === "string" ? input.severity.trim() : "";

  if (!title) {
    errors.push({ field: "title", message: "Title is required." });
  } else if (title.length > 200) {
    errors.push({
      field: "title",
      message: "Title must not exceed 200 characters.",
    });
  }

  if (!description) {
    errors.push({
      field: "description",
      message: "Description is required.",
    });
  } else if (description.length > 10000) {
    errors.push({
      field: "description",
      message: "Description must not exceed 10000 characters.",
    });
  }

  if (!service) {
    errors.push({ field: "service", message: "Service is required." });
  } else if (service.length > 100) {
    errors.push({
      field: "service",
      message: "Service must not exceed 100 characters.",
    });
  }

  if (!severity) {
    errors.push({ field: "severity", message: "Severity is required." });
  } else if (!SEVERITIES.includes(severity)) {
    errors.push({
      field: "severity",
      message: "Severity must be SEV1, SEV2, SEV3, or SEV4.",
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    value: {
      title,
      description,
      service,
      severity,
      assignee: input.assignee,
    },
  };
}

function serializeIncident(incident, assigneeUser, creatorUser) {
  const plainIncident =
    typeof incident.toObject === "function"
      ? incident.toObject()
      : { ...incident };

  return {
    id: plainIncident._id ? String(plainIncident._id) : plainIncident.id,
    title: plainIncident.title,
    description: plainIncident.description,
    service: plainIncident.service,
    severity: plainIncident.severity,
    status: plainIncident.status || "Open",
    assignee: assigneeUser ? serializePublicUser(assigneeUser) : null,
    creator: serializePublicUser(creatorUser),
    rootCause: plainIncident.rootCause || "",
    fix: plainIncident.fix || "",
    prevention: plainIncident.prevention || "",
    resolvedAt: plainIncident.resolvedAt || null,
    closedAt: plainIncident.closedAt || null,
    createdAt: plainIncident.createdAt,
    updatedAt: plainIncident.updatedAt,
  };
}

async function createIncident(input, authenticatedUser, options = {}) {
  const validation = validateCreateIncident(input);

  if (!validation.isValid) {
    throw new IncidentValidationError(validation.errors);
  }

  const IncidentModel = options.IncidentModel || Incident;
  const UserModel = options.UserModel || User;
  let assigneeUser = null;
  const assignee = validation.value.assignee;

  if (assignee !== undefined && assignee !== null) {
    if (
      typeof assignee !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(assignee) ||
      !mongoose.Types.ObjectId.isValid(assignee)
    ) {
      throw new InvalidAssigneeIdError();
    }

    assigneeUser = await UserModel.findById(assignee);

    if (!assigneeUser) {
      throw new AssigneeNotFoundError();
    }

    if (assigneeUser.role !== "engineer") {
      throw new AssigneeNotEngineerError();
    }
  }

  const incident = await IncidentModel.create({
    title: validation.value.title,
    description: validation.value.description,
    service: validation.value.service,
    severity: validation.value.severity,
    status: "Open",
    assignee: assigneeUser ? assigneeUser._id || assignee : null,
    creator: authenticatedUser._id || authenticatedUser.id,
  });

  return serializeIncident(incident, assigneeUser, authenticatedUser);
}

function validateIncidentId(id) {
  if (
    typeof id !== "string" ||
    !/^[a-fA-F0-9]{24}$/.test(id) ||
    !mongoose.Types.ObjectId.isValid(id)
  ) {
    throw new InvalidIncidentIdError();
  }
}

function serializeTimelineEvent(event) {
  const plainEvent =
    typeof event.toObject === "function"
      ? event.toObject()
      : { ...event };
  const actor =
    plainEvent.actor && typeof plainEvent.actor === "object"
      ? plainEvent.actor
      : null;

  const result = {
    id: plainEvent._id ? String(plainEvent._id) : plainEvent.id,
    type: plainEvent.type,
  };

  if (plainEvent.type === "comment") {
    result.comment = plainEvent.comment;
  }

  if (plainEvent.type === "status") {
    result.previousStatus = plainEvent.previousStatus;
    result.newStatus = plainEvent.newStatus;
  }

  result.actor = actor
    ? {
        id: actor._id ? String(actor._id) : actor.id,
        name: actor.name,
        role: actor.role,
      }
    : null;
  result.createdAt = plainEvent.createdAt;

  return result;
}

function validateIncidentComment(input) {
  const errors = [];

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    errors.push({
      field: "body",
      message: "Request body must be a JSON object.",
    });
    return { isValid: false, errors, comment: "" };
  }

  for (const field of Object.keys(input)) {
    if (field !== "comment") {
      errors.push({
        field,
        message: `${field} is not allowed.`,
      });
    }
  }

  const comment =
    typeof input.comment === "string" ? input.comment.trim() : "";

  if (typeof input.comment !== "string" || comment === "") {
    errors.push({
      field: "comment",
      message: "comment must contain non-whitespace text.",
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    comment,
  };
}

function validatePostmortemUpdate(input) {
  const errors = [];
  const updates = {};
  const allowedFields = ["rootCause", "fix", "prevention"];

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      isValid: false,
      errors: [{
        field: "body",
        message: "Request body must be a JSON object.",
      }],
      updates,
    };
  }

  for (const field of Object.keys(input)) {
    if (!allowedFields.includes(field)) {
      errors.push({
        field,
        message: `${field} is not allowed.`,
      });
      continue;
    }

    if (typeof input[field] !== "string") {
      errors.push({
        field,
        message: `${field} must be a string.`,
      });
      continue;
    }

    updates[field] = input[field].trim();
  }

  if (Object.keys(input).length === 0) {
    errors.push({
      field: "body",
      message: "At least one postmortem field must be supplied.",
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    updates,
  };
}

async function createIncidentComment(id, input, actorUser, options = {}) {
  validateIncidentId(id);

  const validation = validateIncidentComment(input);
  if (!validation.isValid) {
    throw new IncidentValidationError(validation.errors);
  }

  const IncidentModel = options.IncidentModel || Incident;
  const IncidentEventModel =
    options.IncidentEventModel || IncidentEvent;
  const startSession =
    options.startSession ||
    (() => mongoose.startSession());

  if (
    typeof IncidentModel.findByIdAndUpdate !== "function" ||
    typeof IncidentEventModel.create !== "function"
  ) {
    throw new CommentTransactionError();
  }

  let session;
  try {
    session = await startSession();
  } catch {
    throw new CommentTransactionError(
      "Comment creation requires a MongoDB transaction.",
    );
  }

  if (!session || typeof session.withTransaction !== "function") {
    if (session && typeof session.endSession === "function") {
      try {
        await session.endSession();
      } catch (cleanupError) {
        console.error(
          "Failed to end MongoDB session after comment transaction setup failure:",
          cleanupError,
        );
      }
    }
    throw new CommentTransactionError(
      "Comment creation requires a MongoDB transaction.",
    );
  }

  let timelineEvent;
  let operationError = null;
  let transactionCommitted = false;

  try {
    await session.withTransaction(async () => {
      const incidentQuery = IncidentModel.findById(id);
      if (
        incidentQuery &&
        typeof incidentQuery.session === "function"
      ) {
        incidentQuery.session(session);
      }
      const incident = await incidentQuery;

      if (!incident) {
        throw new IncidentNotFoundError();
      }

      const updatedIncident = await IncidentModel.findByIdAndUpdate(
        id,
        { $set: { updatedAt: new Date() } },
        {
          new: true,
          runValidators: true,
          session,
        },
      );

      if (!updatedIncident) {
        throw new IncidentNotFoundError();
      }

      const eventData = {
        incident: id,
        actor: actorUser._id || actorUser.id,
        type: "comment",
        comment: validation.comment,
      };
      const createdEvents = await IncidentEventModel.create(
        [eventData],
        { session },
      );
      timelineEvent = Array.isArray(createdEvents)
        ? createdEvents[0]
        : createdEvents;

      if (!timelineEvent) {
        throw new CommentTransactionError();
      }
    });
    transactionCommitted = true;
  } catch (error) {
    operationError = error;
  } finally {
    if (typeof session.endSession === "function") {
      try {
        await session.endSession();
      } catch (cleanupError) {
        console.error(
          "Failed to end MongoDB session after incident comment transaction:",
          cleanupError,
        );
      }
    }
  }

  if (operationError) {
    if (
      operationError instanceof IncidentNotFoundError ||
      operationError instanceof CommentTransactionError
    ) {
      throw operationError;
    }
    throw new CommentTransactionError();
  }

  if (!transactionCommitted) {
    throw new CommentTransactionError();
  }

  const event =
    typeof timelineEvent.toObject === "function"
      ? timelineEvent.toObject()
      : timelineEvent;

  return serializeTimelineEvent({
    ...event,
    actor: actorUser,
  });
}

async function updateIncidentPostmortem(id, input, options = {}) {
  validateIncidentId(id);

  const validation = validatePostmortemUpdate(input);
  if (!validation.isValid) {
    throw new IncidentValidationError(validation.errors);
  }

  const IncidentModel = options.IncidentModel || Incident;
  const query = IncidentModel.findByIdAndUpdate(
    id,
    { $set: validation.updates },
    { new: true, runValidators: true },
  );
  const incident = await query;

  if (!incident) {
    throw new IncidentNotFoundError();
  }

  const plainIncident =
    typeof incident.toObject === "function"
      ? incident.toObject()
      : incident;

  return {
    id: plainIncident._id
      ? String(plainIncident._id)
      : plainIncident.id,
    rootCause: plainIncident.rootCause || "",
    fix: plainIncident.fix || "",
    prevention: plainIncident.prevention || "",
    updatedAt: plainIncident.updatedAt,
  };
}

async function populateIncidentQuery(query) {
  if (query && typeof query.populate === "function") {
    query.populate("assignee", "name email role");
    query.populate("creator", "name email role");
  }
  return await query;
}

async function getIncidentById(id, options = {}) {
  validateIncidentId(id);

  const IncidentModel = options.IncidentModel || Incident;
  const IncidentEventModel =
    options.IncidentEventModel || IncidentEvent;

  const incident = await populateIncidentQuery(
    IncidentModel.findById(id),
  );

  if (!incident) {
    throw new IncidentNotFoundError();
  }

  let eventQuery = IncidentEventModel.find({ incident: id });

  if (eventQuery && typeof eventQuery.populate === "function") {
    eventQuery.populate("actor", "name role");
  }
  if (eventQuery && typeof eventQuery.sort === "function") {
    eventQuery.sort({ createdAt: 1, _id: 1 });
  }

  const events = await eventQuery;
  const timeline = (Array.isArray(events) ? events : []).map(
    serializeTimelineEvent,
  );

  return {
    incident: serializeIncident(
      incident,
      incident.assignee &&
      typeof incident.assignee === "object"
        ? incident.assignee
        : null,
      incident.creator &&
      typeof incident.creator === "object"
        ? incident.creator
        : null,
    ),
    timeline,
  };
}

function validateIncidentUpdate(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return {
      isValid: false,
      errors: [
        { field: "body", message: "Request body must be a JSON object." },
      ],
      updates: {},
    };
  }

  const allowedFields = ["title", "description", "service", "severity", "assignee"];
  const forbiddenFields = [
    "status",
    "creator",
    "rootCause",
    "fix",
    "prevention",
    "resolvedAt",
    "closedAt",
    "createdAt",
    "updatedAt",
    "_id",
  ];
  const errors = [];
  const updates = {};
  let supportedFieldCount = 0;

  for (const field of forbiddenFields) {
    if (Object.prototype.hasOwnProperty.call(input, field)) {
      errors.push({
        field,
        message: `${field} cannot be modified through this endpoint.`,
      });
    }
  }

  for (const field of Object.keys(input)) {
    if (!allowedFields.includes(field)) {
      if (!forbiddenFields.includes(field)) {
        errors.push({
          field,
          message: `${field} is not allowed.`,
        });
      }
      continue;
    }

    supportedFieldCount += 1;

    if (field === "assignee") {
      if (input.assignee === null) {
        updates.assignee = null;
      } else if (
        typeof input.assignee !== "string" ||
        !/^[a-fA-F0-9]{24}$/.test(input.assignee) ||
        !mongoose.Types.ObjectId.isValid(input.assignee)
      ) {
        errors.push({
          field: "assignee",
          message: "assignee must be null or a valid MongoDB ObjectId.",
        });
      } else {
        updates.assignee = input.assignee;
      }
      continue;
    }

    if (typeof input[field] !== "string") {
      errors.push({
        field,
        message: `${field} must be a string.`,
      });
      continue;
    }

    const value = input[field].trim();

    if (field === "severity") {
      if (!SEVERITIES.includes(value)) {
        errors.push({
          field: "severity",
          message: "Severity must be SEV1, SEV2, SEV3, or SEV4.",
        });
      } else {
        updates.severity = value;
      }
      continue;
    }

    if (!value) {
      errors.push({
        field,
        message: `${field} must not be empty.`,
      });
      continue;
    }

    const maximum =
      field === "title"
        ? 200
        : field === "description"
          ? 10000
          : 100;

    if (value.length > maximum) {
      errors.push({
        field,
        message: `${field} must not exceed ${maximum} characters.`,
      });
      continue;
    }

    updates[field] = value;
  }

  if (supportedFieldCount === 0 && errors.length === 0) {
    errors.push({
      field: "body",
      message: "At least one supported field must be supplied.",
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
    updates,
  };
}

async function updateIncident(id, input, options = {}) {
  validateIncidentId(id);

  if (
    input &&
    typeof input === "object" &&
    !Array.isArray(input) &&
    Object.prototype.hasOwnProperty.call(input, "assignee") &&
    input.assignee !== null &&
    (
      typeof input.assignee !== "string" ||
      !/^[a-fA-F0-9]{24}$/.test(input.assignee) ||
      !mongoose.Types.ObjectId.isValid(input.assignee)
    )
  ) {
    throw new InvalidAssigneeIdError();
  }

  const validation = validateIncidentUpdate(input);
  if (!validation.isValid) {
    throw new IncidentValidationError(validation.errors);
  }

  const IncidentModel = options.IncidentModel || Incident;
  const UserModel = options.UserModel || User;

  if (validation.updates.assignee !== undefined) {
    if (validation.updates.assignee !== null) {
      const assigneeUser = await UserModel.findById(
        validation.updates.assignee,
      );

      if (!assigneeUser) {
        throw new AssigneeNotFoundError();
      }
      if (assigneeUser.role !== "engineer") {
        throw new AssigneeNotEngineerError();
      }
    }
  }

  const query = IncidentModel.findByIdAndUpdate(
    id,
    { $set: validation.updates },
    { new: true, runValidators: true },
  );

  const incident = await populateIncidentQuery(query);

  if (!incident) {
    throw new IncidentNotFoundError();
  }

  let assigneeUser = null;
  if (incident.assignee && typeof incident.assignee === "object") {
    assigneeUser = incident.assignee;
  }

  let creatorUser = null;
  if (incident.creator && typeof incident.creator === "object") {
    creatorUser = incident.creator;
  }

  return serializeIncident(incident, assigneeUser, creatorUser);
}

async function changeIncidentStatus(id, status, actorUser, options = {}) {
  validateIncidentId(id);

  if (
    !status ||
    typeof status !== "string" ||
    !STATUSES.includes(status)
  ) {
    throw new InvalidStatusError();
  }

  const IncidentModel = options.IncidentModel || Incident;
  const IncidentEventModel =
    options.IncidentEventModel || IncidentEvent;
  const startSession =
    options.startSession ||
    (() => mongoose.startSession());

  let session;

  try {
    session = await startSession();
  } catch {
    throw new StatusTransactionError(
      "Incident status update requires a MongoDB transaction.",
    );
  }

  if (!session || typeof session.withTransaction !== "function") {
    if (session && typeof session.endSession === "function") {
      try {
        await session.endSession();
      } catch (cleanupError) {
        console.error(
          "Failed to end MongoDB session after transaction setup failure:",
          cleanupError,
        );
      }
    }
    throw new StatusTransactionError(
      "Incident status update requires a MongoDB transaction.",
    );
  }

  let updatedIncident;
  let timelineEvent;
  let operationError = null;
  let transactionCommitted = false;

  try {
    await session.withTransaction(async () => {
      const incidentQuery = IncidentModel.findById(id);
      if (
        incidentQuery &&
        typeof incidentQuery.session === "function"
      ) {
        incidentQuery.session(session);
      }
      const incident = await incidentQuery;

      if (!incident) {
        throw new IncidentNotFoundError();
      }

      const previousStatus = incident.status;
      const allowedNext =
        previousStatus === "Open"
          ? ["Investigating"]
          : previousStatus === "Investigating"
            ? ["Resolved"]
            : previousStatus === "Resolved"
              ? ["Investigating", "Closed"]
              : [];

      if (!allowedNext.includes(status)) {
        throw new InvalidStatusTransitionError();
      }

      if (status === "Closed") {
        const incompleteFields = ["rootCause", "fix", "prevention"].filter(
          (field) =>
            typeof incident[field] !== "string" ||
            incident[field].trim() === "",
        );

        if (incompleteFields.length > 0) {
          throw new IncompletePostmortemError(incompleteFields);
        }
      }

      const now = new Date();
      const updates = {
        status,
        updatedAt: now,
      };

      if (status === "Resolved") {
        updates.resolvedAt = now;
      } else if (
        previousStatus === "Resolved" &&
        status === "Investigating"
      ) {
        updates.resolvedAt = null;
      }

      if (status === "Closed") {
        updates.closedAt = now;
      }

      const updateQuery = IncidentModel.findByIdAndUpdate(
        id,
        { $set: updates },
        {
          new: true,
          runValidators: true,
          session,
        },
      );

      if (
        updateQuery &&
        typeof updateQuery.populate === "function"
      ) {
        updateQuery.populate("assignee", "name email role");
        updateQuery.populate("creator", "name email role");
      }

      updatedIncident = await updateQuery;

      if (!updatedIncident) {
        throw new IncidentNotFoundError();
      }

      const eventData = {
        incident: id,
        actor: actorUser._id || actorUser.id,
        type: "status",
        previousStatus,
        newStatus: status,
        createdAt: now,
        updatedAt: now,
      };

      if (
        typeof IncidentEventModel.create === "function"
      ) {
        const createdEvents = await IncidentEventModel.create(
          [eventData],
          { session },
        );
        timelineEvent = Array.isArray(createdEvents)
          ? createdEvents[0]
          : createdEvents;
      } else {
        throw new StatusTransactionError(
          "Incident status update could not create the timeline event.",
        );
      }
    });
    transactionCommitted = true;

  } catch (error) {
    operationError = error;
  } finally {
    if (typeof session.endSession === "function") {
      try {
        await session.endSession();
      } catch (cleanupError) {
        console.error(
          "Failed to end MongoDB session after incident status transaction:",
          cleanupError,
        );
      }
    }
  }

  if (operationError) {
    if (
      operationError instanceof IncidentNotFoundError ||
      operationError instanceof InvalidStatusTransitionError ||
      operationError instanceof IncompletePostmortemError ||
      operationError instanceof InvalidStatusError ||
      operationError instanceof StatusTransactionError
    ) {
      throw operationError;
    }
    throw new StatusTransactionError();
  }

  if (!transactionCommitted) {
    throw new StatusTransactionError();
  }

  return {
      incident: serializeIncident(
        updatedIncident,
        updatedIncident.assignee &&
        typeof updatedIncident.assignee === "object"
          ? updatedIncident.assignee
          : null,
        updatedIncident.creator &&
        typeof updatedIncident.creator === "object"
          ? updatedIncident.creator
          : null,
      ),
      timelineEvent: serializeTimelineEvent(
        {
          ...timelineEvent,
          actor: actorUser,
        },
      ),
    };
}

async function deleteIncident(id, options = {}) {
  validateIncidentId(id);

  const IncidentModel = options.IncidentModel || Incident;
  const IncidentEventModel =
    options.IncidentEventModel || IncidentEvent;
  const startSession =
    options.startSession ||
    (() => mongoose.startSession());

  let session;

  try {
    session = await startSession();
  } catch (error) {
    throw new DeletionTransactionError(
      "Incident deletion requires a MongoDB transaction.",
    );
  }

  if (!session || typeof session.withTransaction !== "function") {
    if (session && typeof session.endSession === "function") {
      try {
        await session.endSession();
      } catch (cleanupError) {
        console.error(
          "Failed to end MongoDB session after deletion transaction setup failure:",
          cleanupError,
        );
      }
    }
    throw new DeletionTransactionError(
      "Incident deletion requires a MongoDB transaction.",
    );
  }

  try {
    await session.withTransaction(async () => {
      const incidentQuery = IncidentModel.findById(id);
      if (
        incidentQuery &&
        typeof incidentQuery.session === "function"
      ) {
        incidentQuery.session(session);
      }
      const incident = await incidentQuery;

      if (!incident) {
        throw new IncidentNotFoundError();
      }

      await IncidentEventModel.deleteMany(
        { incident: id },
        { session },
      );

      const deleteQuery = IncidentModel.findByIdAndDelete(
        id,
        { session },
      );

      if (
        deleteQuery &&
        typeof deleteQuery.session === "function"
      ) {
        deleteQuery.session(session);
      }
      const deletedIncident = await deleteQuery;

      if (!deletedIncident) {
        throw new IncidentNotFoundError();
      }
    });

    return { deleted: true };
  } catch (error) {
    if (error instanceof IncidentNotFoundError) {
      throw error;
    }
    throw new DeletionTransactionError(
      "Incident deletion failed and was rolled back.",
    );
  } finally {
    if (typeof session.endSession === "function") {
      try {
        await session.endSession();
      } catch (cleanupError) {
        console.error(
          "Failed to end MongoDB session after incident deletion transaction:",
          cleanupError,
        );
      }
    }
  }
}

module.exports = {
  createIncident,
  listIncidents,
  getIncidentById,
  updateIncident,
  createIncidentComment,
  updateIncidentPostmortem,
  changeIncidentStatus,
  deleteIncident,
  validateIncidentUpdate,
  serializeTimelineEvent,
  validateIncidentId,
  validateListQuery,
  buildListSort,
  validateCreateIncident,
  serializeIncident,
  IncidentValidationError,
  InvalidIncidentIdError,
  IncidentNotFoundError,
  DeletionTransactionError,
  InvalidStatusError,
  InvalidStatusTransitionError,
  IncompletePostmortemError,
  StatusTransactionError,
  CommentTransactionError,
  InvalidAssigneeIdError,
  AssigneeNotFoundError,
  AssigneeNotEngineerError,
  IncidentQueryError,
};
