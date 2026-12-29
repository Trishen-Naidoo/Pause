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

## Server Access

1. **Roles**: every private `/api` route checks the role in the verified token. Accounts without a role are `user`, and the test login is `judge`. Any other role is refused with 403, so setting the Firebase custom claim `role: "suspended"` blocks an account from the API. It does not block direct Firestore access.
2. **Sign-in limits**: the test login allows 15 tries per address every 15 minutes. Private routes allow 60 rejected sign-ins per address every 15 minutes.
3. **Failed sign-in log**: one `sign_in_failed` line per failure, with the reason, route, time and a scrambled address. Never log usernames, passwords or tokens.
4. **Database queries**: PAUSE has no SQL. Use the Firestore SDK with separate path and value arguments, and never build a query from text.
5. **Debts**: `/users/{userId}/debts` holds planning notes only. Nothing in Debt Deleter may write to transactions, balances or a bank.
