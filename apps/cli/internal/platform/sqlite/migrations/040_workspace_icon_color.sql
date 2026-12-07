-- A local folder has its own icon and color, as a project has; the navigator
-- shows them on the folder's row. Other workspaces leave both empty. An empty
-- value shows the default folder icon in the neutral color.

ALTER TABLE workspaces ADD COLUMN icon TEXT NOT NULL DEFAULT '';
ALTER TABLE workspaces ADD COLUMN color TEXT NOT NULL DEFAULT '';
