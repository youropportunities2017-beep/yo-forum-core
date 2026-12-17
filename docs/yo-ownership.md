# YO Community member-created spaces

Apply additive migration 1004_yo_community_controls.sql; do not run seed.

An active member's personal page contains owned spaces and scoped moderation assignments. Global moderators see a separate list of all spaces. The "Ստեղծել համայնք / կառավարել հայտերը և հրավերները" link opens the request form and invitation inbox. A request can be reviewed only by the reserved administrator in ?panel=spaceRequests. Approval creates a published public space plus one owner assignment in the same D1 transaction. An applicant cannot bypass the configured ownership limit; pending requests and existing (including archived) owned spaces count toward the cap. Rejection creates no space.

Owners can invite an approved member by exact pseudonymous username to their own space. An invitation expires in seven days, requires acceptance by the invitee and is revocable. The local moderator cap is checked atomically at acceptance, independently of global roles. An owner may remove their own accepted appointments, not administrator-controlled grants. Administrator assignment converts an owner appointment to administrator control.

The posting switch still governs all member submissions. Ordinary members cannot submit channel posts. An active owner, local moderator, or global moderator can submit a channel post for premoderation from the account's space list. The content remains a draft until independently approved. Approval rechecks the original author's current channel permissions. Neither owners nor moderators can approve their own posts. Owners may moderate member content within their own spaces only. The public statistics include active owners of public spaces, not private owners or request details.

This release does not yet include owner metadata/structure editing, owner archive/restore, permanent deletion, blacklisting, or the expanded global moderator administrative actions. Keep registration and posting closed until the test workflow and staffing are ready.
