-- Invites expire (ADR 0068). The ones still waiting get the default deadline from now on.
ALTER TABLE invites ADD COLUMN expires_at TEXT;
UPDATE invites SET expires_at = datetime('now', '+7 days') WHERE used_by IS NULL;
