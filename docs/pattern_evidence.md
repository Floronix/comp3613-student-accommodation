# Pattern Evidence: State Pattern (Listing Lifecycle)

## Note

A listing moves through six statuses: pending, provisional, verified, active, inactive and rejected. Each status is its own class, so the allowed actions, the roles that can perform them and the resulting status change all sit with the state that owns them. This replaces a single status-checking `if/else` chain.

- **Context:** `Listing` keeps only the `status` string. `get_state()` builds the matching state object. `transition()` and `is_visible_to_students()` both hand the request to it. An unknown status is treated as not visible.
- **State:** `ListingState` is an abstract base class with an abstract `transition(action, actor_role, feedback, reason)`. It also has a shared `require_role()` helper that raises `NotPermitted`, and `is_visible_to_students()`, which returns `False` by default.
- **Concrete states:** each of the six classes handles only its own valid actions and sets the next `status`. `ActiveState` is the only one that overrides `is_visible_to_students()` to return `True`.
- **Service layer:** `services/listings.py` calls `listing.transition(...)` and saves the result. The per-action rules (who may act, what the next status is) live in the states, not the service. Student browse, direct links, messaging and reporting all ask `listing.is_visible_to_students()`, so the state also decides what students can see.

### Where errors come from

| Situation | Exception | HTTP | Raised by |
|---|---|---|---|
| Unknown action name (not in `ACTIONS`, including `submit`, `significant_edit` and `revise` sent by a client) | `InvalidRequest` | 400 | `transition()` in `services/listings.py` |
| Missing reason or feedback for `reject` / `approve_provisionally` | `InvalidRequest` | 400 | The state class |
| Actor's role is not allowed to perform the action | `NotPermitted` | 403 | `require_role()` in `ListingState` (and `_require_role` / `_get_listing` in the service) |
| Known action, but not allowed from the listing's current state (or a condition is not met) | `InvalidTransition` | 409 | The state class |

`InvalidTransition` is therefore only for a valid action attempted in the wrong state. It is not used for unknown actions or role failures.

### Limits of the pattern in this code

The State pattern covers the transitions, but not all status-dependent logic:

- **`edit_listing`** in `services/listings.py` still branches on `listing.status`. It sets `edited_after_rejection` when the status is `"rejected"`, triggers `significant_edit` only when the status is `"verified"`, `"active"` or `"inactive"`, and triggers `revise` on any change when the status is `"provisional"`.
- **`app/services/lifecycle.py`** holds the `ACTIONS` tuple that decides which action names clients may send. The set of actions is therefore defined in two places: `ACTIONS` and the state classes. `significant_edit` and `revise` are handled by the states but are deliberately left out of `ACTIONS`, so only `edit_listing` can trigger them.

Adding a new client action touches its state class and `ACTIONS`. Adding a new state touches its state class and the status-to-class map in `get_state()`, plus the `edit_listing` status checks if edits should behave differently in it.

## Key Files

| File | What it shows |
|---|---|
| `app/models/listing.py` | The Context: `get_state()` maps status to state class, and `transition()` and `is_visible_to_students()` delegate to it |
| `app/states/listing_state.py` | The abstract State: `transition()`, `require_role()` and the default `is_visible_to_students()` |
| `app/states/pending_state.py`, `provisional_state.py`, `verified_state.py`, `active_state.py`, `inactive_state.py`, `rejected_state.py` | The six concrete states, each with its own rules and transitions |
| `app/exceptions/` | `InvalidTransition`, `NotPermitted` and `InvalidRequest` raised by the states and the service |
| `app/services/listings.py` (`transition`, `edit_listing`, `_get_visible_listing`) | Clients call the Context only, `edit_listing` triggers `significant_edit` and `revise`, and student access goes through the state's visibility check |
| `app/services/lifecycle.py` | `ACTIONS`, the action names clients may send, which sits outside the state classes |
| `docs/transitions.md` | The transition table the states implement |
| `tests/test_lifecycle.py` | Tests of each transition and of visibility per state |
| `tests/test_transition_matrix.py` | Every state × action × role combination checked against the table, plus visibility through the API |
