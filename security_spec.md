# Security Specification - Gradly

## Data Invariants
1. A Semester must belong to a valid User ID.
2. Users can only read and write their own data (User profile and Semesters).
3. `updatedAt` must be a server timestamp.
4. `userId` in Semester documents must match the authenticated user's UID.
5. All IDs must be valid (max 128 chars, alphanumeric + underscores/hyphens).
6. Subject credits and grades must be valid types and sizes.

## The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)

1. **Identity Spoofing (User Profile):** Attempt to create a user profile for a different UID.
   - `path: /users/attacker_uid`
   - `auth: { uid: "victim_uid" }`
   - `data: { id: "attacker_uid", name: "Attacker", ... }`

2. **Privilege Escalation:** Attempt to add a non-existent `role` or `isAdmin` field to a user profile.
   - `path: /users/user_uid`
   - `auth: { uid: "user_uid" }`
   - `data: { ..., role: "admin", isAdmin: true }`

3. **Orphaned Semester:** Create a semester for a user that doesn't exist (relational sync check).
   - `path: /semesters/sem_123`
   - `auth: { uid: "user_uid" }`
   - `data: { userId: "non_existent_uid", ... }`

4. **Identity Spoofing (Semester):** Create a semester with a `userId` different from the auth UID.
   - `path: /semesters/sem_123`
   - `auth: { uid: "user_uid" }`
   - `data: { userId: "victim_uid", ... }`

5. **Cross-User Read:** Attempt to get another user's semester record.
   - `path: /semesters/victim_sem_id`
   - `auth: { uid: "attacker_uid" }`
   - `operation: get`

6. **Cross-User List:** Attempt to query all semesters (blanket read test).
   - `path: /semesters`
   - `auth: { uid: "attacker_uid" }`
   - `operation: list` (without where filters)

7. **Resource Poisoning (ID):** Create a semester with a massive document ID.
   - `path: /semesters/[1KB_STRING]`
   - `auth: { uid: "user_uid" }`

8. **Resource Poisoning (Data):** Inject 1MB string into a subject name.
   - `path: /semesters/sem_123`
   - `auth: { uid: "user_uid" }`
   - `data: { subjects: [{ name: "[1MB_STRING]", ... }] }`

9. **Immutable Field Update:** Change the `userId` of an existing semester.
   - `path: /semesters/sem_123`
   - `auth: { uid: "user_uid" }`
   - `update: { userId: "new_uid" }`

10. **State Shortcutting (Terminal Status):** If we had a 'locked' status, trying to update it. (N/A currently but good for future).

11. **Timestamp Spoofing:** Providing a client-side timestamp instead of server timestamp.
    - `path: /semesters/sem_123`
    - `auth: { uid: "user_uid" }`
    - `data: { updatedAt: "2020-01-01T00:00:00Z" }`

12. **Ghost Field Mutation:** Adding a field not in the schema (Shadow Update Test).
    - `path: /semesters/sem_123`
    - `auth: { uid: "user_uid" }`
    - `data: { ..., ghostField: "malicious" }`
