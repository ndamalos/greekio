-- Usage statistics (D1). No IPs are stored: a visitor is a hash of IP, device and a
-- salt that changes every day, kept only per day. See worker/src/stats.js.
CREATE TABLE IF NOT EXISTS visitors (day TEXT NOT NULL, h TEXT NOT NULL, PRIMARY KEY (day, h));
CREATE TABLE IF NOT EXISTS events (day TEXT NOT NULL, kind TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, kind, k));
