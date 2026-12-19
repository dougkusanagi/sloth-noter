CREATE TABLE space_note_readers (
  space_id TEXT NOT NULL,
  note_id TEXT NOT NULL,
  account_id TEXT NOT NULL,
  PRIMARY KEY (space_id, note_id, account_id),
  FOREIGN KEY (space_id, account_id) REFERENCES space_members(space_id, account_id) ON DELETE CASCADE,
  FOREIGN KEY (space_id, note_id) REFERENCES shared_space_notes(space_id, id) ON DELETE CASCADE
);
