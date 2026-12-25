# IncidentDesk

IncidentDesk is a MERN incident tracking and postmortem management application.

## Project structure

- `backend/` contains the Express API, Mongoose models, services, validation, tests, and seed scripts.
- `frontend/` contains the React application built with Vite.

## Prerequisites

- Node.js
- npm
- MongoDB

## Backend setup

1. Run `npm --prefix backend install`.
2. Copy `backend/.env.example` to `backend/.env` and set `MONGODB_URI`. The server defaults to port `5000`.
3. Ensure MongoDB is running and accessible at `MONGODB_URI`.
4. Run `npm --prefix backend run dev`.

## Frontend setup

1. Run `npm --prefix frontend install`.
2. Copy `frontend/.env.example` to `frontend/.env` if you want to configure `VITE_API_URL`.
3. Run `npm --prefix frontend run dev`.

## Verify startup

Run `npm --prefix backend run dev` and confirm the server reports its listening port. In a separate terminal, run `npm --prefix frontend run dev`, open the printed local URL, and confirm the IncidentDesk placeholder page renders.

The backend API supports incident status transitions, timeline comments, and postmortem drafts and updates. Comment and status changes appear in the incident timeline.

Run the backend tests with `npm --prefix backend test`.

Environment examples are in `backend/.env.example` and `frontend/.env.example`. Do not commit real `.env` files or credentials.

## MongoDB Transaction Requirement

Adding a comment, changing incident status, and deleting an incident with its timeline require MongoDB transaction support to keep the incident and timeline consistent. Use a replica-set or sharded MongoDB deployment. Standalone MongoDB deployments do not support multi-document transactions, so these operations fail safely rather than risk partial updates.

## Incident deletion

Incident and timeline deletion requires MongoDB transaction support, such as a replica-set or sharded deployment.

Environment examples are in `backend/.env.example` and `frontend/.env.example`. Do not commit real `.env` files or credentials.

## MongoDB Transaction Requirement

Deleting an incident and its timeline requires MongoDB transaction support to ensure both operations succeed or neither operation is applied. Use a replica-set or sharded MongoDB deployment. Standalone MongoDB deployments do not support multi-document transactions, so incident deletion will fail safely rather than risk partial deletion.
