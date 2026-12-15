-- Only explicit operator examples can enroll an imported document in chat.
-- Leave existing skills untouched. A missing profile retains the prior policy.
CREATE TABLE armory_recall (
    skill_id TEXT PRIMARY KEY NOT NULL REFERENCES resource_skills(id) ON DELETE CASCADE,
    profile TEXT NOT NULL
);
