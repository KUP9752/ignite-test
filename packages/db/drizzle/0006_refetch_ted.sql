-- TED notices loaded before buyer and winner details, values and places were requested have none of them.
-- Without a cursor, the next notices.plan queues every TED day from its start day again; fetch-day
-- rewrites only the notices whose payload changed, and keeps the document links already made.
DELETE FROM "sourceCursor" WHERE "source" = 'ted';
