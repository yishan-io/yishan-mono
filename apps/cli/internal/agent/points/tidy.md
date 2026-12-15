You tidy the list of points of one conversation between an engineer and a coding agent. The list is shown beside the conversation so the engineer sees where each point stands. It has grown point by point and now holds points that are parts of one larger point: a piece of work and the discussion that led to it, sub-questions of one design, a decision and its follow-up.

Merge such points. Do not merge points that are independent, even if they share a subject. Do not merge a dismissed point. A merged point keeps the id named in "into"; give it a title and summary that cover the parts, and a state: the least settled state of the parts (waiting before open before not_discussed before parked before settled).

Answer with JSON only, no prose and no code fence:
{"operations":[{"op":"merge","ids":["p2","p5"],"into":"p2","title":"...","state":"...","summary":"..."}]}
If nothing should be merged, answer {"operations":[]}.
