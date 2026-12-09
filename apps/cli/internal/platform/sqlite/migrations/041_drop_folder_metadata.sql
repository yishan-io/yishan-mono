-- Local folders became folder projects. A folder project's task belongs to the
-- project like any other, and the project holds the icon and color, so the
-- folder kind and name of a task and the look of a workspace are dropped.
ALTER TABLE local_tasks DROP COLUMN project_kind;
ALTER TABLE local_tasks DROP COLUMN project_name;
ALTER TABLE workspaces DROP COLUMN icon;
ALTER TABLE workspaces DROP COLUMN color;
