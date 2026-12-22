# EduLog Pro Security Specification

## 1. Data Invariants
1. Every teacher-owned record (`classes`, `students`, `learningObjectives`, `attendance`, `grades`, `journals`) must carry an immutable `ownerId` matching `request.auth.uid` on create and update.
2. Users cannot assign themselves the `admin` role or elevate their account `status` from `pending`/`suspended` to `active` on self-update.
3. All document IDs match `^[a-zA-Z0-9_\-]+$` with maximum length 128–200 characters.
4. Personally Identifiable Information (`email`, `nip`) in `/users/{uid}` is readable only by the owner (`uid == request.auth.uid`) or an administrator (`isAdmin()`).
5. Global settings (`/settings/{settingId}`) are writable only by verified administrators (`isAdmin()`).
6. Audit logs (`/auditLogs/{logId}`) are strictly append-only (`update` and `delete` denied), readable only by administrators, and `actorUid` must match `request.auth.uid` on create.
7. List queries on teacher collections enforce `resource.data.ownerId == request.auth.uid || isAdmin()` at the rules layer.
8. Admin email check strictly requires `request.auth.token.email_verified == true`.

## 2. Adversarial Test Scenarios (Dirty Dozen)
1. **Identity Spoofing on Class Create**: Teacher sets `ownerId` to another teacher's UID. Expected: `PERMISSION_DENIED`.
2. **Self-Role Escalation**: New teacher registers with `role: "admin"`. Expected: `PERMISSION_DENIED`.
3. **Self-Approval Escalation**: Pending teacher updates their own `status` to `"active"`. Expected: `PERMISSION_DENIED`.
4. **Shadow Field Injection**: Client adds `isVerified: true` on student create. Expected: `PERMISSION_DENIED`.
5. **Cross-Tenant Read**: Teacher A runs `list` on `/students` without scoping to their own `ownerId`. Expected: `PERMISSION_DENIED`.
6. **Cross-Tenant Update**: Teacher A modifies Teacher B's grade record. Expected: `PERMISSION_DENIED`.
7. **Unverified Email Spoof**: Caller sets matching admin email with `email_verified: false`. Expected: `PERMISSION_DENIED`.
8. **ID Poisoning**: Creating a document with a 500-character ID or special characters (`../../etc`). Expected: `PERMISSION_DENIED`.
9. **String Flooding**: Submitting a 10,000-character journal topic. Expected: `PERMISSION_DENIED`.
10. **Immutable Owner Tampering**: Updating an existing class to reassign `ownerId`. Expected: `PERMISSION_DENIED`.
11. **Global Settings Tampering**: Non-admin teacher attempts to change `registrationMode`. Expected: `PERMISSION_DENIED`.
12. **Audit Log Erasure**: Non-admin or admin attempts to delete/edit an entry in `/auditLogs`. Expected: `PERMISSION_DENIED`.

## 3. Administrasi Guru Invariants
1. Shared official calendars (`/schoolCalendars/{calendarId}`) and official teaching schedules (`/teachingSchedules/{scheduleId}` with `isOfficial: true`) are writable only by administrators (`isAdmin()`) and readable only by verified active users belonging to the matching `schoolId` (legacy profiles without `schoolId` map strictly to `'school_default'`).
2. Personal teacher administration records (`teacherCalendarEvents`, `effectiveWeeks`, `curriculumPlans`, `lessonPlans`, personal `teachingSchedules`, `documentTemplates`, `adminArchives`) require immutable `ownerId == request.auth.uid` on create/update and are readable only by the owner or an administrator.
3. Non-admin users cannot modify their own `schoolId` field on `/users/{uid}` update.
4. `learningObjectives` preserves existing required fields and IDs while permitting optional curriculum metadata (`cpId`, `subject`, `phase`, `academicYear`, `semester`, `material`, `indicators`, `timeAllocation`, `sequence`).
5. Revision logs (`/documentRevisions/{revisionId}`) are strictly append-only (`update` and `delete` denied), with `ownerId == request.auth.uid` and `changedByUid == request.auth.uid` on create.
6. All optional AI assistance runs exclusively server-side (`/api/ai/assist`) via `@google/genai` with `process.env.GEMINI_API_KEY` (never exposed to the client) and never sends student PII.

