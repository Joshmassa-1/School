# Security Specification & Red-Team Invariants

## Data Invariants
1. All learner data (`UserProfile`, `VocabDeck`, `VocabCard`, `StudySession`) is strictly isolated under `/users/{userId}` and accessible only when `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. Every `VocabDeck`, `VocabCard`, and `StudySession` must declare `ownerId == request.auth.uid` on creation and preserve `ownerId` and `createdAt` immutably on update.
3. Every `VocabCard` and `StudySession` must reference an existing parent `VocabDeck` belonging to the user (`exists(...) || existsAfter(...)`), preventing orphaned records.
4. `StudySession` documents represent immutable historical outcomes and cannot be modified once created.
5. Every string field enforces explicit `.size()` bounds; every ID matches `^[a-zA-Z0-9_\-]+$` and `<= 128` chars.
6. All `createdAt` and `updatedAt` timestamps must equal `request.time`.

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read/write on `/users/userA/cards/card1`.
2. Verified userB attempting `get` or `list` on `/users/userA/cards`.
3. Unverified email (`email_verified: false`) attempting to create `/users/userA/decks/d1`.
4. Identity spoofing: userA creating `/users/userA/cards/c1` with `ownerId: "userB"`.
5. Shadow field injection: creating a `VocabCard` with extra field `isAdmin: true`.
6. Resource poisoning: using a 1500-char `cardId` path variable.
7. Orphaned card creation: creating a `VocabCard` pointing to a non-existent `deckId`.
8. Client-forged timestamp: creating a `StudySession` with backdated `createdAt`.
9. Immutable field tampering: updating `VocabCard.createdAt` or `VocabCard.ownerId`.
10. Session outcome tampering: updating `StudySession.score` after submission.
11. Unbounded array injection: sending 51 entries in `StudySession.missedCardIds` or non-string element `[123]`.
12. Invalid mode enum: submitting `StudySession` with `mode: "hacked_mode"`.
