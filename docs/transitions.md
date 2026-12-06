# Listing Lifecycle / Transitions Table

## States
| State | Meaning | Visible to students? |
|---|---|---|
| pending | Submitted, awaiting admin review | No |
| provisional | Temporarily accepted, landlord must address admin feedback | No |
| verified | Approved by admin, not live | No |
| active | Approved and live | Yes (the only visible state) |
| inactive | Rented, withdrawn, or admin-deactivated | No |
| rejected | Failed review, needs revision | No |

## Transitions
Anything not listed is not allowed and raises InvalidTransition.

| From | Action | Actor | To | Conditions |
|---|---|---|---|---|
| (new) | submit | landlord | pending | automatic on creation |
| pending | verify | admin | verified | |
| pending | approve_provisionally | admin | provisional | feedback given to landlord |
| pending | reject | admin | rejected | reason required |
| provisional | verify | admin | verified | landlord's changes checked |
| provisional | reject | admin | rejected | reason required |
| provisional | revise | landlord | pending | any edit; admin feedback kept for re-review |
| verified | activate | landlord | active | |
| verified | deactivate | landlord or admin | inactive | record deactivated_by |
| verified | significant_edit | landlord | pending | |
| active | deactivate | landlord or admin | inactive | record deactivated_by |
| active | significant_edit | landlord | pending | hidden from students during re-review |
| inactive | activate | landlord | active | only if deactivated_by is landlord and no significant changes |
| inactive | restore | admin | active | only after admin confirms the issue is resolved |
| inactive | significant_edit | landlord | pending | changed details need admin approval |
| rejected | resubmit | landlord | pending | listing has been edited after rejection; rejection reason kept for re-review |

## Rules
- Only active listings are visible to eligible students, including by direct links.
- Landlords may only act on their own listings.
- Only admins can verify, reject, approve provisionally, or restore.
- A rejected listing cannot go to pending or provisional without a landlord resubmission.
- A listing returns to pending only through significant_edit (verified, active or inactive), revise (provisional) or resubmit (if rejected).
- Minor edits (e.g. photos) don't change state, except on a provisional listing, where any edit triggers revise. Significant edits include bedrooms/bathrooms, adding or removing a kitchen or core feature, and description changes that affect what the property offers or how it is classified.
- Removing a listing has no transitions, just delete.
- The starter lets admins perform landlord actions (activate, deactivate, resubmit). In this design, only landlords activate and resubmit. Admins can deactivate and restore.
- Requesting revisions (admin, pending) doesn't change the state.
- Any landlord edit to a provisional listing (minor or significant) sends it back to pending through revise. The admin's feedback stays on the listing, shown as "Previous feedback", so the admin checks the changes against it. Verify clears it; a new provisional approval or rejection replaces it.
- Resubmitting a rejected listing keeps the rejection reason the same way, so the admin checks that the landlord addressed those points.
- Correcting a decision only uses transitions in the table. There is no direct admin override (e.g. rejected cannot go to verified without a landlord resubmit).
- A landlord may remove their own listing in any state.
- An action that isn't in the table returns 409 (InvalidTransition). An actor who isn't permitted returns 403. An unknown listing returns 404. A missing reason for reject or approve_provisionally returns 400.
- An unknown action name, including `submit`, `significant_edit` or `revise` sent to the transition endpoint, returns 400. A missing or unknown `X-User-Id` returns 401.
- A transition whose condition isn't met (e.g. resubmit before editing, restore of a landlord-deactivated listing) returns 409.

## Notes
- "Approved" in the requirements and interviews = verified (approved, not live) and active (approved and visible).
- New in this design (not in the starter): state `provisional`; actions `approve_provisionally`, `significant_edit`, `revise`, `restore`.
- Status strings and the existing actions match the starter (`app/services/lifecycle.py`).
- The submit action is triggered automatically when a listing is created. It cannot be called through the transition endpoint. The starter let anyone call it there, which reset any listing to pending (D5).
- The significant_edit action is triggered by the edit endpoint (`PATCH /api/landlord/listings/{id}`) when a significant field changes on a verified, active or inactive listing. Clients don't call it directly. Significant fields are title, area, price, amenities, bedrooms, bathrooms, has_kitchen and description. Photos and contact details are minor. The same endpoint triggers revise on any change to a provisional listing.
- The reason field is optional in the request schema, but the state classes require it for reject and approve_provisionally and return 400 if it's missing.
- `ACTIONS` gained `approve_provisionally` and `restore`. `significant_edit` and `revise` are handled by the state classes but kept out of `ACTIONS`, so the transition endpoint refuses them with 400. New columns on `Listing`: `deactivated_by`, `deactivation_reason`, `feedback` (the admin's reason or feedback) and `edited_after_rejection`.
- Restore always returns the listing to active.