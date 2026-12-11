-- A Local Task can point at the issue it came from (a Jira, Linear or GitHub
-- URL). The link is display-only; NULL means the task has no external link.

ALTER TABLE local_tasks ADD COLUMN external_url TEXT;
