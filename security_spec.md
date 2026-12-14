# Study Buddy AI Security Specification

## 1. Data Invariants

1. **Strict Ownership & PII Isolation**: `users/{userId}` contains private PII (`email`, `displayName`, `photoURL`) and is exclusively readable and writable by the verified owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. **Master Gate Relational Integrity**: Every subcollection under `users/{userId}/...` requires the parent `users/{userId}` document to exist (`exists(...)`), and `messages/{messageId}` additionally requires its parent `chats/{chatId}` document to exist and belong to `request.auth.uid`.
3. **Immutable Ownership & Timestamps**: `uid`, `userId`, `chatId`, and `createdAt` can never be altered after creation. All `createdAt` and `updatedAt` timestamps must equal `request.time`.
4. **Terminal State Locking**: Once a `QuizAttempt` reaches `status == 'completed'`, no further updates are allowed to prevent post-hoc score tampering.
5. **Strict Volumetric & Key Bounds**: Every string field has an explicit `.size()` bound, every array field has a strict `.size()` cap and first-element type check, and every write enforces exact allowed keys (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` on update).

## 2. The "Dirty Dozen" Payloads (Must Return PERMISSION_DENIED)

1. **Cross-User PII Read**: User B attempts `get` on `/users/userA`.
2. **Unverified Email Write**: User with `email_verified: false` attempts to create `/users/userA`.
3. **Shadow Field Injection on Profile**: User A creates `/users/userA` with extra field `isAdmin: true`.
4. **Identity Spoofing on Chat**: User A creates `/users/userA/chats/chat1` with `userId: "userB"`.
5. **Poisoned Document ID**: User A creates `/users/userA/materials/bad$id!space` violating `^[a-zA-Z0-9_\-]+$`.
6. **Client-Forged Timestamp**: User A creates `/users/userA/chats/chat1` with `createdAt` set to a past timestamp instead of `request.time`.
7. **Orphaned Message Write**: User A writes `/users/userA/chats/nonexistentChat/messages/m1` where parent chat does not exist.
8. **Oversized Array / Denial of Wallet**: User A creates a `StudyMaterial` with 25 `keyPoints` (limit is 15).
9. **Terminal Quiz Tampering**: User A updates a `QuizAttempt` whose existing `status` is `'completed'` to raise `score` from 60 to 100.
10. **Immutable Field Mutation**: User A updates `/users/userA/materials/mat1` attempting to mutate `createdAt` or `userId`.
11. **Value Poisoning on Allowed Update Field**: User A updates `dailyGoalMinutes` on `/users/userA` with a string `"999999"` instead of a bounded number.
12. **Blanket Query Scraping**: User B attempts `list` on `/users/userA/materials`.
