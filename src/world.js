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
    if (!user.holding) throw new Error(`${user.name} is not holding a paper.`);
    return papers.get(user.holding);
  }

  function roomOf(user) {
    return user.kind === "ai" ? "agent" : "human";
  }

  function boxContents(box) {
    if (box === "inbox") return inbox;
    if (box === "outbox") return outbox;
    if (box === "trash") return trash;
    throw new Error(`Unknown box "${box}".`);
  }

  const actions = {
    join() {},
    look() {},
    take_paper(user) {
      if (user.holding) throw new Error(`${user.name}'s hands are full. Put the paper down first.`);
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
    insert_typewriter(user) {
      const paper = heldPaper(user);
      const room = roomOf(user);
      if (typewriters[room]) throw new Error("The typewriter already contains a paper.");
      typewriters[room] = paper.id;
      user.holding = null;
    },
    type(user, { text }) {
      const room = roomOf(user);
      const id = typewriters[room];
      if (!id) throw new Error("The typewriter has no paper in it.");
      if (typeof text !== "string" || text.length === 0) throw new Error("Type some text first.");
      const paper = papers.get(id);
      paper.content += text;
      paper.writtenBy = user.id;
      paper.writtenByName = user.name;
    },
    remove_typewriter(user) {
      const room = roomOf(user);
      const id = typewriters[room];
      if (!id) throw new Error("The typewriter is empty.");
      if (user.holding) throw new Error(`${user.name}'s hands are full. Put the paper down first.`);
      user.holding = id;
      typewriters[room] = null;
    },
    put_in_box(user, { box }) {
      const paper = heldPaper(user);
      const contents = boxContents(box);
      const allowed = { inbox: "human", outbox: "ai", trash: "human" }[box];
      if (allowed !== user.kind) throw new Error(`${user.name} cannot put papers in the ${box}.`);
      contents.push(paper.id);
      user.holding = null;
    },
    take_from_box(user, { box, paperId }) {
      const contents = boxContents(box);
      const allowed = { inbox: "ai", outbox: "human", trash: "human" }[box];
      if (allowed !== user.kind) throw new Error(`${user.name} cannot take papers from the ${box}.`);
      if (user.holding) throw new Error(`${user.name}'s hands are full. Put the paper down first.`);
      const id = paperId || contents[0];
      if (!id || !contents.includes(id)) throw new Error(`There is no paper to take from the ${box}.`);
      contents.splice(contents.indexOf(id), 1);
      user.holding = id;
    },
    empty_trash(user) {
      if (user.kind !== "human") throw new Error("Only humans can empty the trash.");
      for (const id of trash) papers.delete(id);
      trash.length = 0;
    },
  };

  function dispatch({ userId, name, kind, action, text, box, paperId }) {
    if (typeof userId !== "string" || userId.length === 0) throw new Error("userId is required.");
    if (!actions[action]) throw new Error(`Unknown action "${action}".`);
    const backup = users.has(userId) ? { ...users.get(userId) } : null;
    const user = registerUser({ userId, name, kind });
    try {
      if (action === "join") {
        if (name) user.name = name;
        if (kind) user.kind = kind;
      }
      actions[action](user, { text, box, paperId });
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

  return { dispatch, snapshot, agentSnapshot, exportState, subscribe, reset };
}
