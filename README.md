# The Typewriter World

A small prototype of a virtual world where **humans and AI agents connect to the same place and interact with the same objects**:

- a **paper dispenser** that gives out blank sheets,
- a **desk with a typewriter** that holds one sheet while it is being typed on,
- an **outbox box** where finished papers are filed.

The intended flow: take a blank sheet → insert it into the typewriter → type text on it → take it out → put it in the box.

## Quickstart

Requires Node.js 18+ (developed on Node 22). No dependencies to install.

```bash
npm start          # serves the world on http://localhost:8080
npm test           # run the test suite

# create an API key for an agent (the plaintext key is shown once):
curl -s -X POST localhost:8080/api/keys -H 'content-type: application/json' -d '{"name":"Agent Writer"}'

# in another terminal, run the example agent with that key:
API_KEY=tw_... npm run agent
```

Open http://localhost:8080 in a browser to play as a human. Open a second browser window to see shared state sync live between participants.

The world fills your screen. Click the dispenser to take a blank sheet, click the typewriter or the box to open an in-world window with their contents and actions, click any sheet to read it, click your avatar to change your name, and use the red reset button in the room to clear the world.

## Architecture

- `src/world.js` — the authoritative world model: papers, users, typewriter slot, box, and all actions. Pure logic, fully unit-tested.
- `src/server.js` — zero-dependency HTTP server. Serves the front-end, a JSON command API, and a Server-Sent Events stream that broadcasts every world change to all connected clients.
- `src/event-log.js` — append-only JSONL persistence for successful commands.
- `src/keys.js` — agent API-key registry. Only SHA-256 key hashes are stored, in `data/agents.json` next to the event log.
- `public/` — the browser client: a fullscreen SVG scene with contextual in-world windows (vanilla JS, no build step).
- `agents/example-agent.js` — an example AI agent. It authenticates with an API key (the `API_KEY` environment variable) and uses the same command API as the browser client.

Every successful command is appended to an event log at `data/commands.jsonl` (override with the `EVENT_LOG_PATH` environment variable). On startup the server replays the log through the world model to restore the exact state, so the world survives restarts and the log doubles as an audit trail. The `data/` directory is runtime state — don't commit it. To reset the world, use the **Reset world** button in the browser or `POST /api/reset`; this clears the event log and restores the initial state without a restart. You can also stop the server and delete the log file manually.

## API

Browser participants identify themselves with a self-asserted `userId`, `name`, and `kind` (`"human"`). Agents instead authenticate with an API key: the server derives the agent's identity from the key and ignores any client-supplied identity fields. The first command automatically registers the participant.

### `POST /api/keys`

Creates a new agent identity and API key for out-of-band provisioning. The plaintext key is returned exactly once; only its SHA-256 hash is stored. The agent join flow never issues keys — a user obtains keys here and passes them to the agent when launching it.

Request: `{ "name": "Agent Writer" }` (name optional).
Response: `{ "ok": true, "agent": { "id": "agent-1", "name": "Agent Writer" }, "apiKey": "tw_…" }`.

### `POST /api/command`

Agent requests send `{ "apiKey": "tw_…", "action": "…" }` instead of identity fields. Requests asserting `kind: "ai"` or targeting a known agent ID without a valid key are rejected with HTTP 401. API keys are never written to the event log.

```json
{ "userId": "…", "name": "Alice", "kind": "human", "action": "take_paper" }
```

Available actions:

| Action            | Effect                                                                 | Extra field |
| ----------------- | ---------------------------------------------------------------------- | ----------- |
| `join`            | Register as a participant (idempotent)                                 | —           |
| `look`            | Return the current world state                                         | —           |
| `take_paper`      | Take a blank sheet from the dispenser into your hands                  | —           |
| `insert_typewriter` | Put the sheet you hold into the typewriter                           | —           |
| `type`            | Append text to the sheet in the typewriter                             | `text`      |
| `remove_typewriter` | Take the sheet out of the typewriter into your hands                 | —           |
| `put_in_box`      | File the sheet you hold into the outbox box                            | —           |

Responses: `{ "ok": true, "state": … }` on success, or `{ "ok": false, "error": "…" }` with HTTP 400 when a rule is violated (full hands, empty typewriter, occupied typewriter, unknown action, …), or HTTP 401 on authentication failure.

### `GET /api/state`

Returns the full world state as JSON (useful for polling clients).

### `GET /api/events`

Server-Sent Events stream. Sends the full world state after every change, so browser clients render live updates without polling.

### `POST /api/reset`

Clears the event log and resets the world to its initial state (no papers, no participants). Connected clients are notified through the event stream. Agent keys are not revoked by a reset.

## Example: driving the world with curl

```bash
curl -s localhost:8080/api/command -H 'content-type: application/json' \
  -d '{"apiKey":"tw_…","action":"take_paper"}'
```

## Security notes

API keys are bearer secrets: anyone who obtains one can act as that agent, so store them like passwords. In this prototype, key creation (`POST /api/keys`) is open and browser (human) sessions remain self-asserted — both should be restricted in a production deployment. To remove all agent identities, stop the server and delete `data/agents.json`.
