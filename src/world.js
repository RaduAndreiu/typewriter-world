export function createWorld() {
  const papers = new Map();
  const users = new Map();
  const box = [];
  const subscribers = new Set();
  let typewriterPaperId = null;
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
      typewriter: typewriterPaperId ? publicPaper(papers.get(typewriterPaperId)) : null,
      box: box.map((id) => publicPaper(papers.get(id))),
      users: [...users.values()].map((user) => ({
        id: user.id,
        name: user.name,
        kind: user.kind,
        holding: user.holding ? publicPaper(papers.get(user.holding)) : null,
      })),
      stats: {
        papersDispensed: nextPaperNumber - 1,
        papersInBox: box.length,
      },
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
    } else {
      if (name) user.name = name;
      if (kind) user.kind = kind;
    }
    return user;
  }

  function heldPaper(user) {
    if (!user.holding) throw new Error(`${user.name} is not holding a paper.`);
    return papers.get(user.holding);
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
      if (typewriterPaperId) throw new Error("The typewriter already contains a paper.");
      typewriterPaperId = paper.id;
      user.holding = null;
    },
    type(user, { text }) {
      if (!typewriterPaperId) throw new Error("The typewriter has no paper in it.");
      if (typeof text !== "string" || text.length === 0) throw new Error("Type some text first.");
      const paper = papers.get(typewriterPaperId);
      paper.content += text;
      paper.writtenBy = user.id;
      paper.writtenByName = user.name;
    },
    remove_typewriter(user) {
      if (!typewriterPaperId) throw new Error("The typewriter is empty.");
      if (user.holding) throw new Error(`${user.name}'s hands are full. Put the paper down first.`);
      user.holding = typewriterPaperId;
      typewriterPaperId = null;
    },
    put_in_box(user) {
      const paper = heldPaper(user);
      box.push(paper.id);
      user.holding = null;
    },
  };

  function dispatch({ userId, name, kind, action, text }) {
    if (typeof userId !== "string" || userId.length === 0) throw new Error("userId is required.");
    if (!actions[action]) throw new Error(`Unknown action "${action}".`);
    const backup = users.has(userId) ? { ...users.get(userId) } : null;
    const user = registerUser({ userId, name, kind });
    try {
      actions[action](user, { text });
    } catch (err) {
      if (backup) users.set(userId, backup);
      else users.delete(userId);
      throw err;
    }
    emit();
    return snapshot();
  }

  function reset() {
    papers.clear();
    users.clear();
    box.length = 0;
    typewriterPaperId = null;
    nextPaperNumber = 1;
    emit();
  }

  return { dispatch, snapshot, subscribe, reset };
}
