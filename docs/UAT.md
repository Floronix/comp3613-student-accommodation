# User Acceptance Test Report

## Purpose and scope

These cases cover the acceptance criteria and the main lifecycle, messaging and reporting flows.
The application is a referral platform. Payments, bookings, and contracts are
out of scope.

All 26 scenarios were executed. **26 passed, 0 failed.** Two non-blocking
observations are listed under [Observations](#observations).

## Execution details

| Item | Value |
|---|---|
| Date | 7 December 2026 |
| Tester | Isaiah Bideshi |
| Build | `main` at `4965797` (Merge pull request #27) |
| Environment | Local dev server (`python manage.py run --port 5055`), SQLite, Python 3.14.3 |
| Database | Fresh `python manage.py init` (seeded users plus the seeded listings 1 and 2) |
| Browser | Chromium-based browser |

### How the scenarios were run

- Every flow the UI offers was done by clicking through it: signing in, adding
  and editing listings, Verify, Approve provisionally, Reject, Activate,
  Deactivate, Reactivate, Restore, Resubmit, Delete, filters, View details,
  Message landlord, Reply, Report listing, and Go to listing.
- Some scenarios try actions the UI does not offer to that user, such as a
  landlord verifying, an admin resubmitting, the `submit` action, an
  unsupported area, or restoring a landlord-deactivated listing. In each case
  the UI showed no button for the action. The request was then sent from the
  browser console in the same signed-in session, and its status code and
  message were recorded.
- To check what students could see between steps without signing in again,
  a request was sent as the registered student (`X-User-Id: 2`, no cookie).
  Each final visibility result was then confirmed by signing in as the student.
- Scenarios share listings, so they ran interleaved on one database. The
  listings are listed under [Test data](#test-data).

## Interview scope

| Selected Student Accommodation source | Related UAT scenarios |
|---|---|
| Campus accommodation admin: listing decisions, provisional review, rejection, safety/suitability, deactivation, restoration | UAT-2 through UAT-7, UAT-11, UAT-15, UAT-23 through UAT-26 |
| Landlord: editing, significance of changes, listing availability | UAT-4, UAT-5, UAT-19, UAT-20 |
| Student seeker: availability, search filters, landlord contact, reporting concerns | UAT-3, UAT-9, UAT-10, UAT-12 through UAT-14 |
| Sprint 1 requirements / acceptance criteria (not a separate interview claim) | UAT-1, UAT-8, UAT-16 through UAT-18, UAT-21, UAT-22 |

## Test accounts

(For dev use only.) The web sign-in form uses the **username**, while the JSON
`POST /api/auth/login` uses the email.

| ID | Username | Email | Password | Role / test use |
|---|---|---|---|---|
| 1 | `admin` | `admin@example.com` | `admin-dev` | Admin |
| 2 | `student` | `student@example.com` | `stud-dev` | Student with a registered student ID |
| 3 | `incoming` | `incoming@example.com` | `stud-dev` | Provisional incoming student |
| 4 | `landlord` | `landlord@example.com` | `land-dev` | Landlord 1 |
| 5 | `landlord2` | `landlord2@example.com` | `land-dev` | Landlord 2 |
| 6 | `noid` | `noid@example.com` | `stud-dev` | UAT-8: student with no student ID and provisional = 0 |

None of the seeded accounts is a student without a student ID or the
provisional flag, so the `noid` account was created for UAT-8.

Scenario API requests identify their caller with the `X-User-Id` header
which is a demo shortcut, so these checks don't prove production-level security.

## Test data

All listings belong to Landlord 1.

| ID | Title | Created | Area, price | Used in |
|---|---|---|---|---|
| 1 | Verified Active Flat | Seed (active) | St. Augustine, $3,500 | UAT-3, 7, 10, 15 |
| 2 | Pending Unit | Seed (pending) | Mount Hope, $2,800 | UAT-6, 9, 13, 15, 17 |
| 3 | UAT Garden Studio | UAT-1 | St. Augustine, $3,000 | UAT-1, 2, 4, 6, 9, 12, 13, 14 |
| 4 | UAT Mount Hope Room | UI | Mount Hope, $2,200 | UAT-12, 17, 18, 19, 20, 24 |
| 5 | UAT Rejected Loft | UI | St. Augustine, $3,200 | UAT-5, 23 |
| 6 | UAT Provisional House | UI | St. Augustine, $4,500 | UAT-9, 11, 17 |
| 7 | UAT Revision Cottage | UI | Mount Hope, $2,600 | UAT-17, 25 |
| 8 | UAT Inactive Edit Apt | UI | St. Augustine, $2,900 | UAT-12, 26 |
| 9 | UAT Removable Unit | UI | St. Augustine, $2,000 | UAT-16 |

## Scenarios

| ID | Scenario | Steps | Expected result | Actual result | Status |
|---|---|---|---|---|---|
| UAT-1 | New listing starts as pending | Log in as a landlord and submit a valid listing. | The listing is created with status `pending`. | Listing 3 was submitted through **Add listing**, and the card shows `pending`. | Pass |
| UAT-2 | Verify, then activate | Admin verifies the listing; its landlord activates it. | Status changes to `verified`, then `active`. | Admin **Verify** made listing 3 `verified`, then landlord **Activate** made it `active`. Listings 4, 8 and 9 followed the same path. | Pass |
| UAT-3 | Students see only active listings | Log in as an eligible student and browse listings. | Pending, provisional, verified, inactive, and rejected listings are not shown. | The student saw only active listings 1, 3, 4 and 8. Pending, provisional, verified, rejected and inactive listings were hidden at every check. | Pass |
| UAT-4 | Significant edit and re-verification | A landlord changes the bedrooms of their active listing. Admin verifies the revised listing. The landlord then activates it. | Status returns to `pending` and the listing disappears from student browse during review. After verification and activation, status is `active` and is visible again. | Changing listing 3 from 2 to 3 bedrooms set it to `pending` and hid it from students. After admin **Verify** and landlord **Activate**, it was `active` and visible again. | Pass |
| UAT-5 | Rejected listing | Admin rejects a listing with a reason. Admin tries to move it directly to pending or provisional. The landlord resubmits without editing, then edits it and resubmits. | Admin cannot bypass landlord resubmission. Resubmission without an edit is refused. After an edit, resubmission succeeds and status is `pending`, and the admin sees the rejection reason labelled as previous feedback. | The admin's view of the rejected listing had no review buttons, and attempts to resubmit, approve provisionally or verify were refused, so it stayed `rejected`. The landlord saw the reason, and an unedited resubmit was refused. After an edit, **Resubmit** set it to `pending`, and the admin saw the reason labelled "Previous feedback". | Pass |
| UAT-6 | Unauthorized action | A landlord tries to verify a listing. A second landlord tries to activate the first landlord's listing. | Both requests are refused with `403` and the listing status is unchanged. | Landlord 1 has no **Verify** button, and verifying listing 2 was refused with `403`. Landlord 2's attempt to activate listing 3 was refused with `403`. Neither status changed. | Pass |
| UAT-7 | Admin deactivation and restore | Admin deactivates an active listing for a safety or suitability issue. Its landlord tries to reactivate it. After the issue is resolved and reviewed, admin restores it. | The landlord is blocked from reactivating an admin-deactivated listing. Admin restore succeeds only after review; status is `active`. | The admin deactivated listing 1 with a safety reason, and students could no longer see it. The landlord had no **Reactivate** button, and reactivation was refused. Admin **Restore** made it `active` and visible. See observation O1. | Pass |
| UAT-8 | Eligibility denial | A student with neither a student ID nor the provisional flag browses listings. | Access is blocked with an eligibility explanation. | As `noid`, both dashboard panels showed "Unable to load" with the message "student eligibility required". Browsing, viewing and messaging were all refused. | Pass |
| UAT-9 | Messaging visibility | An eligible student messages an active listing, then tries a non-active listing. | The active-listing message succeeds; the non-active-listing message is blocked. | The message to active listing 3 was sent and appeared under **My messages**. Non-active listings have no message button, and messages to pending listings were refused and not stored. | Pass |
| UAT-10 | Report a listing | A student reports an active listing. Admin views reports. | The report appears in the admin report list with its listing and reason. | The report on listing 1 was submitted. Admin **Student reports** showed listing #1, the reason and the student, and **Go to listing** highlighted the listing. | Pass |
| UAT-11 | Provisional approval and feedback | Admin provisionally approves a pending listing with feedback. The landlord views the feedback and edits the listing to address it. Admin opens the pending list, checks the changes against the feedback and verifies it; the landlord activates it. | The edit returns the listing to `pending`, and the admin sees the earlier feedback labelled as previous feedback. The listing remains hidden from students while provisional, pending and verified. After verification the feedback is cleared; after activation, status is `active` and is visible. | The landlord saw the feedback on listing 6 and edited it. It returned to `pending`, and the admin saw the feedback labelled "Previous feedback". **Verify** cleared the feedback, and **Activate** made it `active` and visible. It was hidden while provisional, pending and verified. | Pass |
| UAT-12 | Student filters | An eligible student filters active listings by area, maximum price, and amenity, using different letter casing for the amenity. | Only matching active listings appear; amenity matching is case-insensitive. | Mount Hope: 4. St. Augustine: 1, 3, 8. Max $2,900: 4, 8. `WIFI`: 1, 3, 4, 8. `PARKING`: 1, 3. St. Augustine + $3,000 + `aC`: 3 (`AC`), 8 (`ac`). | Pass |
| UAT-13 | Direct link visibility and details | A student opens a non-active listing by ID, then an active listing by ID. | The non-active listing returns not found. The active listing opens with price, location, amenities, other property details, and the landlord's phone and email. | Listing 2 (pending) returned not found. Listing 3 opened with area, price, bedrooms, bathrooms, kitchen, description, amenities, and the landlord's phone and email. | Pass |
| UAT-14 | Landlord inbox | A student messages an active listing. Its landlord reads the messages and replies. The student views the reply. | The landlord sees the student's message, and the student sees the landlord's reply. | The landlord saw the student's message on listing 3 and replied. The student saw the reply in **My messages**. | Pass |
| UAT-15 | Invalid transition and action | A landlord tries to activate a pending listing. On a separate active listing, the landlord posts `submit` to the transition endpoint to try to bypass review. | Activation is refused with `409`; the unknown transition action is refused with `400`; neither listing's status changes. | Pending cards have no **Activate** button. Activating listing 2 was refused with `409`, and `submit` on listing 1 was refused with `400`. Neither status changed. | Pass |
| UAT-16 | Remove listing | A landlord removes their own listing. A second landlord tries to remove that listing. | The owner's removal succeeds and the listing disappears from all lists. The second landlord is refused with `403`. | Landlord 2's attempt to delete listing 9 was refused with `403`. Landlord 1 deleted it, and it disappeared from the landlord, admin and student lists. | Pass |
| UAT-17 | Both eligible student pathways | The registered-ID student and provisional incoming student each browse listings and open an active listing. | Both students can access eligible listings; non-active listings remain hidden. | Both students saw the same active listings (1, 3, 4, 6, 8) and opened details with the landlord's contact. Non-active listings stayed hidden. | Pass |
| UAT-18 | Supported accommodation areas | A landlord submits and edits listings using `st_augustine` and `mount_hope`, then tries an unsupported area. | The two supported areas are accepted; the unsupported area is refused and does not change or create a listing. Student area filtering returns only the selected area. | Listing 4 saved with both Mount Hope and St. Augustine. The form only offers these two areas. An unsupported area was refused on create and edit, and no listing was created or changed. Area filtering is covered in UAT-12. | Pass |
| UAT-19 | Minor edit does not trigger review | A landlord changes only the photos or contact details of an active listing. | Status remains `active`, and the listing remains visible to students. | Changing the photos and phone on listing 4 kept it `active`, and students saw the new phone. | Pass |
| UAT-20 | Landlord deactivation and reactivation | A landlord deactivates their own active listing and then activates it again. | The listing moves to `inactive`, then returns to `active`; it is hidden while inactive and visible after activation. | **Deactivate** set listing 4 to `inactive` and hid it. **Reactivate** made it `active` and visible again. | Pass |
| UAT-21 | Listing input validation | A landlord submits listings with a non-positive price, empty amenities, or negative bedroom/bathroom counts. | Each invalid submission is rejected with a clear validation error and no listing is created. | The form blocked a price of 0, negative bedroom and bathroom counts, and empty amenities. Amenities of only commas reached the server, which refused them with "amenities are required". The server also refused each invalid value sent directly. No listing was created. | Pass |
| UAT-22 | Login response and caller errors | Log in with valid credentials, then with an incorrect password. Make an API request without `X-User-Id` and with an unknown user ID. | Valid login succeeds without returning password or password-hash fields. Invalid credentials and missing or unknown caller IDs are rejected; unauthenticated API requests return `401`. | Valid login succeeded, and the response had no `password` or `password_hash`. A wrong password was rejected in the web form and returned `401` from the API. Missing and unknown `X-User-Id` both returned `401`. | Pass |
| UAT-23 | Review reason and feedback required | Admin tries to reject a listing without a reason and provisionally approve one without feedback. | Both requests are refused with `400`; the listing remains `pending`. | The dialogs blocked an empty or blank reason and empty feedback. Sent directly, both requests were refused with `400`. Listing 5 stayed `pending`. | Pass |
| UAT-24 | Restore precondition | A landlord deactivates their own listing. Admin tries to restore it without an admin deactivation. | Restore is refused with `409`; the listing remains `inactive`. | The admin had no **Restore** button on landlord-deactivated listing 4, and the restore request was refused with `409`. It stayed `inactive`. | Pass |
| UAT-25 | Revised provisional listing needs more work or is rejected | Admin provisionally approves a listing with feedback. The landlord changes only its photos. Admin approves it provisionally again with new feedback. The landlord edits it again; admin rejects it with a reason. | Each landlord edit, even a minor one, returns the listing to `pending` with the latest feedback kept for the admin. The new feedback replaces the old. The rejection reason is visible to the landlord. The listing stays hidden from students throughout. | A photo-only edit on listing 7 returned it to `pending` with feedback A kept. The second provisional approval's feedback B replaced A. The next edit returned it to `pending` with B kept. After rejection, the landlord saw the reason. It was hidden from students throughout. | Pass |
| UAT-26 | Significant edit while inactive | A landlord makes a significant change to their own inactive listing and tries to reactivate it. Admin reviews and verifies the change; the landlord activates it. | The edit returns the listing to `pending`; landlord activation is blocked before verification. It becomes active and visible only after admin verification and landlord activation. | A price change on inactive listing 8 set it to `pending`, and activation was refused. It stayed hidden until admin **Verify** and landlord **Activate** made it `active` and visible. | Pass |

## Observations

None of these fail a scenario's expected result. They are logged for follow-up.

| ID | Area | Observation | Seen in |
|---|---|---|---|
| O1 | Admin restore | The landlord has no way to say that the issue behind a force-deactivation is resolved. They can only edit the listing and wait for an admin to restore it. | UAT-7 |
| O2 | Registration | Signing up through `/register` gives an account with no student or landlord role, which shows only "Nothing to show yet". Student and landlord accounts can't be created through the app, they have to be seeded. | UAT-8 setup |

## Screenshots

| Scenario | Screenshot |
|---|---|
| UAT-1: new listing is `pending` | ![UAT-1](screenshots/uat/uat-01-listing-pending.jpg) |
| UAT-3: student sees only active listings | ![UAT-3](screenshots/uat/uat-03-student-browse.jpg) |
| UAT-5: rejected listing in the admin view, review buttons gone | ![UAT-5](screenshots/uat/uat-05-rejected-admin-view.jpg) |
| UAT-8: ineligible student blocked | ![UAT-8](screenshots/uat/uat-08-eligibility-denied.jpg) |
| UAT-10: Go to listing from a student report | ![UAT-10](screenshots/uat/uat-10-report-go-to-listing.jpg) |
| UAT-12: area, price and case-insensitive amenity filter | ![UAT-12](screenshots/uat/uat-12-combined-filters.jpg) |
| UAT-13: listing details with landlord contact | ![UAT-13](screenshots/uat/uat-13-listing-details.jpg) |
| UAT-14: landlord reply | ![UAT-14 landlord](screenshots/uat/uat-14-landlord-reply.jpg) |
| UAT-14: student sees the reply | ![UAT-14 student](screenshots/uat/uat-14-student-sees-reply.jpg) |
| UAT-21: price validation | ![UAT-21](screenshots/uat/uat-21-price-validation.jpg) |
| UAT-23: rejection reason required | ![UAT-23](screenshots/uat/uat-23-reason-required.jpg) |
