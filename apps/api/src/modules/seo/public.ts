// Public crawler documents must never use viewer-specific or cached forum permissions.
// Explicitly restricted or membership-only forums are excluded, even when a group has read access.
export const PUBLIC_FORUM_IDS_SQL = 'SELECT f.fid FROM bbs_forum AS f JOIN bbs_group AS g ON g.gid = 0 AND g.allowread = 1 WHERE f.accesson = 0 AND f.membership_on = 0';
export const PUBLIC_FORUM_ROWS_SQL = 'SELECT f.fid, f.name, f.brief FROM bbs_forum AS f JOIN bbs_group AS g ON g.gid = 0 AND g.allowread = 1 WHERE f.accesson = 0 AND f.membership_on = 0 ORDER BY f.rank, f.fid';
export const PUBLIC_THREAD_PREDICATE = `fid IN (${PUBLIC_FORUM_IDS_SQL})`;
