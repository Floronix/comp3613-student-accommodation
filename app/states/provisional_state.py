from app.states.listing_state import ListingState
from app.exceptions import InvalidRequest, InvalidTransition


class ProvisionalState(ListingState):

    def transition(self, action, actor_role, feedback=None, reason=None):

        if action == "verify":
            self.require_role(actor_role, {"admin"})
            self.listing.status = "verified"
            self.listing.feedback = None
            return

        if action == "reject":
            self.require_role(actor_role, {"admin"})

            if not feedback or not feedback.strip():
                raise InvalidRequest(
                    "A rejection reason is required"
                )

            self.listing.status = "rejected"
            self.listing.feedback = feedback.strip()
            self.listing.edited_after_rejection = False
            return

        if action == "revise":
            # Feedback is kept so the admin re-reviews against it.
            self.require_role(actor_role, {"landlord"})
            self.listing.status = "pending"
            return

        raise InvalidTransition(
            f"Cannot perform '{action}' while listing is provisional"
        )
