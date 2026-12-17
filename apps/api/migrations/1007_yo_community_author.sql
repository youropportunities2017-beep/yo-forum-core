-- Preserve the real author UID for authorization and audit. Public display
-- may instead be the containing community, never an arbitrary identity.
ALTER TABLE yo_messages ADD COLUMN author_mode TEXT NOT NULL DEFAULT 'personal' CHECK(author_mode IN ('personal','community'));
-- Owners may reopen a closure they made themselves, never an admin hold.
ALTER TABLE yo_spaces ADD COLUMN owner_closed INTEGER NOT NULL DEFAULT 0 CHECK(owner_closed IN (0,1));
