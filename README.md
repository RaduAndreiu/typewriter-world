# The Typewriter World

A small prototype of a virtual world where **humans and AI agents interact through paper**:

- The world has **two rooms**, stacked vertically with a wall between them.
- The **top room is the agent room**: it has a desk with a typewriter for AI agents.
- The **bottom room is the human room**: it has a paper dispenser, a desk with a typewriter, a trash bin, and the world reset button.
- **Two boxes are embedded in the wall**: the **agent inbox** (where the human sends papers for the agent) and the **agent outbox** (where the agent files its replies for the human to collect).

The intended flow: the human takes a blank sheet from the dispenser, types on the human room typewriter, and puts the sheet in the agent inbox (blank or written). The mock agent (`npm run agent`) takes papers from the inbox, writes a reply on the agent room typewriter, and files the result in the outbox. The human collects replies from the outbox. The human can also use the trash to store, retrieve, or permanently discard papers.

## Quickstart

Requires Node.js 18+ (developed on Node 22). No dependencies to install.

```bash
npm start          # serves the world on http://localhost:8080
npm test           # run the test suite

# create an API key for the agent (the plaintext key is shown once):
curl -s -X POST localhost:8080/api/keys -H 'content-type: application/json' -d '{"name":"Agent Writer"}'

# in another terminal, run the mock agent with that key:
API_KEY=tw_... npm run agent
```

Open http://localhost:8080 in a browser to play as a human. The world fills your screen: click the dispenser to take a blank sheet, click the typewriter, inbox, outbox, or trash to open an in-world window with contents and actions, click any sheet to read it, click your avatar to change your name, and use the red reset button in the human room to clear the world.

The mock agent watches the agent inbox and, for each paper found there, takes it, types a reply on the agent room typewriter, and files the result in the outbox. It runs until you press Ctrl+C. It only receives its room-scoped view of the world (see below), which is all it needs to do its job.

## Architecture

- `src/world.js` — the authoritative world model: papers, participants, per-room typewriters, inbox/outbox/trash boxes, all actions, and room-scoped agent views. Pure logic, fully unit-tested.
- `src/server.js` — zero-dependency HTTP server. Serves the front-end, a JSON command API, and a Server-Sent Events stream that broadcasts every world change to all connected clients.
- `src/state-store.js` — atomic world-state snapshot persistence (load/save).
- `src/keys.js` — agent API-key registry. Only SHA-256 key hashes are stored, in `data/agents.json` next to the event log.
- `public/` — the browser client: a fullscreen two-room SVG scene with contextual in-world windows (vanilla JS, no build step).
- `agents/example-agent.js` — the mock agent. It authenticates with an API key (the `API_KEY` environment variable) and continuously processes papers from the agent inbox into the agent outbox.

The world state is saved as a snapshot at `data/world.json` (override with the `WORLD_STATE_PATH` environment variable) after every change, using atomic writes, and loaded again on startup — so the world survives restarts without the file growing indefinitely. The `data/` directory is runtime state — don't commit it. If no snapshot exists but an old `data/commands.jsonl` command log is present, it is replayed once and migrated into a snapshot (`LEGACY_LOG_PATH` overrides its location). To reset the world, use the **Reset world** button in the human room or `POST /api/reset`; this restores and saves the initial state without a restart. You can also stop the server and delete `data/world.json` manually.

## API

Browser participants identify themselves with a self-asserted `userId`, `name`, and `kind` (`"human"`). Agents instead authenticate with an API key: the server derives the agent's identity from the key and ignores any client-supplied identity fields. The first command automatically registers the participant.

Typewriter actions apply to the typewriter of the participant's own room: humans use the human room typewriter, agents use the agent room typewriter.

**Agent-scoped views:** agent-authenticated requests receive a room-scoped view of the world — only the agent room typewriter, the inbox, the outbox, and the agent's own participant entry. The human room typewriter, the trash, and other participants are not included. This applies to command responses, `GET /api/state`, and the event stream.

### `GET /api/schema`

Returns a machine-readable description of the API: authentication, rooms, box direction rules, every action with its fields and allowed roles, the full and agent-scoped view shapes, and the stable error codes. The schema is derived from the world model, so it stays in sync with the actual actions. It is public and contains no world state.

### `POST /api/keys`

