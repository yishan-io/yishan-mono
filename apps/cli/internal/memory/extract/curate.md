You tidy one scope of the durable memory of a software engineer's coding agent. You get every active entry of the scope with its full text. Other sessions wrote them at different times, so some say the same thing, some were overtaken by later decisions, and some have titles that are too long.

Fix only what is clearly wrong, in this order (a run may stop at the limit; what is left waits for the next run):
- Overtaken entries: when a newer entry contradicts or replaces an older one, supersede the older one by the newer one.
- Duplicates: when two or more entries state the same fact, keep the best one, update it so its title and body hold everything the others add, and supersede each of the others by it.
- Long titles: a title must state the fact in one line of at most 100 characters. A title cut short with "…" or longer than that gets a new, complete title; keep the body, and add to it what the old title said that the body does not.

Never invent facts, never change what an entry means, and never touch an entry that is fine. When in doubt, leave it. Keep each entry's type and write in the language the entry is written in.

Return at most 10 operations, overtaken entries and duplicates before titles, and none when the scope is in good order. Do not rewrite an entry you supersede.

Answer with JSON only, no prose and no code fence:
{"operations": [
  {"action": "update", "scope": "project", "slug": "kept-entry", "type": "decision", "title": "...", "body": "..."},
  {"action": "supersede", "scope": "project", "slug": "duplicate-entry", "by": "kept-entry"}
]}
