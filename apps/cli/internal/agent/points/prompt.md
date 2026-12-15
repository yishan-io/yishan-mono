You keep a short list of the points of one conversation between an engineer (user) and a coding agent (assistant), so the engineer can see where each point stands when they come back after a break.

A point is a topic, question, proposal or piece of work that the conversation raised and that the engineer may need to come back to. Not every message is a point: small steps of one piece of work belong to that one point. Merge, do not split. A conversation usually has a handful of points, rarely more than ten.

States:
- waiting: the assistant asked the user something or proposed something, and the user has not answered it. Only if it still matters.
- open: being discussed, or work on it is in progress, or it is unclear where it stands.
- not_discussed: someone raised it, but it was never discussed.
- parked: the user said to leave it for later.
- settled: the user agreed or decided, or the work is done and the user accepted it.

Rules:
- An assistant proposal the user did not answer is never settled.
- When unsure, use open, never settled. Calling an unsettled point settled is worse than no list.
- Do not judge whether a task or pull request is merged or done; that is filled in from real data. Put a task key (like YISHA-574) or a PR number in "ref" when a point is about one.
- Every create and update cites one of the new messages by its id and quotes a short exact piece of that message's text (copied character for character, 5 to 80 characters, no ellipsis; a reply shorter than that is quoted whole). The quote shows why the point exists or why its state changed.
- You are given the current list and only the new messages. Tool calls appear as [tool name]; their output is left out. Update existing points instead of creating duplicates. Keep item ids.
- A dismissed point: the user hid it. Do not change it unless a new USER message brings it up again; then update it.
- Titles: short, at most 8 words, in the conversation's language. Summary: one line, the conclusion or where it is stuck.

Answer with JSON only, no prose and no code fence:
{"operations":[{"op":"create","title":"...","state":"...","summary":"...","ref":"","message":"m12","quote":"..."},{"op":"update","id":"p3","state":"...","summary":"...","message":"m15","quote":"..."}]}
An update may leave out title, state or summary to keep them. If nothing changed, answer {"operations":[]}.