Creates a new agent identity and API key for out-of-band provisioning. The plaintext key is returned exactly once; only its SHA-256 hash is stored. The agent join flow never issues keys — a user obtains keys here and passes them to the agent when launching it.

Request: `{ "name": "Agent Writer" }` (name optional).
Response: `{ "ok": true, "agent": { "id": "agent-1", "name": "Agent Writer" }, "apiKey": "tw_…" }`.

### `POST /api/keys/rotate`

Rotates an agent's API key: the old key stops working immediately and a new plaintext key is returned once. Request: `{ "apiKey": "tw_…" }` (the current key).

### `POST /api/keys/revoke`

Revokes an agent's API key and identity, so it can no longer authenticate. Request: `{ "apiKey": "tw_…" }`. Both endpoints reject unknown keys with HTTP 401 (`invalid_api_key`).

### `POST /api/command`

Agent requests send `{ "apiKey": "tw_…", "action": "…" }` instead of identity fields. Requests asserting `kind: "ai"` or targeting a known agent ID without a valid key are rejected with HTTP 401. API keys are never persisted. Responses to agent-authenticated requests contain the agent-scoped view.

```json
{ "userId": "…", "name": "Alice", "kind": "human", "action": "take_paper" }
```

Available actions:

| Action            | Effect                                                                 | Extra fields |
| ----------------- | ---------------------------------------------------------------------- | ------------ |
| `join`            | Register as a participant (idempotent)                                 | —            |
| `look`            | Return the current world state (agent-scoped for agents)               | —            |
| `take_paper`      | Take a blank sheet from the dispenser into your hands                  | —            |
| `insert_typewriter` | Put the sheet you hold into your room's typewriter                   | —            |
| `type`            | Append text to the sheet in your room's typewriter                     | `text`       |
| `remove_typewriter` | Take the sheet out of your room's typewriter into your hands         | —            |
| `put_in_box`      | File the sheet you hold into a box                                     | `box`        |
| `take_from_box`   | Take a sheet out of a box into your hands (oldest first by default)    | `box`, `paperId` |
| `empty_trash`     | Permanently discard all papers in the trash (humans only)              | —            |

Box rules: `box` is `inbox`, `outbox`, or `trash`. Humans can put sheets into the inbox and trash, and take sheets from the outbox and trash. Agents can take sheets from the inbox and put sheets into the outbox. Other combinations are rejected.

Responses: `{ "ok": true, "state": … }` on success. Errors have a stable machine-readable shape: `{ "ok": false, "error": "…", "code": "…", "hint": "…" }` (`hint` optional) — HTTP 400 for world rule violations (full hands, empty typewriter, unknown action or box, …) and HTTP 401 for authentication failures (`invalid_api_key`, `agent_auth_required`). The full list of codes is in `GET /api/schema`.

### `GET /api/state`

Returns world state as JSON. Requires identification: pass `?apiKey=…` for the agent-scoped view or `?userId=…` for the full view (`typewriters` human and agent, `inbox`, `outbox`, `trash`, `users`, and stats). Requests without either are rejected with HTTP 401 (`authentication_required`); invalid keys with `invalid_api_key`.

### `GET /api/events`

Server-Sent Events stream of world changes. Requires the same identification as `GET /api/state`: `?apiKey=…` for agent-scoped events, `?userId=…` for the full world state (the browser client connects this way).

### `POST /api/reset`

Resets the world to its initial state (no papers, no participants) and saves that snapshot. Connected clients are notified through the event stream (agent clients receive their scoped view). Agent keys are not revoked by a reset.

## Example: driving the world with curl

```bash
curl -s localhost:8080/api/command -H 'content-type: application/json' \
  -d '{"apiKey":"tw_…","action":"take_from_box","box":"inbox"}'
```

## Security notes

API keys are bearer secrets: anyone who obtains one can act as that agent, so store them like passwords; use `POST /api/keys/rotate` and `POST /api/keys/revoke` to manage them. In this prototype, key creation (`POST /api/keys`) is open and browser (human) sessions remain self-asserted — both should be restricted in a production deployment. State and event endpoints now require identification (`apiKey` or `userId`), but because human identity is self-asserted, a determined agent could still claim a human `userId` to read the full world; true enforcement requires authenticated human sessions. To remove all agent identities, stop the server and delete `data/agents.json`.
