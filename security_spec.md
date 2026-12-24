# Pause Security Specification

## Data Invariants

1. **Strict Account Isolation**: Every document lives under `/users/{userId}`. Only the signed-in, email-verified user whose `request.auth.uid == userId` can read, list, create, update, or delete their own documents. Listing `/users` globally is always denied.
2. **Parent Existence Gate**: A `WaitingItem` or `DecisionRecord` can only be created when the owner's `/users/{userId}` `BudgetProfile` exists.
3. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` can never be changed after creation. `createdAt` and `updatedAt` must equal `request.time`.
4. **Strict Key Allowlists & Type Safety**: Shadow/unknown fields are rejected on create (`hasAll` + `hasOnly`) and on update (`affectedKeys().hasOnly(...)`). All strings have `.size()` caps, IDs match `^[a-zA-Z0-9_\-]+$`, enums match allowed values, and numeric amounts are strictly bounded.
5. **No PII Stored in Firestore**: Email and display name stay inside Firebase Authentication session state, not in Firestore collections.

## Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)

1. Unauthenticated read of `/users/alice` -> DENIED
2. Authenticated `bob` reading `/users/alice` -> DENIED
3. Authenticated `bob` listing `/users/alice/decisions` -> DENIED
4. Global list query on `/users` -> DENIED
5. User `alice` creating `/users/alice` with `email_verified: false` -> DENIED
6. User `alice` creating `/users/alice` with `ownerId: "bob"` -> DENIED
7. User `alice` creating `/users/alice` with extra shadow field `{ isAdmin: true }` -> DENIED
8. User `alice` updating `/users/alice` to mutate `ownerId` or `createdAt` -> DENIED
9. User `alice` updating `/users/alice` with `balance: -50` or `savePercent: 150` -> DENIED
10. User `alice` creating `/users/alice/waiting/bad..id` (invalid doc ID) -> DENIED
11. User `alice` creating `/users/alice/decisions/d1` with `action: "hacked"` or 500-char `item` -> DENIED
12. User `alice` creating `/users/alice/decisions/d1` with spoofed `createdAt` != `request.time` -> DENIED
