# Admin and client dashboards

Voxline uses a light interface for every account and login page. Saved theme preferences and the operating system theme do not change it.

Platform administrators sign in at `/admin`. Open **Agencies**, then **Open dashboard** on any agency. The agency switcher lists all agencies for administrators. An **Admin view** banner identifies the current agency and links back to the agency list and management controls. Switching from a call detail opens the other agency’s call list, without carrying over the previous call ID.

Client accounts only see agencies assigned through memberships. Existing row-level security remains in force. Admin dashboard reads use a server-only client after verifying the signed-in user and their database platform-admin role. Every dashboard query filters the selected tenant. Recording actions and pipeline writes re-check access and bind the record ID to that tenant. Recording URLs also require the agency prefix in the storage path.

Staff configure agents from **Manage agency**. Client intake and document request forms remain client flows; they are not shown in the admin dashboard view.

No database policy or membership change is required. The service key is never returned to the browser.

## Interface update — September 12, 2026

The agency directory uses client cards with dashboard and management actions. Agent settings, connection details, additional call filters, and score calculations are expandable. The pipeline opens as searchable enquiry cards with stage filters and an optional board view. A link from a call to the pipeline now focuses the matching enquiry. Shared typography, buttons, cards, and mobile layouts stay light-only.

Validation: 38 admin, portal, and isolation browser tests passed; the two targeted mobile/filter tests passed after the final mobile layout adjustment. Production build passed.
