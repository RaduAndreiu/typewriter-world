const BOX_RULES = {
  inbox: {
    description: "Papers sent from humans to agents.",
    put: ["human"],
    take: ["ai"],
  },
  outbox: {
    description: "Papers filed by agents for humans to collect.",
    put: ["ai"],
    take: ["human"],
  },
  trash: {
    description: "Human room trash. Can be emptied permanently.",
    put: ["human"],
    take: ["human"],
  },
};

const BOX_HINT =
  "Box rules — humans put papers in inbox and trash and take from outbox and trash; agents take from inbox and put in outbox.";

const ERROR_DESCRIPTIONS = {
  invalid_request: "The request is missing required information.",
  unknown_action: "The requested action does not exist.",
  not_holding: "The participant is not holding a paper.",
  hands_full: "The participant's hands are full; put the paper down first.",
  typewriter_occupied: "The room's typewriter already contains a paper.",
  typewriter_empty: "The room's typewriter has no paper.",
  invalid_text: "Text to type is missing or empty.",
  unknown_box: "The requested box does not exist.",
  box_not_allowed: "This participant kind cannot put or take papers in that box.",
  box_empty: "There is no paper to take from that box.",
  human_only: "This action is only available to humans.",
};

class WorldError extends Error {
  constructor(code, message, hint) {
    super(message);
    this.code = code;
    this.hint = hint;
  }
}

function worldError(code, message, hint) {
  return new WorldError(code, message, hint);
}

