-- No backfill. An absent row represents an original document.
CREATE TABLE armory_revisions (
    skill_id TEXT PRIMARY KEY NOT NULL REFERENCES resource_skills(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL CHECK (revision >= 2),
    previous_text TEXT NOT NULL
);
