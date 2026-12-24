const mongoose = require("mongoose");

const eventSchema = new mongoose.Schema(
  {
    incident: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Incident",
      required: true,
    },
    actor: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    type: {
      type: String,
      enum: ["comment", "status"],
      required: true,
    },
    comment: {
      type: String,
      trim: true,
      minlength: 1,
      required: function () {
        return this.type === "comment";
      },
    },
    previousStatus: {
      type: String,
      enum: ["Open", "Investigating", "Resolved", "Closed"],
      required: function () {
        return this.type === "status";
      },
    },
    newStatus: {
      type: String,
      enum: ["Open", "Investigating", "Resolved", "Closed"],
      required: function () {
        return this.type === "status";
      },
      validate: {
        validator: function (value) {
          return this.type !== "status" || value !== this.previousStatus;
        },
        message: "Previous and new statuses must differ.",
      },
    },
  },
  {
    timestamps: true,
  },
);

module.exports = mongoose.model("IncidentEvent", eventSchema);
