-- A side question asked from a diff quotes lines of one file: its path, the
-- side of the diff the line numbers count on, and the first and last line.
ALTER TABLE side_questions ADD COLUMN quote_file_path TEXT;
ALTER TABLE side_questions ADD COLUMN quote_file_side TEXT;
ALTER TABLE side_questions ADD COLUMN quote_start_line INTEGER;
ALTER TABLE side_questions ADD COLUMN quote_end_line INTEGER;