export function createWorld(saved = null) {
  const papers = new Map();
  const users = new Map();
  const inbox = [];
  const outbox = [];
  const trash = [];
  const typewriters = { human: null, agent: null };
  const subscribers = new Set();
  let nextPaperNumber = 1;

  function publicPaper(paper) {
    return {
      id: paper.id,
      content: paper.content,
      written: paper.content.length > 0,
      createdBy: paper.createdBy,
      writtenBy: paper.writtenBy,
      writtenByName: paper.writtenByName ?? null,
    };
  }

  function snapshot() {
    return {
      typewriters: {
        human: typewriters.human ? publicPaper(papers.get(typewriters.human)) : null,
        agent: typewriters.agent ? publicPaper(papers.get(typewriters.agent)) : null,
      },
      inbox: inbox.map((id) => publicPaper(papers.get(id))),
      outbox: outbox.map((id) => publicPaper(papers.get(id))),
      trash: trash.map((id) => publicPaper(papers.get(id))),
      users: [...users.values()].map((user) => ({
        id: user.id,
        name: user.name,
        kind: user.kind,
        holding: user.holding ? publicPaper(papers.get(user.holding)) : null,
      })),
      stats: {
        papersDispensed: nextPaperNumber - 1,
      },
    };
  }

  function agentSnapshot(agentId) {
    const state = snapshot();
    const me = state.users.find((user) => user.id === agentId) ?? null;
    return {
      typewriters: { agent: state.typewriters.agent },
      inbox: state.inbox,
      outbox: state.outbox,
      users: me ? [me] : [],
    };
  }

  function exportState() {
    return {
      papers: [...papers.values()],
      users: [...users.values()],
      inbox: [...inbox],
      outbox: [...outbox],
      trash: [...trash],
      typewriters: { ...typewriters },
      nextPaperNumber,
    };
  }

  function emit() {
    const state = snapshot();
    for (const subscriber of subscribers) subscriber(state);
  }

  function subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  }

  function registerUser({ userId, name, kind }) {
    let user = users.get(userId);
    if (!user) {
      user = {
        id: userId,
        name: name || `guest-${users.size + 1}`,
        kind: kind || "human",
        holding: null,
      };
      users.set(userId, user);
    }
    return user;
  }

  function heldPaper(user) {
    if (!user.holding) throw worldError("not_holding", `${user.name} is not holding a paper.`);
    return papers.get(user.holding);
  }

  function roomOf(user) {
    return user.kind === "ai" ? "agent" : "human";
  }

  function boxContents(box) {
    if (!BOX_RULES[box]) throw worldError("unknown_box", `Unknown box "${box}".`);
    if (box === "inbox") return inbox;
    if (box === "outbox") return outbox;
    return trash;
  }

  const actions = {
    join: {
      description: "Register as a participant, or update your name and kind. Idempotent.",
      roles: ["human", "ai"],
      fields: [
        { name: "name", type: "string", required: false, description: "Display name." },
        { name: "kind", type: "string", required: false, description: "\"human\" or \"ai\"." },
      ],
      run() {},
    },
    look: {
      description:
        "Return the current world state (agent-scoped for agents). Read-only; does not notify subscribers.",
      roles: ["human", "ai"],
      fields: [],
      run() {},
    },
    take_paper: {
      description: "Take a blank sheet from the dispenser into your hands.",
      roles: ["human", "ai"],
      fields: [],
      run(user) {
        if (user.holding)
          throw worldError("hands_full", `${user.name}'s hands are full. Put the paper down first.`);
        const paper = {
          id: `paper-${nextPaperNumber++}`,
          content: "",
          createdBy: user.id,
          writtenBy: null,
          writtenByName: null,
        };
        papers.set(paper.id, paper);
        user.holding = paper.id;
      },
    },
    insert_typewriter: {
      description: "Put the sheet you hold into your room's typewriter.",
      roles: ["human", "ai"],
      fields: [],
      run(user) {
        const paper = heldPaper(user);
        const room = roomOf(user);
        if (typewriters[room])
          throw worldError("typewriter_occupied", "The typewriter already contains a paper.");
        typewriters[room] = paper.id;
        user.holding = null;
      },
    },
    type: {
      description: "Append text to the sheet in your room's typewriter.",
      roles: ["human", "ai"],
      fields: [
        { name: "text", type: "string", required: true, description: "Text to append to the sheet." },
      ],
      run(user, { text }) {
        const room = roomOf(user);
        const id = typewriters[room];
        if (!id) throw worldError("typewriter_empty", "The typewriter has no paper in it.");
        if (typeof text !== "string" || text.length === 0)
          throw worldError("invalid_text", "Type some text first.");
        const paper = papers.get(id);
        paper.content += text;
        paper.writtenBy = user.id;
        paper.writtenByName = user.name;
      },
    },
    remove_typewriter: {
      description: "Take the sheet out of your room's typewriter into your hands.",
      roles: ["human", "ai"],
      fields: [],
      run(user) {
        const room = roomOf(user);
        const id = typewriters[room];
        if (!id) throw worldError("typewriter_empty", "The typewriter is empty.");
        if (user.holding)
          throw worldError("hands_full", `${user.name}'s hands are full. Put the paper down first.`);
        user.holding = id;
        typewriters[room] = null;
      },
    },
    put_in_box: {
      description: "File the sheet you hold into a box. Box direction rules apply.",
      roles: ["human", "ai"],
      fields: [
        { name: "box", type: "string", required: true, description: "One of: inbox, outbox, trash." },
      ],
      run(user, { box }) {
        const paper = heldPaper(user);
        const contents = boxContents(box);
        if (!BOX_RULES[box].put.includes(user.kind))
          throw worldError(
            "box_not_allowed",
            `${user.name} cannot put papers in the ${box}.`,
            BOX_HINT,
          );
        contents.push(paper.id);
        user.holding = null;
      },
    },
    take_from_box: {
      description: "Take a sheet out of a box into your hands (oldest first by default).",
      roles: ["human", "ai"],
      fields: [
        { name: "box", type: "string", required: true, description: "One of: inbox, outbox, trash." },
        {
          name: "paperId",
          type: "string",
          required: false,
          description: "Specific sheet id; defaults to the oldest sheet.",
        },
      ],
      run(user, { box, paperId }) {
        const contents = boxContents(box);
        if (!BOX_RULES[box].take.includes(user.kind))
          throw worldError(
            "box_not_allowed",
            `${user.name} cannot take papers from the ${box}.`,
            BOX_HINT,
          );
        if (user.holding)
          throw worldError("hands_full", `${user.name}'s hands are full. Put the paper down first.`);
        const id = paperId || contents[0];
        if (!id || !contents.includes(id))
          throw worldError("box_empty", `There is no paper to take from the ${box}.`);
        contents.splice(contents.indexOf(id), 1);
        user.holding = id;
      },
    },
    empty_trash: {
      description: "Permanently discard all papers in the trash.",
      roles: ["human"],
      fields: [],
      run(user) {
        if (user.kind !== "human") throw worldError("human_only", "Only humans can empty the trash.");
        for (const id of trash) papers.delete(id);
        trash.length = 0;
      },
    },
  };

  function dispatch({ userId, name, kind, action, text, box, paperId }) {
    if (typeof userId !== "string" || userId.length === 0)
      throw worldError("invalid_request", "userId is required.");
    const actionDef = actions[action];
    if (!actionDef) throw worldError("unknown_action", `Unknown action "${action}".`);
    const backup = users.has(userId) ? { ...users.get(userId) } : null;
    const user = registerUser({ userId, name, kind });
    try {
      if (action === "join") {
        if (name) user.name = name;
        if (kind) user.kind = kind;
      }
      actionDef.run(user, { text, box, paperId });
    } catch (err) {
      if (backup) users.set(userId, backup);
      else users.delete(userId);
      throw err;
    }
    const identityChanged = !backup || backup.name !== user.name || backup.kind !== user.kind;
    const mutating = action !== "look" && action !== "join";
    if (mutating || identityChanged) emit();
    return snapshot();
  }

  function schema() {
    return {
      name: "The Typewriter World API",
      version: 1,
      authentication: {
        agents:
          "Send apiKey with POST /api/command, or ?apiKey=... on GET /api/state and GET /api/events. Agent responses are room-scoped.",
        humans:
          "Send userId, name and kind \"human\" with POST /api/command, or ?userId=... on GET /api/state and GET /api/events. Human sessions are self-asserted in this prototype.",
      },
      rooms: {
        human: "Human room: dispenser, typewriter, trash, and reset button. Humans use its typewriter.",
        agent: "Agent room: typewriter. Agents (kind \"ai\") use its typewriter automatically.",
      },
      boxes: Object.fromEntries(
        Object.entries(BOX_RULES).map(([box, rule]) => [
          box,
          { description: rule.description, put: rule.put, take: rule.take },
        ]),
      ),
      actions: Object.entries(actions).map(([name, def]) => ({
        name,
        description: def.description,
        roles: def.roles,
        fields: def.fields,
      })),
      views: {
        full: "typewriters (human and agent), inbox, outbox, trash, users, and stats.",
        agent: "Only typewriters.agent, inbox, outbox, and the agent's own participant entry.",
      },
      errors: Object.entries(ERROR_DESCRIPTIONS).map(([code, description]) => ({ code, description })),
    };
  }

  function reset() {
    papers.clear();
    users.clear();
    inbox.length = 0;
    outbox.length = 0;
    trash.length = 0;
    typewriters.human = null;
    typewriters.agent = null;
    nextPaperNumber = 1;
    emit();
  }

  if (saved) {
    for (const paper of saved.papers ?? []) papers.set(paper.id, paper);
    for (const user of saved.users ?? []) users.set(user.id, user);
    inbox.push(...(saved.inbox ?? []));
    outbox.push(...(saved.outbox ?? []));
    trash.push(...(saved.trash ?? []));
    Object.assign(typewriters, saved.typewriters ?? {});
    nextPaperNumber = saved.nextPaperNumber ?? nextPaperNumber;
  } else {
    reset();
  }

  return { dispatch, snapshot, agentSnapshot, exportState, schema, subscribe, reset };
}
