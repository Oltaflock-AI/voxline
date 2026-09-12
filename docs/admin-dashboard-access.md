# Admin and client dashboards

Voxline uses a light interface for every account and login page. Saved theme preferences and the operating system theme do not change it.

Platform administrators sign in at `/admin`. Open **Agencies**, then **Open dashboard** on any agency. The agency switcher lists all agencies for administrators. An **Admin view** banner identifies the current agency and links back to the agency list and management controls. Switching from a call detail opens the other agency’s call list, without carrying over the previous call ID.

Client accounts only see agencies assigned through memberships. Existing row-level security remains in force. Admin dashboard reads use a server-only client after verifying the signed-in user and their database platform-admin role. Every dashboard query filters the selected tenant. Recording actions and pipeline writes re-check access and bind the record ID to that tenant. Recording URLs also require the agency prefix in the storage path.

Staff configure agents from **Manage agency**. Client intake and document request forms remain client flows; they are not shown in the admin dashboard view.

No database policy or membership change is required. The service key is never returned to the browser.
