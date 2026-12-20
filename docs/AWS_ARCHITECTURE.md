# AWS Target Architecture — Blanket Run

> **Current status:** This environment has no AWS account credentials. AWS integration is not live. The runnable demo uses an Express API, Better Auth and the project's managed MySQL database. External AWS effects are behind `server/adapters/aws/mock.ts`. This document is the connection plan, not evidence of deployed AWS resources.

```mermaid
flowchart LR
  Browser[React app on Amplify Hosting] -->|Cognito hosted sign-in / JWT| Cognito[Amazon Cognito]
  Browser -->|Bearer JWT over HTTPS| APIGW[Amazon API Gateway]
  APIGW --> Auth[Lambda authorizer]
  APIGW --> API[Lambda REST handlers]
  Auth --> Cognito
  API --> DDB[(DynamoDB single-table data)]
  API -->|image/document upload URL| S3[(Amazon S3)]
  API --> SNS[Amazon SNS]
  API --> SFN[AWS Step Functions]
  SFN --> API
  EB[Amazon EventBridge schedule] --> Reminder[Reminder Lambda]
  Reminder --> DDB
  Reminder --> SNS
  SNS -->|email/SMS subscription| People[Volunteers & shelter contacts]
  Admin[NGO administrator] --> Browser
```

## Request and event flow
1. Amplify serves the static React client. Cognito handles account signup/sign-in and returns short-lived identity tokens. The API Gateway authorizer validates token issuer, audience and expiry; Lambda resolves role and ownership from server-side records rather than trusting a browser-supplied role.
2. API Gateway routes authorized JSON requests to Lambda. Lambda validates input, performs conditional DynamoDB writes, and emits domain events. Read operations query purpose-built keys/indexes, not table scans.
3. A pickup claim uses a conditional write (shown below) or `TransactWriteItems` to reserve an available donation and create exactly one pickup record. Contenders that lose the condition receive HTTP 409 and the user-facing stale-reservation message.
4. A successful reservation emits SNS notifications to the volunteer and collection point. Multi-stage delivery, cancellation and confirmation can be coordinated with Step Functions; EventBridge schedules stale-reservation checks and reminders. S3 stores optional donation photos and private shelter documents using short-lived signed URLs.
5. DynamoDB TTL may expire temporary idempotency/notification-deduplication records only; it must not be used as a substitute for business-state transitions or delivery history.

## DynamoDB single-table proposal
Partition key `PK` and sort key `SK`; all records include `entityType`, `createdAt`, and relevant `updatedAt` / status fields.

| Record | PK | SK | Purpose |
|---|---|---|---|
| User | `USER#<userId>` | `PROFILE` | User name, role, contact and Cognito `sub` |
| Collection point | `POINT#<pointId>` | `PROFILE` | Address, coordinates, instructions |
| Donation | `DONATION#<donationId>` | `PROFILE` | Item, quantities, `status`, `version`, `collectionPointId` |
| Donation by point | `POINT#<pointId>` | `DONATION#<status>#<createdAt>#<donationId>` | Point inventory list and status filtering |
| Shelter | `SHELTER#<shelterId>` | `PROFILE` | Shelter location and owner/contact |
| Shelter need | `SHELTER#<shelterId>` | `NEED#<itemType>` | Required/received quantities |
| Pickup | `PICKUP#<pickupId>` | `PROFILE` | Volunteer, donation, shelter, quantity and status timestamps |
| User pickup history | `USER#<volunteerId>` | `PICKUP#<claimedAt>#<pickupId>` | Volunteer activity/history |
| Shelter deliveries | `SHELTER#<shelterId>` | `PICKUP#<status>#<claimedAt>#<pickupId>` | Incoming/fulfilled records |
| Outbox event | `OUTBOX#<pickupId>` | `EVENT#<eventId>` | Idempotent notification/workflow dispatch |

### Indexes and geography
- **GSI1 (`GSI1PK`, `GSI1SK`)**: `INVENTORY#<itemType>#<status>` / `POINT#<pointId>#<donationId>` for available inventory filtering and point aggregation.
- **GSI2**: `USER#<volunteerId>` / `PICKUP#<claimedAt>#<pickupId>` for history; projected `status` and destination.
- **GSI3**: `SHELTER#<shelterId>` / `PICKUP#<status>#<claimedAt>#<pickupId>` for shelter fulfilment.
- DynamoDB does not natively radius-query arbitrary latitude/longitude. Store a geohash prefix in a geography index or query a bounded set of geohash cells and compute final Haversine distances in the service. The demo uses a deterministic Haversine matcher over listed sample records.

## Atomic pickup reservation
The donation record is the authority for reservation. The conditional update is executed in a DynamoDB transaction with the new pickup item and an idempotency key. Example single-item condition:

```text
UpdateExpression: SET #status = :reserved, volunteerId = :volunteer,
                  shelterId = :shelter, reservedAt = :now,
                  version = if_not_exists(version, :zero) + :one
ConditionExpression: #status = :available AND availableQuantity >= :quantity
ExpressionAttributeNames: {"#status": "status"}
```

For a transaction, `TransactWriteItems` groups (a) `Update` of `DONATION#id / PROFILE` with the same condition, (b) `Put` of `PICKUP#uuid / PROFILE` with `attribute_not_exists(PK)`, and (c) optional outbox `Put` with its own idempotency key. Cancellation/release is another conditional transaction and is allowed only while the pickup is cancellable and the donation is still reserved by that same pickup. Conditional-check failures become HTTP 409; never infer success from the client UI.

## AWS connection checklist
1. Create separate AWS development/production accounts or environments; configure least-privilege Lambda execution roles.
2. Create a Cognito user pool/app client (no embedded secret in browser), API Gateway JWT authorizer, Lambda handlers, DynamoDB table/indexes, SNS topics/subscriptions, Step Functions delivery definition, EventBridge rule, and S3 buckets with block-public-access and CORS limited to the actual app origin.
3. Store only public pool/region/client identifiers in the client build; store AWS operational credentials in IAM roles/Secrets Manager, never React environment variables.
4. Implement the repository interface against DynamoDB, create and test a conditional write/transaction contract, deploy schema/index changes safely, and preserve audit events.
5. Configure Amplify Hosting build settings and per-environment variables. Validate auth, item ownership, concurrent claim races, cancellation, notification idempotency, retention, backups, monitoring and cost alarms before any real donation data is used.
