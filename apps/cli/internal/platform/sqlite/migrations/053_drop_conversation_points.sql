-- Conversation points were withdrawn: drop their tables and settings.
DROP TABLE IF EXISTS conversation_points;
DROP TABLE IF EXISTS conversation_point_chats;
DELETE FROM preferences WHERE scope = 'account' AND key = 'points.config';
