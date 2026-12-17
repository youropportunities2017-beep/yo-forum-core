# YO Community governance preview

Apply additive migration 1003_yo_governance.sql, without seed or reset.

The protected administrator menu includes "Սահմանաչափեր" and "Համահարթակային մոդերատորներ". The administrator can change the limits and select approved, active accounts. A global moderator can use the member moderation queue for member content in all spaces, subject to premoderation, no self-review and fresh account/role checks. Staff-authored content and administration remain reserved to the administrator. No global moderator is automatically granted administrator credentials or upstream group membership.

The local moderator assignment remains independent. Revoking the global role preserves an independently granted local role; suspending a member disables both roles. Global and local caps count stored assignments, even if an account is suspended, so restoration cannot bypass limits.

Defaults: 10 global moderator grants, 5 local moderator grants per space, 3 member-owned spaces (reserved for the future member ownership feature), 50 non-archived top-level topics per thematic community, 20 non-archived direct children per parent topic. Values 0–1000 are supported; zero prevents new additions of that type. Reducing caps never deletes existing records. Topic creation and restoration enforce the current limits using server-side conditional SQL. The maximum depth remains three. The member-owned space cap is saved but cannot take effect until member-created spaces are implemented.

Global moderator management in this release covers message moderation and reports across spaces; enhanced content management, account review, blacklisting, community ownership, invitation workflows, and statistics are not part of this release. All content still requires review. Before public use, test assignment, revocation, quotas and review with separate approved test accounts.
