-- Project visibility and project/workspace order move from the per-organization
-- preference rows onto the rows they describe, so a deleted project or
-- workspace takes its visibility and position with it.
--
-- hidden: 0 shows the project; new projects are shown.
-- sort_order: position within its organization (projects) or its project or
-- folder group (workspaces); NULL sorts last, in creation order.

ALTER TABLE projects ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
ALTER TABLE projects ADD COLUMN sort_order INTEGER;
ALTER TABLE workspaces ADD COLUMN sort_order INTEGER;

-- An initialized project.filter with a displayProjectIds list shows only the
-- listed projects; without a list every project stays shown. Invalid JSON is
-- read as an empty object.
UPDATE projects SET hidden = 1
WHERE EXISTS (
    SELECT 1 FROM preferences p
    WHERE p.key = 'project.filter' AND p.scope = projects.organization_id
      AND json_type(CASE WHEN json_valid(p.value) THEN p.value ELSE '{}' END, '$.displayProjectIds') = 'array'
      AND NOT EXISTS (
          SELECT 1 FROM json_each(CASE WHEN json_valid(p.value) THEN p.value ELSE '{}' END, '$.displayProjectIds') e
          WHERE e.value = projects.id
      )
);

UPDATE projects SET sort_order = (
    SELECT e.key FROM preferences p,
        json_each(CASE WHEN json_valid(p.value) THEN p.value ELSE '{}' END, '$.by_project.projectOrderIds') e
    WHERE p.key = 'project.navigator' AND p.scope = projects.organization_id AND e.value = projects.id
    LIMIT 1
);

-- workspaceOrderByParentId maps a project ID (or the folder group) to an
-- ordered list of workspace IDs; workspace IDs are unique on their own.
UPDATE workspaces SET sort_order = (
    SELECT e.key FROM preferences p,
        json_each(CASE WHEN json_valid(p.value) THEN p.value ELSE '{}' END, '$.workspaceOrderByParentId') parent,
        json_each(CASE WHEN json_type(parent.value) = 'array' THEN parent.value ELSE '[]' END) e
    WHERE p.key = 'project.navigator' AND e.value = workspaces.id
    LIMIT 1
);

DELETE FROM preferences WHERE key = 'project.filter';
UPDATE preferences
SET value = json_remove(value, '$.by_project.projectOrderIds', '$.workspaceOrderByParentId')
WHERE key = 'project.navigator' AND json_valid(value) AND json_type(value) = 'object';
