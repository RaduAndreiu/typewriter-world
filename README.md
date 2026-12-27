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
npm test           # run the world-logic tests
npm run agent      # in another terminal: an example AI agent plays the full flow
```

Open http://localhost:8080 in a browser to play as a human. Open a second browser window (or run `npm run agent`) to see shared state sync live between participants.

In the browser, click objects in the scene to interact: the dispenser gives you a blank sheet, the typewriter inserts a held sheet or focuses the typing field, the sheet in the typewriter can be taken out, and the box files a held sheet.

## Architecture

- `src/world.js` — the authoritative world model: papers, users, typewriter slot, box, and all actions. Pure logic, fully unit-tested.
- `src/server.js` — zero-dependency HTTP server. Serves the front-end, a JSON command API, and a Server-Sent Events stream that broadcasts every world change to all connected clients.
- `src/event-log.js` — append-only JSONL persistence for successful commands.
- `public/` — the browser client (vanilla JS, no build step).
- `agents/example-agent.js` — an example AI agent. It is just another API client: it uses **the exact same protocol as the human browser client**, with `kind: "ai"`.

Every successful command is appended to an event log at `data/commands.jsonl` (override with the `EVENT_LOG_PATH` environment variable). On startup the server replays the log through the world model to restore the exact state, so the world survives restarts and the log doubles as an audit trail. The `data/` directory is runtime state — don't commit it. To reset the world, use the **Reset world** button in the browser or `POST /api/reset`; this clears the event log and restores the initial state without a restart. You can also stop the server and delete the log file manually.

## API

Any participant (browser or bot) identifies itself with a stable `userId` it generates itself, plus a `name` and `kind` (`"human"` or `"ai"`). The first command automatically registers the participant.

### `POST /api/command`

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

Responses: `{ "ok": true, "state": … }` on success, or `{ "ok": false, "error": "…" }` with HTTP 400 when a rule is violated (full hands, empty typewriter, occupied typewriter, unknown action, …).

### `GET /api/state`

Returns the full world state as JSON (useful for polling clients).

### `GET /api/events`

Server-Sent Events stream. Sends the full world state after every change, so browser clients render live updates without polling.

### `POST /api/reset`

Clears the event log and resets the world to its initial state (no papers, no participants). Connected clients are notified through the event stream.

## Example: driving the world with curl

```bash
curl -s localhost:8080/api/command -H 'content-type: application/json' \
  -d '{"userId":"bot-1","name":"Curl Bot","kind":"ai","action":"take_paper"}'
```
