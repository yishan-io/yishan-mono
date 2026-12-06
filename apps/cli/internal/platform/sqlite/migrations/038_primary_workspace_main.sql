-- A primary workspace is named "main" instead of "local". Only the default
-- name changes; a primary workspace the user renamed keeps its name.
UPDATE workspaces SET name = 'main' WHERE kind = 'primary' AND name = 'local';
