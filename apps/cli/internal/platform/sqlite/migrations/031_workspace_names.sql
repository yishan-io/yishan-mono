-- Every workspace has a stored name: a primary one is "local", any other is named
-- after its directory, or its branch while it has none. rtrim drops the
-- directory's characters up to the last slash, which leaves the parent path.
UPDATE workspaces SET name = CASE
    WHEN kind = 'primary' THEN 'local'
    WHEN rtrim(local_path, '/') <> '' THEN
        substr(rtrim(local_path, '/'),
            length(rtrim(rtrim(local_path, '/'), replace(rtrim(local_path, '/'), '/', ''))) + 1)
    ELSE coalesce(nullif(branch, ''), 'workspace')
END
WHERE name IS NULL OR trim(name) = '';
