# Blanket Run — Product Requirements

## Purpose
A responsive winter-essentials coordination platform connecting volunteer pickup capacity, collection-point inventory and shelter needs. The primary interface should feel warm, trustworthy and operationally credible rather than like a static hackathon landing page.

## Actors and access
- **Volunteer:** register and sign in, browse/filter donations, inspect collection-point and shelter information, claim one available bundle, progress pickup through collection and transit, see own pickup history.
- **Shelter / NGO:** register a shelter account, maintain its profile and item needs, see incoming donations, confirm receipt and monitor fulfillment.
- **Administrator:** manage collection points, shelters, donations, inventory and reservation release; monitor users, pickups, deliveries and analytics.
- Every backend operation that changes or exposes account-specific data must derive identity and role from the authenticated server session, never from a caller-supplied role.
- Public sign-up only accepts volunteer and shelter roles; admin is provisioned separately.

## Business rules
- Donation bundles are uniquely identified and can be claimed by at most one volunteer at a time.
- Claiming is a backend conditional transaction. A failed/stale claim explains that another volunteer has reserved the bundle and offers other inventory.
- Pickup transitions follow `claimed → picked_up → in_transit → delivered`; eligible cancellations are recorded and an admin can release a cancelled reservation back to inventory.
- Shelter fulfillment compares required quantities with received quantities; shortages never become negative.
- Matching is deterministic: it considers item type, remaining need, available quantities and haversine distance, and may combine several collection points. It is a recommendation, not a claim or AI prediction.
- All sample people, addresses, quantities and activity are explicitly demo data.

## Required pages
Landing; sign-in/sign-up; role-aware dashboard; searchable/filterable donation inventory; shelter needs with progress; pickup management; delivery timeline; admin dashboard with statistics and charts; and an interactive map of sample collection points and shelters.

## Delivery constraints
- The requested AWS stack is the target integration architecture. No AWS credentials were supplied for this build, so AWS Cognito, DynamoDB, Lambda/API Gateway, SNS, Step Functions, EventBridge and S3 calls must be represented by a clearly separated mock adapter and documented connection plan; do not imply those AWS services are live.
- The running demo uses the managed MySQL-compatible development database for persistent account and app state, with an Express API and Better Auth. This is a demo deployment backend, not a claim that DynamoDB/AWS is configured.
- AWS secrets must remain server-side. Demo credentials and sample data are development-only; production must disable demo mode and provision administrators out-of-band.
- Include DynamoDB access-pattern keys, indexes, and the conditional update/transaction used for claim safety in the AWS data-model documentation.
