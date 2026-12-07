# AGENT_START.md: Sæludagar website

> This is the complete, standalone specification for you, the coding agent. The original planning files are in `docs/` (`requirements.md`, `saeludagar-notes.txt`) for reference only; where they differ from this document, this document wins. Build one milestone at a time (section 13), then stop and wait. `README.md` (Status) says which milestones are built and which is next.

---

## 1. Goal

Build a bilingual (Icelandic/English) website for the school's Sæludagar. It runs at saeludagar.is on the school's own server, built with Node.js, EJS, SCSS, SQLite and plain JavaScript.

Students log in with their kennitala and a personal 6-digit code. They browse the school's events (viðburðir), filter them by study programme (braut), and sign up for at most 4. Teachers create and publish events, manage participant lists, post messages to participants, and mark attendance on the day. After a student's attendance is marked, the student chooses which of their own courses (áfangar) gets 4 absence points (fjarvistarstig) removed. An admin imports student data from a CSV file, sets the dates, downloads a file of login codes that the school mails out from its own mail system, and downloads a CSV export for the school office, which enters the deductions into Inna (the school's student information system).

The MVP must be finished and approved by school management by **1 February 2027**, for Sæludagar in **March 2027**. Work in milestones (section 13), starting with a scaffold and the data model only.

---

## 2. Background

### What Sæludagar is
Sæludagar are a few days in the school year when attendance is optional. During those days the school runs events, and students sign up for the ones they want.

The last Sæludagar were in spring 2026:
- Sign-up ran 5–8 March 2026.
- The days themselves were 11–12 March 2026.
- The school's email pointed students to saeludagar.is.

The next Sæludagar are expected in March 2027 on the same pattern. The admin enters the real dates in the system.

### How absence points work
Students build up absence points (fjarvistarstig) in each course. A student who attends Sæludagar events can have some of those points removed. The rules come from the school's email to students of 8 March 2026:

> "Hver mæting á viðburð gildir sem 4 stig í einum áfanga."
> (Each attendance at an event counts as 4 points in one course.)
>
> "Hægt er að fá að hámarki 4 stig dregin frá í hverjum áfanga, í allt að 4 áföngum (samtals 16 stig)."
> (At most 4 points can be removed per course, in up to 4 courses: 16 points in total.)

| Events attended | Points removed | Split |
|---|---|---|
| 4 | 16 | 4 points in each of 4 courses |
| 3 | 12 | 4 points in each of 3 courses |
| 2 | 8 | 4 points in each of 2 courses |
| 1 | 4 | 4 points in 1 course |

The site never touches Inna. It only records which of the student's courses each attended event should count against. The office then enters the deductions into Inna from a CSV export. The site does not know any student's current absence balance.

### Glossary
Use these Icelandic terms in the Icelandic UI.

| Term | Meaning |
|---|---|
| Sæludagar | The optional-attendance days, and the product name |
| viðburður (pl. viðburðir) | Event. The early planning files said "atburður", but the UI must say **viðburður** |
| áfangi (pl. áfangar) | Course, identified by a course code such as STÆR2BH05 |
| braut / námsbraut | Study programme, e.g. Starfsbraut, Rafmagnsbraut, Jarðfræðibraut |
| fjarvistarstig | Absence points |
| kennitala (pl. kennitölur) | Icelandic national ID: 10 digits, often written with a hyphen as 6+4 digits |
| Kennarakóði | A teacher's personal login code |
| Mótshaldari/Veitandi | Event host or provider (free text; may be outside the school) |
| Þátttökugjald | Participation fee (display only) |
| Uppselt | Full: no places left |
| Inna | The school's student information system, where absences are recorded |
| Þínir viðburðir | "Your events", the student's section of the front page |

### People named in the planning notes
- **Berglind** supplies the student data as a CSV file.
- **The kerfisstjóri** (system administrator) is expected to run the server. They were also expected to provide SMTP access; on 4 December 2026 the project owner decided that the site sends no email (BR-74).
- **Sigurður Fjalar** is the contact for Starfsbraut.
- **Starfsbraut, Rafmagnsbraut and Jarðfræðibraut** were listed next to "sér-atburður / ferðaatburður" (special and trip events). Those events follow the same rules as all others.
- **"Gögn gæji"** (a data person) is also named, but their role is not defined.
- **School management** signs off on the rules and the site before launch.

---

## 3. Users and roles

The site has four roles. A co-teacher is an event manager (BR-67) acting on an event they were added to, not a separate account type.

| Role | Can do | Cannot do |
|---|---|---|
| **Guest** (not logged in) | View the front page (Sæludagar days, published events, search, sort and braut filter) and the Upplýsingar page. View published event pages with sign-up counts. Switch language and light/dark mode. Read the privacy notice. Log in. | Sign up for events. See drafts. See anyone's name. |
| **Student** | Everything a guest can. Sign up for and cancel events within the rules in section 4. Use "Þínir viðburðir" on the front page. Choose a course for each attended event, and change it until the deadline. | Have more than 4 sign-ups, or more than 2 on one day. Sign up for overlapping events. Sign up or cancel outside the sign-up window. See who else signed up. Choose a course that is not theirs, or the same course twice. Change choices after the deadline. Open teacher or admin pages. |
| **Teacher** (as event owner) | Create events as drafts. Preview an event exactly as students will see it, then publish it. Edit and delete events (rules apply). Add and remove co-teachers. See participants (name, braut, email). Add students by searching for their name, and remove students. Copy all participant emails. Post a message to the participants, shown on the event page (BR-50). Print the participant list. Mark attendance. | See or edit other teachers' events unless added as a co-teacher. See any kennitala. Delete an event once attendance has been marked. Push a student past 4 sign-ups, past 2 on one day, or into an overlap when adding them. Open admin pages. |
| ↳ **Co-teacher** (an event manager, BR-67, added to an event by its owner or an admin) | Everything the owner can do on that event, except the two things in the next column. | Delete the event. Add or remove co-teachers. |
| ↳ **Event manager** ("viðburðastjóri": teachers, and any student an admin gives the role, BR-67) | What a teacher can do with events. A student with the role also keeps everything a student can do. | Open admin pages. |
| **Admin** (a teacher account with the admin flag; logs in like any teacher) | Everything an owner can do, on every event. Set the Sæludagar days, the sign-up window and the course-choice deadline. Import the student CSV. Make the code file and invalidate a user's code (BR-75, BR-76). Create teacher accounts, deactivate or reactivate teachers, grant or revoke admin rights, make an active student an event manager or take that role away (BR-67), and move an event to another event manager (BR-72). Download the office export. Purge data. View the audit log. | Change the four fixed numbers 4 / 4 / 4 / 2 (they live in code). Write to Inna. |

Office staff do not use the site. An admin gives them the export file.

---

## 4. Business rules

Each rule has an ID that tests and section 16 refer to. In these rules, "teacher" includes co-teachers and admins unless the rule says "owner".

### Login and accounts
- **BR-01** The user can type a kennitala as 10 digits, with or without a hyphen after the 6th digit (`0000000001` or `000000-0001`). The system removes the hyphen and always stores and compares a 10-digit string. Any other input is rejected with a validation message.
- **BR-02** There is one login form for everyone: kennitala + 6-digit code. After logging in, everyone lands on the front page, which holds their own events and, for those who manage events, the events they manage (changed on 2 November 2026).
- **BR-03** Only active accounts can log in. An active account is either a student in the latest CSV import or an active teacher account.
- **BR-04** Every failed login shows the same message: "Kennitala eða kóði er rangur" / "Incorrect kennitala or code". This covers an unknown kennitala, a wrong code, an inactive account and a locked account.
- **BR-05** After 5 failed attempts for the same kennitala, that kennitala cannot log in for 15 minutes, even with the correct code.
- **BR-06** Every student and teacher has a personal 6-digit numeric code. Codes are stored only as hashes. The first digit is never 0, so that a spreadsheet program does not drop a leading zero when the school opens the code file (BR-75) (changed 4 December 2026).
- **BR-07** Removed on 4 December 2026 (BR-74, BR-75). It was: an admin sent every student a new code by email.
- **BR-08** Removed on 4 December 2026 (BR-74, BR-76). It was: a user asked for a new code by email with "Fá nýjan kóða". `/login/new-code` no longer exists and answers 404.
- **BR-09** A session ends after 2 hours of inactivity for students, and after 12 hours for teachers and admins.
- **BR-10** An admin creates a teacher account with name, email and kennitala. The account has no code until the admin makes the next code file (BR-75), and the page says so after creating it (changed 4 December 2026: until then the system emailed the teacher a code).
- **BR-11** An admin can deactivate or reactivate a teacher account, and can grant or revoke the admin flag. A deactivated teacher cannot log in. Their events remain, and admins manage them. An admin can move such an event to another event manager (BR-72), and when a deactivated teacher still owns events the page says how many (changed 24 November 2026, audit A-09). An admin cannot deactivate their own account or revoke their own admin flag; another admin can.
- **BR-12** A kennitala can belong to only one account, either a student or a teacher.
- **BR-13** The first admin account is created by a command run on the server.
- **BR-75** The code file ("Innskráningarkóðar", `/admin/codes`, admins only) is how login codes leave the site (BR-74). The school mails the codes out itself from its own mail system (decided 4 December 2026).
  - The admin chooses one of two scopes:
    - "Notendur án kóða" (users without a code): every active account, student or teacher, that has no code. Nobody else's code changes.
    - "Allir nemendur" (all students): every active student gets a new code, and the code each had stops working. Teachers are not in this scope. The page warns about this and the admin must tick a confirmation box; the server refuses the request without it.
  - Making the file generates a new code (BR-06) for each account in scope and stores only its hash. All the hashes are written in one transaction, and only for accounts still in scope at that moment: still active, and for "users without a code", still without one. The file holds exactly the accounts whose hash was written.
  - The file is CSV in the same format as the office export (section 8): UTF-8 with a BOM, `;` delimiter, CRLF line endings, the same quoting and the same guard against text that a spreadsheet would run as a formula. Header `nafn;netfang;kodi`. One row per account: name, email address, code. Sorted by name in Icelandic order. It never holds a kennitala. File name `saeludagar-kodar-<UTC date YYYY-MM-DD>-<UTC time HHMM>.csv`.
  - The file exists only in the server's memory, never on disk and never in the database. It is kept for at most 10 minutes for the admin who made it, who can download it as often as needed during that time (`GET /admin/codes/file`, `Cache-Control: no-store`). After 10 minutes it is discarded. Making a new file discards that admin's earlier one, and a restart of the site discards it too. The page says plainly that the file is the only copy of the codes: if it is lost, new codes have to be made.
  - Only one file is made at a time. A second request while one is being made is refused with a message and changes nothing.
  - When nobody is in the chosen scope, nothing is made and the page says so.
  - The site's part ends with the download. The admin sends the codes from the school's own mail system (for example with a mail merge); the site does not send them and does not know whether they were sent.
  - The admin home card and the import page show how many active users have no code. The import page then shows a button to the code file page ("Flytja út innskráningarkóða" / "Export verification codes"), so that after an import the admin is led straight to it.
  - Making a file is written to the audit log (BR-56): who made it, when, the scope and the number of codes in it. Nothing is written when no file was made (decided 7 December 2026).
- **BR-76** "Ógilda kóða" (invalidate a code): on `/admin/codes` an admin can search the active accounts, students and teachers, by a fragment of the name. At most 20 results are shown, each with name, role or braut, email address and whether the account has a code. The admin can invalidate one account's code. That account then has no code and cannot log in, its sessions are deleted, and it is in the next "users without a code" file (BR-75). An admin cannot invalidate their own code; another admin can. This replaces both "Fá nýjan kóða" and sending a teacher a new code, and it is the way to handle a lost code, a code that never arrived and a code someone else has learned (decided 4 December 2026). Invalidating a code is written to the audit log (BR-56): who did it, when, and whose code it was. A refused request writes nothing (decided 7 December 2026).

### Student data
- **BR-14** Student data comes only from a CSV file that an admin uploads, in the format in section 8 (one row per student per course).
- **BR-15** The uploaded file is never written to disk or to the database. It is parsed in memory and then discarded.
- **BR-16** An import is all-or-nothing. If any row has an error, nothing is saved and every error is listed with its line number.
- **BR-17** An import updates the student list. Students are matched by kennitala:
  - New students are added.
  - Students already in the system get their name, email, braut and course list replaced. If the new list no longer has a course the student gave points to (BR-69), that choice is cleared and the points return to the student to give to another course (decided 13 November 2026). The audit log records it, and the summary before the confirm counts those choices. The message after the import also gives the number of course choices cleared (changed 24 November 2026, audit A-13). After the course-choice deadline the choice is kept instead, because the student could no longer give the points to another course (BR-44); "Fjarvistastig" then still lists that course, marked as no longer on the student's list.
  - Every student in the file becomes active.
  - Active students who are missing from the file become inactive and can no longer log in.
  - For each newly inactive student, sign-ups without marked attendance are deleted, which frees the places. Sign-ups with marked attendance, and their course choices, are kept for the export.
- **BR-18** The braut list, used both for filtering and for tagging events, is the set of distinct braut values among active students.
- **BR-19** Kennitölur are stored encrypted (reversibly) with a key kept outside the database. Lookups use a keyed hash (section 8).

### Events
- **BR-20** An event has these fields:
  - title: Icelandic required, English optional
  - host/provider (Mótshaldari/Veitandi)
  - zero or more brautir; choosing any makes the event only for students of those brautir (BR-24)
  - short description ("Stutt lýsing"): Icelandic required, English optional, one line of at most 200 characters; it is the text on the event's card (added 30 November 2026, RED)
  - description ("Nánari lýsing" in the form): Icelandic required, English optional; it is the full text on the event page
  - maximum participants
  - participation fee (Þátttökugjald)
  - up to 5 optional images (BR-27)
  - date, start time, end time and location
  
  The owner can add co-teachers. An event saved before schema version 5 has no short description until one of its managers adds one; its card shows the start of the description until then, and the form asks for a short description the next time the event is saved.
- **BR-21** An event's date must be one of the Sæludagar days set by the admin, and its end time must be after its start time.
- **BR-22** A new event starts as a draft. Only the owner, co-teachers and admins can see drafts. A teacher can preview the event exactly as students will see it, then publish it.
- **BR-23** Guests and students see only published events, and guests can view them without logging in. An event page shows how many have signed up, the maximum, and "Uppselt" when full. Students never see other participants' names, except a student who manages the event (BR-67; open question 21): "Hópur" on the event page lists them only for the event's owner, its co-teachers and admins (BR-68).
- **BR-24** Brautir work like this on an event (changed 30 November 2026, RED: until then a separate flag, "Aðeins fyrir nemendur brautar", decided whether the brautir restricted the event or were only filter tags):
  - No braut: the event is for everyone.
  - One or more brautir: only students whose braut is one of the event's brautir can sign themselves up. A student with no braut cannot.
  - Everyone still sees such an event, in the lists and on its own page, marked "Aðeins fyrir: {brautir}" (decided 30 November 2026). A logged-in student it is not for gets no "Skrá" control, on the card or on the event page, only the reason. The server refuses the sign-up whatever the page showed (BR-32, BR-34). A guest's "Skrá" still goes to log in, because a guest's braut is not known.
  - A teacher adding a student by hand may still override the rule (BR-37), and that student sees and can cancel the sign-up like any other.
- **BR-25** Guests and students can filter the event list by braut.
- **BR-26** The participation fee is a whole number of ISK and is shown on the event. A fee of 0 is shown as "Ókeypis" / "Free". No payment happens on the site.
- **BR-27** Images are optional: up to 5 per event (decided 13 November 2026), each a JPG, PNG or WebP file of at most 2 MB. The first is the one on the event's card. The event page shows them one at a time, with arrows to step through them when there is more than one. The arrows go round, and the images always move the way the arrow points: after the last image the first comes in from the right, and before the first the last comes in from the left (changed 30 November 2026, RED: until then the strip ran back across every image). An event without an image shows a default image.
- **BR-28** A published event can still be edited after students have signed up, with these limits:
  - The maximum cannot be set below the number already signed up.
  - Changing the date, start time, end time or location sends nothing. The site does not tell the participants; the event's managers can post a message (BR-50) or email them from their own mail program (changed 4 December 2026: until then every student signed up got an automatic email).
  - Existing sign-ups are not checked again for overlaps or for the limit of 2 on one day (BR-65), so moving an event to another day can leave a student with more than 2 that day. They can cancel while the sign-up window is open (BR-36); after it closes, only a teacher can remove them (BR-37; open question 23).
- **BR-29** Only the owner or an admin can delete an event. Deletion is blocked once attendance has been marked for any participant. Otherwise, the sign-ups are deleted, so they no longer count toward that student's 4. Deleting sends nothing, and the confirmation text says that the site does not tell the students signed up (changed 4 December 2026: until then each of them got an email). Deleting an event that someone else has just deleted counts as done, not as an error (changed 24 November 2026, audit A-13).
- **BR-30** Special and trip events (sér-atburður / ferðaatburður) follow exactly the same rules as other events.
- **BR-71** Event images are stored without their metadata. Before an image is saved, everything not needed to show it is removed: EXIF (GPS position, time, device, embedded thumbnail), XMP, IPTC and comments, in JPG, PNG and WebP files, the reserved JPEG segments, and any bytes after the end of the image. Only the orientation is kept, so that a phone photo still shows the right way up, and the colour profile and, in PNG, the colour signal (`cICP`). The image is not re-encoded. A file that cannot be read as an image of its type is refused with a message, and nothing is saved. No package is added for this (decided 24 November 2026, audit A-02).
- **BR-72** An admin can move an event to another active event manager ("Færa umsjón"), on the event's management page, which "Allir viðburðir" leads to (it was on the edit page until 30 November 2026, RED). The new owner gets everything the owner had; if they were a co-teacher of the event, that link is removed. The former owner keeps no access to it unless they are added as a co-teacher. Sign-ups, attendance and the event itself do not change, and nobody is emailed. Only admins can do this; an owner cannot give their own event away (decided 24 November 2026, audit A-09).

### Sign-up
- **BR-31** The admin sets one sign-up opening time and one closing time, and they apply to all events. Students can sign up and cancel only between those times.
- **BR-32** A student can sign up for an event only if all of these hold:
  - the sign-up window is open
  - the event is published
  - the event is not full
  - the braut rule (BR-24) allows it
  - the student has fewer than 4 sign-ups
  - the student has fewer than 2 sign-ups on the event's date (BR-65)
  - the event does not overlap any event the student has already signed up for
- **BR-33** Two events overlap if they are on the same date and `startA < endB` and `startB < endA`. Back-to-back events, where one ends at 12:00 and the next starts at 12:00, do not overlap.
- **BR-34** When a sign-up is refused, the student is told why. For an overlap, the message names the event it clashes with.
- **BR-35** Student sign-ups never push an event past its maximum, even when many students sign up at the same moment. The only exception is a teacher adding a student by hand (BR-37).
- **BR-36** A student can cancel a sign-up while the window is open, and the place becomes free immediately.
- **BR-37** Teachers can add students to their event and remove them. To add a student, the teacher searches by name; results show name and braut, never the kennitala. When a result has the same name and the same braut as another matching student, that result also shows the school email, so the teacher can tell them apart, even if the other student is beyond the 20 results shown (decided 24 November 2026, audit A-11; the audit proposed showing it for every result, the owner chose only for namesakes). A teacher adding a student may override the event's own limits (maximum, braut rule, sign-up window), but not the student's limits (at most 4 sign-ups, at most 2 on one day, no overlaps). A student whose attendance is marked cannot be removed: the teacher unmarks the attendance first (open question 13). A student added by hand gets no email; they see the event under "Þínir viðburðir" (changed 4 December 2026 by the project owner's decision of that day, which reverses audit finding A-04: from 24 November 2026 until then such a student was emailed).

### Attendance and absence points
- **BR-38** Attendance is one checkbox per participant ("mætti" / present). It starts unticked and is saved as soon as it changes. Nobody marks their own attendance: for an event manager who is signed up for an event they manage (BR-67), another manager of the event or an admin does it (decided 13 November 2026). On a phone with a poor connection no tick is lost silently: a save that gets no answer in 15 seconds is given up, the tick goes back and the page says so, and the saves after it are still tried. After a save that got no answer, "Vista" sends that row again, so the page and the stored attendance agree. The page also says when the login has ended, so the teacher logs in again (changed 24 November 2026, audit A-10).
- **BR-39** Attendance can be marked or changed from 00:00 on the event's date until the course-choice deadline. After that it is read-only. While the admin has not set the deadline, attendance stays open from the event's date (decided 15 October 2026), so a forgotten deadline never stops a teacher on the day.
- **BR-40** Each marked attendance entitles the student to have 4 absence points removed from exactly one course.
- **BR-41** On the "Fjarvistastig" page (BR-69), the student gives the 4 points of each marked attendance to one of their own courses. The course list comes from the CSV (BR-17). A choice exists only while the attendance is marked; unmarking attendance deletes the choice.
- **BR-42** A student can choose each course for at most one event, because a course can lose at most 4 points.
- **BR-43** Because of BR-32, a student has at most 4 sign-ups. That means at most 4 attended events and at most 16 points in total.
- **BR-44** The admin sets the course-choice deadline. The student can change choices until then; after it, choices are read-only.
- **BR-45** There is no approval step. A marked attendance plus the student's course choice go straight to the export.
- **BR-46** The site does not store or check students' absence-point balances.
- **BR-47** Four numbers are constants in one code module, not admin settings: 4 points per attendance, 4 points maximum per course, 4 sign-ups maximum per student, and 2 sign-ups maximum per student on one day.

### Office export
- **BR-48** The office export is a CSV file with one row per marked attendance. Columns: kennitala, name, braut, course, points (4), event, date and `merkt_af` (who marked the attendance): `kennari` for a teacher or admin account, `nemandi` for a student who manages the event (BR-67), empty when that account no longer exists. The office can thus see attendance that a student marked (changed 24 November 2026, audit A-04; the audit's alternative, a teacher confirming such attendance, was not chosen). If the student has not chosen a course, the course column is empty.
- **BR-49** The admin can download the export at any time. Before the course-choice deadline the page marks it as provisional; after the deadline it is final.

### Teacher communication and lists
- **BR-50** A teacher can reach everyone signed up for an event in two ways:
  - Copy all the email addresses, to paste into BCC in their own mail program.
  - Post a message from the site ("Ný tilkynning"). It is shown on the event page under "Tilkynningar" (BR-73). No email is sent (BR-74) (changed 4 December 2026: until then the message was also emailed from the school's noreply address).

  At most one message per event every 5 minutes, whoever of the event's managers posts it. A second one inside that time is refused and the form, with what was typed, says how many minutes remain (changed 24 November 2026, audit A-05). A message can be posted while nobody is signed up yet, because students who sign up later see it (BR-73).
- **BR-51** The printable participant list shows each participant's name and braut, plus an empty attendance box.
- **BR-73** "Tilkynningar": every message posted to an event's participants on the site (BR-50) is kept and shown on the event page, directly below the description, newest first, with its subject, its text and when it was posted. The section is shown to the students signed up for the event, to its owner and co-teachers, and to admins. Guests, students who are not signed up and teachers who do not manage the event do not get the section at all. A student who signs up later sees the earlier messages, and one who cancels no longer sees any. The sender is not named, so a student who manages the event is not named either (BR-68). When no message has been posted, the section says so. The messages go with the event when it is deleted, and the purge deletes them all (BR-55). (Decided 30 November 2026, RED. The brief asked to restore the section; it had not existed, and the project owner chose to build it from "Senda póst". Since 4 December 2026 a message is only posted here, never emailed, BR-74.)

### Email
- **BR-52** Removed on 4 December 2026 (BR-74). It was: every email the system sent held the Icelandic text first and the English text below it.
- **BR-53** Removed on 4 December 2026 (BR-74). It was: bulk sending was throttled, and emails went out in order of priority.
- **BR-74** The site sends no email. It has no SMTP connection, no outbox, no email templates and no package for mail. Nothing the site does causes an email. Login codes reach people only through the code file (BR-75). The school's office could not give the site a way to send mail, so the school sends each student their code itself, once a term, to the student's school address, from the school's own Microsoft 365 mail, using a file from the site (decided 4 December 2026).

### Admin settings and data lifecycle
- **BR-54** The admin sets the Sæludagar days, the sign-up opening and closing times, and the course-choice deadline.
- **BR-55** An admin can purge the data after the export. The site does not refuse a purge earlier than that (decided 20 November 2026; open question 24): the admin types a confirmation word, and while the course-choice deadline has not passed the page warns that the export is not final (BR-49). If nobody has purged 30 days after the course-choice deadline, the system purges automatically.
  - A purge deletes all student data: students, course lists, codes, sign-ups, attendance, course choices, student sessions, the messages posted to events' participants (BR-73), and the audit log.
  - It sets every event back to draft.
  - Teacher accounts and events are kept. An event owned by a student who is an event manager (BR-67) is kept too: it moves to the admin who runs the purge (decided 17 November 2026), and the student's co-teacher links are removed with the student. The automatic purge, which no admin runs, gives such an event to the active admin whose account is oldest, or to the oldest admin account when none is active. With no admin account at all it cannot keep such an event, so it changes nothing, logs why, and tries again at the next check.
  - The settings page refuses a course-choice deadline that would make the automatic purge run at once: one that passed 30 days ago or more with no purge since. A mistyped date therefore cannot delete the student data; an admin who wants the data gone uses the purge page (decided 20 November 2026).
- **BR-56** The system keeps an audit log of who changed attendance, sign-ups and course choices, of who gave or took away the event-manager role (BR-67), and of who made a code file or invalidated a code (BR-75, BR-76), and when. An entry about a code file holds its scope and its number of codes, and an entry about an invalidated code holds whose code it was; neither ever holds a code. Admins can view it. The purge deletes it. (The code entries were added on 7 December 2026, open question 29.)

### Privacy and language
- **BR-57** The only cookie the site sets is the session cookie. There is no analytics or tracking. A visitor who is not logged in gets no cookie from opening a page, other than the login page (BR-70).
- **BR-58** The site has a privacy notice page ("Persónuvernd", `/privacy`), linked from the footer of every page. It says who is responsible for the data (the school), what is stored about students and teachers and where it comes from, what it is used for, who sees it, how long it is kept (BR-55, and 7 days more in backups), that the only cookie is the session cookie (BR-57), the person's rights and that they can complain to Persónuvernd, and whom to contact: the school's contact for Sæludagar (`CONTACT_EMAIL`) and its data protection officer (`PRIVACY_EMAIL`). Both addresses are settings; in production the site refuses to start without them, so no placeholder can go live. The footer of every page shows the contact address under "Hafðu samband" (changed 30 November 2026, RED: until then "Spurningar" on "Upplýsingar" showed it and linked to the notice). The notice also says that messages posted to an event's participants are kept until the purge (BR-73), and that the school sends each person their login code from its own mail system, using a file from the site (BR-75) (changed 4 December 2026). The text is a draft until the school's data protection officer has reviewed it (open question 11). (Changed on 24 November 2026, audit A-01: until then the rule was that there is no privacy page.)
- **BR-59** The whole UI is available in Icelandic and English. Icelandic is the default. An ÍS/EN toggle in the header switches the language, and the choice is remembered for the session.
- **BR-60** In English, an event shows its English title and description if they exist, and the Icelandic text otherwise.
- **BR-61** The Icelandic UI says "viðburður", never "atburður".
- **BR-70** A visitor who is not logged in gets no session and no cookie from opening a page. A session starts only when one is needed: opening the login page, whose form needs a CSRF token, or choosing a language or the light/dark mode. The header's language and mode forms therefore carry no CSRF token for a visitor who has none yet, and those two requests are accepted without a token while nobody is logged in; they only store that visitor's display preference. They are accepted without a token only when they do not come from another site: a browser's `Sec-Fetch-Site` header must say `same-origin`, and a request without that header is refused when its `Origin` header names another address. So another site cannot use them to replace a visitor's session in a browser that sends `Sec-Fetch-Site`, which every current browser does. Every other request that changes something, and these two for a logged-in user, still needs the token (section 8). The session cookie is still the only cookie (BR-57) (decided 24 November 2026, audit A-03; "Fá nýjan kóða", which also started one, was removed on 4 December 2026).

### Appearance and the front page
- **BR-62** Every page has a light and a dark mode. By default the site is in light mode, whatever the device's setting (changed from following the device on 20 October 2026). A switch in the header (and in the mobile menu) chooses light or dark, and the choice is remembered for the session, like the language (BR-59).
- **BR-63** On the front page, guests and students can search the events by name, narrow them with "Sía" and order them with "Raða". "Sía" filters by fee (free only, or a lowest and a highest fee), braut (BR-25), date range (from the first to the last Sæludagar day; a date outside that span in the address, or one that does not exist, is ignored; with no Sæludagar days set, every date in the address is ignored (changed 24 November 2026, audit A-13)), start-time range, and before or after noon; an event counts as before noon when it starts before 12:00. "Raða" orders by date, start time, fee or name, each both ways, or with the before-noon or the after-noon events first; ties keep date and time order. Search, filters and order work together: applying one keeps the others. Each active choice is shown and can be cleared on its own, or all of them at once. When nothing matches, the page says so. Where JavaScript runs, the list follows the search field while the person types, without "Leita" being pressed; "Leita" stays and does the same (changed 30 November 2026, RED).
- **BR-64** A logged-in student's front page has two sections: "Þínir viðburðir" (the events they are signed up for, with a counter such as "2/4", sorted by date and time by default) above "Aðrir viðburðir" (every other published event). "Þínir viðburðir" is the one place for a student's own events; it replaced the separate "Mínir viðburðir" page on 2 November 2026. Each section has its own search and order, and changing one section's keeps the other's. Signing up or cancelling moves the event between the sections.
- **BR-65** A student can have at most 2 sign-ups on any one day. Like the 4 sign-ups, this is checked inside the sign-up's transaction, so simultaneous sign-ups cannot get past it, and a teacher adding by hand cannot override it (BR-37). The message says which limit was reached.
- **BR-66** Event cards on the front page have sign-up controls, so a student need not open the event page: "Skrá" on an event they are not signed up for, while the window is open, the event is not full and the braut rule allows it (BR-24), and "Afskrá" on one they are, while the window is open and their attendance is not marked. They follow every sign-up rule (BR-32 to BR-36, BR-65), and a refusal says why (BR-34). A guest's "Skrá" goes to log in and comes back to the event. Teachers' cards have neither.
- **BR-67** Teacher accounts start as event managers ("viðburðastjóri", the word the site uses for them). An admin can also make an active student an event manager, and take the role away from that student again; a teacher account always has it (decided 13 November 2026). Taking the role from a student also removes them as co-teacher of every event. Events they own stay theirs until an admin moves them (BR-72), and the page tells the admin how many there are (changed 24 November 2026, audit A-09). An event manager can create and manage events as a teacher does, except that nobody marks their own attendance (BR-38). The role is from #52, and open question 21 has the decisions.
- **BR-68** The event page shows who runs the event and who is in it. "Viðburðastjóri" gives the owner's name and, to logged-in users only, their email. When the owner is a student (BR-67), only those who manage the event are told who it is: guests, other students and teachers who do not manage it see the "Mótshaldari/Veitandi" text there instead of the student's name and email (BR-23, §9). "Hópur" lists the students signed up, by name and email, for the event's owner, its co-teachers and admins. Everyone else sees only how many are signed up.
- **BR-69** "Fjarvistastig" is the page where a student gives away the points they have earned. A counter shows the points left and the points earned, such as "4/12": 4 points for each marked attendance (BR-40). Each of the student's courses has a stepper: "+" gives the 4 points of one attendance to that course, and "−" takes them back. A course holds at most 4 points (BR-42), so "+" is unavailable on a course that has them, and on every course when no points are left. The server checks each step inside one transaction, so no request can give away more points than the student has earned. Which attendance a course's points come from is the site's choice: the earliest one that has no course yet. After the course-choice deadline the page is read-only (BR-44).

---

## 5. Core user flows

### Guest
1. Opens saeludagar.is. The front page shows:
   - a header: school logo, "Sæludagar" and the school name, the links "Heimasíða" and "Upplýsingar", ÍS/EN toggle, light/dark switch, "Innskráning" (§6)
   - the Sæludagar days
   - a name search, a "Sía" menu with the filters and a "Raða" menu with the orders (BR-63)
   - published events, grouped by day and sorted by start time
2. Searches, sorts or filters by braut, and opens an event page with "Nánar".
3. Clicks "Skrá mig" (sign me up), is sent to the login page, and returns to the event after logging in.

### Student
1. Gets a 6-digit code in an email that the school sends to their school address from its own mail system, using the code file (BR-75). A student who has lost their code, or never got it, contacts the school, and an admin invalidates the code so that the next code file gives them a new one (BR-76).
2. Logs in with kennitala + code (BR-02).
3. Browses, searches, filters or orders events. The front page shows "Þínir viðburðir" above "Aðrir viðburðir" (BR-64). Clicks "Skrá" on an event card (BR-66), or "Skrá mig" on an event page:
   - If it works, a confirmation shows on screen and the event appears in "Þínir viðburðir".
   - If it is refused, the reason shows (BR-34).
4. In "Þínir viðburðir", sees their sign-ups and the counter "n/4", and can cancel with "Afskrá" while the window is open (BR-36).
5. Attends events during Sæludagar, and the teacher marks attendance.
6. Opens "Fjarvistastig" (BR-69) and gives the 4 points of each attended event to one of their own courses with the steppers. A course that holds 4 points takes no more (BR-42). The deadline is shown, and choices can be changed until then.
7. After the deadline, sees their choices read-only.

### Teacher
1. Receives their code from the school, from the next code file after the admin creates the account (BR-10, BR-75), and logs in with kennitala + code.
2. The front page lists events they own or co-teach, with status and sign-up counts.
3. Clicks the "Nýr viðburður" (new event) button, fills in the form (BR-20) in the dialog that opens, with up to 5 optional images (BR-27), and saves. The event is now a draft.
4. Clicks "Forskoða" (preview) to see the event exactly as students will, then "Birta" (publish).
5. Optionally adds co-teachers (owner or admin only), chosen from the active event managers (BR-67).
6. During sign-up:
   - watches the participant list
   - adds a student by name search, or removes students (BR-37)
   - copies all emails or posts a message (BR-50)
   - edits the event if needed (BR-28)
7. On the event day, opens the attendance checklist on a phone and ticks who came. Each tick saves immediately. Attendance can be corrected until the course-choice deadline (BR-39).
8. Can print the participant list as a paper backup (BR-51).

### Admin
1. On the server, runs the create-admin command (BR-13), then logs in.
2. On the settings page, sets the Sæludagar days, the sign-up window and the course-choice deadline (BR-54).
3. Imports the student CSV: uploads it, reviews the errors or the summary of changes, and confirms (BR-16, BR-17).
4. Creates teacher accounts. They get no code until the next code file (BR-10).
5. Before the sign-up window opens, makes the code file on "Innskráningarkóðar" (BR-75), downloads it, sends the codes from the school's own mail system, and deletes the file. After a later import, or after creating a teacher, makes a "users without a code" file the same way. When someone has lost their code, invalidates it (BR-76) and includes them in the next file.
6. During sign-up and Sæludagar, can manage any event as if they owned it.
7. After the course-choice deadline, downloads the office export and gives it to the office, which enters the deductions into Inna.
8. Purges the data, or lets the system do it 30 days after the deadline (BR-55). The events become drafts, ready for next year.
9. As needed: re-imports a newer CSV mid-term (BR-17), views the audit log (BR-56), and deactivates or reactivates teachers (BR-11).

---

## 6. Pages/screens

**On every page:**
- One shared header (milestone M5b):
  - **Wide screens (48rem and up):**
    - The school logo in the top-left corner, linking to the front page. It is 5.5rem high on wide screens and 3.25rem on narrow ones (enlarged on 30 November 2026, RED).
    - "Sæludagar" in the centre, with `SCHOOL_NAME` under it when set.
    - Under the title, the navigation: "Heimasíða" (`/`), "Upplýsingar" (`/info`), for students "Fjarvistastig" (`/points`) and, for admins, "Stjórnendasvæði". The current page is marked with `aria-current`.
    - In the top-right corner, in one row with even gaps: "Innskráning" for guests or "Útskráning" for logged-in users; then the ÍS/EN toggle; then the light/dark switch (BR-62). For a logged-in user the status "Skráð inn: {name}" stands right-aligned on a line of its own above that row, so that a long name is never cut off. "Innhólf" joins the row, between the login control and the language toggle, in M11.
    - The header is as wide as the window, with the same padding at its left and right edges, so the logo and the controls sit near the corners (RED). The page content below keeps its own maximum width.
  - **Narrow screens:**
    - The logo and the title, and a menu button on the right.
    - The button opens a drawer from the side with the same links and actions.
    - The drawer closes with its close button, with Escape, by tapping outside it, and when a link is chosen.
    - The menu is a `<details>` element, so it opens and closes without JavaScript. The drawer and its icon animate on every open; `public/js/menu.js` adds Escape, tapping outside, the closing animation, and keeping focus inside the open drawer.
- The page title (`<title>`) and the footer keep "Sæludagar – {SCHOOL_NAME}".
- One shared footer, laid out like the footer of the school's own site, fb.is (rebuilt on 30 November 2026, RED):
  - A rounded panel in the site's darker red (`#C81E26`, §11), set in from the edges of the page, with white text.
  - On wide screens three blocks side by side: the school logo in white; a block headed by the school name, in capitals, with the site's links "Heimasíða", "Upplýsingar" and "Persónuvernd" (`/privacy`, BR-58); and "Hafðu samband" with the school's contact address (`CONTACT_EMAIL`, BR-58). The contact block is left out while that setting is empty.
  - A small line at the bottom reads "Sæludagar – {SCHOOL_NAME}".
  - On narrow screens the blocks stack, centred.
  - It shows only what the site's settings hold: no street address, phone number, opening hours or social links are made up. It is not printed.
- Every visible string comes from the i18n dictionaries.

**Copy and paths:**
- These Icelandic strings are fixed: "Kennitala eða kóði er rangur", "Uppselt", "Ókeypis", "Fjarvistastig", "Hópur", from the project owner's decisions of 4 December 2026 "Innskráningarkóðar", "Flytja út innskráningarkóða", "Ógilda kóða" and "Ný tilkynning", and from the redesign brief (RED) "Stutt lýsing", "Nánari lýsing", "0 þýðir ókeypis", "Umsjón", "Til baka", "Tilkynningar", "Dagsetningar", "Skrá Mætingu" and the seven questions and answers on "Upplýsingar". Draft the rest of the copy in both languages, short and plain; the team will review it.
- Paths are in English for code clarity and are not translated.

### Public
| Path | Purpose | Key elements |
|---|---|---|
| `GET /` | Front page | The Sæludagar days, with days in a row written as a range (§11). The sections of the page are set clearly apart, with 3rem between them. Above the events (right-aligned on wide screens), a plain GET form: a name search field, which the list follows while the person types (BR-63), a "Leita" button, and a "Sía" menu with the filters (the braut filter has "Allar brautir" + each braut) and, beside it, a "Raða" menu with the orders (BR-63). Sorted by date, the events are grouped by day; otherwise they form one grid. Each choice other than the defaults shows under the controls with its own clear link, and "Hreinsa allt" clears them all. A message when nothing matches. For a logged-in student, the two sections of BR-64, each with its own search and order: "Þínir viðburðir" (at most 4 events) has the "n/4" counter and the sign-up window, is always one grid, has search and "Raða" only, and shows a marked attendance on the card; when it is empty it says so and links down to "Aðrir viðburðir"; "Aðrir viðburðir" works like the guest list, braut filter included. The search matches the Icelandic and the English title, whatever the page's language. Each event card shows the image, the title, then the date, the time and the location, each on its own line (the time without "kl.", §11), "Aðeins fyrir: {brautir}" when the event has brautir (BR-24), the short description (BR-20; the start of the description while the event has none), the fee, "n / max", an "Uppselt" badge when full, a "Nánar" button to the event page, and "Skrá" or "Afskrá" as BR-66 says; a student the event is not for gets no "Skrá" (BR-24). For anyone who can manage events: a "Viðburðir sem þú sérð um" section (the events they own or co-teach, drafts included, with status, "n / max", "Forskoða", an "Umsjón" button that opens the event's management page exactly as the event's name does, and "Birta" for a draft), and, once there are Sæludagar days for an event to be on (BR-21), a floating "Nýr viðburður" button at the bottom right of the content. The button opens the event form in a dialog over the page, with a dark backdrop, the fields in about 3/5 of its width and "Myndir fyrir viðburð" (attach up to 5, preview each, remove any) in the other 2/5, stacked on narrow screens. The dialog is up to 72rem wide. It zooms into view when it opens and zooms back out when "Hætta við" or its close button closes it, in under a quarter of a second, and not at all for a person who has asked for reduced motion (RED). Without JavaScript the button goes to `/teacher/events/new`. |
| `GET /events/:id` | Event page (published only, or preview rights). The cards' "Nánar" button opens it | A "Til baka" link in the top-left corner, to the front page, then the title. Below it two columns, 60% and 40% of the width from 48rem and one column on narrower screens. Left: the images (BR-27), one at a time, with arrows that go round and a "Mynd n af m" count when there is more than one, and a layered look that shows more lie behind; then "Lýsing", one box that holds the facts (when, where, host, "Aðeins fyrir" with the brautir when the event has any (BR-24), fee, "n / max" and "Uppselt") and, under them, the description; then "Tilkynningar", for those BR-73 names. Right: the sign-up box, with "Skrá mig" or "Afskrá mig" depending on state (guests are sent to log in) and the refusal reason when a sign-up fails; then "Viðburðastjóri" and, directly below it, "Hópur" (BR-68). `:id` is the event's number written plainly, without a leading zero (`/events/16`); any other spelling gets the 404 page, here and under `/teacher/events/:id`. |
| `POST /events/:id` | Sign up or cancel (BR-31 to BR-36) | A logged-in student posts `action` as `signup` or `cancel`. Guests are sent to log in, other accounts get a 403, and any other `action` is a 400. Back to the event page, or the front page for a card, with the result. |
| `GET /info` | "Upplýsingar" | Two columns of equal width from 48rem, one column on narrower screens. Left, in two parts that share the column's height about 30% and 70% when the right column is the taller one: "Upplýsingar", with a short description of Sæludagar and the site; and "Dagsetningar", with the Sæludagar days (§11), when sign-up opens, when it closes, and the course-choice deadline, from the settings. Right: "Spurningar", the seven questions and answers of the redesign brief (RED section 6.3, word for word in Icelandic; the numbers in them come from BR-47) as an accordion. The answer about logging in says what the login page says: the school emailed the code to your school address, and if you cannot find it, contact the school (changed 4 December 2026, BR-75). Each question is one line with a "+"; choosing it opens its answer and turns the sign to "−", and choosing it again closes it. All are closed at first, and several can be open at once. The accordion is made of `<details>` elements, so it works without JavaScript. No rules or contacts are made up. (Rebuilt on 30 November 2026, RED: the steps, the points text, the "Skoða viðburði" button and the contact section went; the contact address is in the footer.) |
| `GET /privacy` | "Persónuvernd" (BR-58) | The privacy notice, public. It covers who is responsible, what is stored and where it comes from, what it is used for, who sees it, retention, the session cookie, the person's rights and the right to complain to Persónuvernd, and the two contact addresses (`CONTACT_EMAIL`, `PRIVACY_EMAIL`). Linked from the footer of every page and from "Upplýsingar". |
| `GET/POST /login` | Login | In a centred box, with a back link to the front page in the top-left corner. Kennitala and 6-digit code fields; the browser checks their format before sending. The generic error from BR-04. Below the form, a short text: the school emailed the code to your school address; if you cannot find it, contact the school (the contact address is in the footer of every page). There is no self-registration: accounts come from the CSV import and the admin. |
| `POST /logout` | Log out | |
| `POST /language` | Switch ÍS/EN | Returns to the same page. |
| `POST /theme` | Switch light/dark (BR-62) | Returns to the same page. |
| `GET /uploads/:file` | An event image | Served from `UPLOAD_DIR` under its random name (BR-27). |

### Student
| Path | Purpose | Key elements |
|---|---|---|
| `/#mine-events` | "Þínir viðburðir" on the front page | Sign-ups with "n/4", time and location. "Afskrá" while the window is open. An attended event shows "Mæting skráð"; its points are given away on "Fjarvistastig". `GET /my-events` redirects here. |
| `GET/POST /points` | "Fjarvistastig" (BR-69) | Laid out like the login page: the counter of points left and points earned at the top left, and a centred box listing the student's courses, each with a stepper ("−", the points on the course, "+"). On narrow screens the counter sits above the box. Each step is a plain form post; where JavaScript runs, the page updates without reloading. The deadline is shown, and the steppers are disabled after it. Messages when the student has no courses, and when no points are earned yet. |

### Teacher (owner, co-teacher or admin, as the rules allow)
| Path | Purpose | Key elements |
|---|---|---|
| `GET /teacher` | The old teacher home | Redirects to the "Viðburðir sem þú sérð um" section of the front page, which replaced it on 2 November 2026. |
| `GET/POST /teacher/events/new`, `/teacher/events/:id/edit` | Event form (the dialog posts to the same address; this page is what "Nýr viðburður" opens without JavaScript) | All BR-20 fields, with the English fields clearly marked optional: "Stutt lýsing" above "Nánari lýsing", and "0 þýðir ókeypis" as the placeholder inside the fee field, not as a line under it. Up to 5 images (BR-27): choose several at once, see a preview of each, and remove any of them, saved or newly chosen. Braut checkboxes (from BR-18), with a note that a chosen braut makes the event only for its students (BR-24); there is no separate restriction flag. Validation messages next to each field. The edit address also answers the dialog that "Breyta" opens on the management page. |
| `GET /teacher/events/:id/preview` | Preview | The public event page as a student sees it, with a "Forskoðun" (preview) banner. Works for drafts. (Until 30 November 2026 the event's card was shown below it; RED removed that.) |
| `GET/POST /teacher/events/:id` | Event management | A "Til baka" link at the top left. The event's facts in one box at the top: title, status, when, where, "n / max", owner and co-teachers, with "Breyta", "Forskoða" and, for a draft, "Birta". "Breyta" opens the "Viðburður" dialog over the page with every field holding the event's current value (titles, both descriptions, host, day, times, location, maximum, fee, brautir) and its saved images, each with its remove control; "Vista" saves that event, never a new one, closes the dialog and shows the page again with the new values. Without JavaScript "Breyta" goes to the edit page. A participant table (name, braut, email, attended). Add a student (name search; a result shows the school email when another matching student has the same name and braut, even one beyond the 20 shown, BR-37) and remove buttons. Buttons to "Skrá Mætingu" (the attendance checklist; named "Mætingarlisti" until 30 November 2026), "Ný tilkynning" (the message page, BR-50; named "Senda póst" until 4 December 2026), "Prenta lista" and "Netföng" (copy the emails). A co-teacher box (owner or admin only) and "Færa umsjón" (admins only, BR-72); both were on the edit page until 30 November 2026. A delete button for the owner or an admin, disabled once attendance is marked. This page and its attendance, message and print pages share one look: the "Til baka" link, the page's name over the event's title, and boxes with the spacing, buttons and tables of the rest of the site. The POST actions are publish, delete, add-coteacher, remove-coteacher, add-student, remove-student and move-event; delete and the co-teacher actions are for the owner or an admin only, and move-event is for admins only (BR-72). |
| `GET/POST /teacher/events/:id/attendance` | Attendance checklist | A mobile-first list of participants with large checkboxes that save immediately. A save that gets no answer in 15 seconds is given up, the tick goes back and the page says so; after a save that got no answer, "Vista" sends that row again, so the page and the stored attendance agree. It also says when the login has ended (BR-38). Read-only outside the BR-39 window. A manager's own row cannot be ticked by them (BR-38). |
| `GET /teacher/events/:id/print` | Printable list | Event title, date, time and location, then a table of name, braut and an empty box. Uses a print stylesheet. |
| `GET/POST /teacher/events/:id/message` | "Ný tilkynning": a message to participants | Subject and body (free text, written in any language) and a button that posts it. The page says that the message is shown on the event page under "Tilkynningar" (BR-73) and that no email is sent (BR-74). It also works while nobody is signed up yet (BR-50). A second message inside 5 minutes is refused, and the form keeps what was typed and says how many minutes remain (BR-50). A deactivated student, kept on the event because their attendance is marked (BR-17), is left out of the copied email list. |

### Admin
| Path | Purpose | Key elements |
|---|---|---|
| `GET /admin` | Admin home | A bento grid: one card for each admin page (settings, import, login codes, event managers, all events, export, purge, audit log), each with an icon, the page's name and a line saying what it is for. Each card is a link to its page. The cards differ in size on wide screens and stack in one column on narrow ones. The "Innskráningarkóðar" card also gives the number of active users without a code (BR-75). (Until 4 December 2026 it was the "Senda kóða" card and gave the email queue's two numbers, which had their own "Tölvupóstur" section until 30 November 2026.) The dates are not repeated here: "Upplýsingar" shows them and "Stillingar" changes them. "Innhólf" becomes a card in M11. No statistics; those are a Later item. (Rebuilt on 30 November 2026, RED.) |
| `GET/POST /admin/settings` | Dates | Sæludagar days (add or remove dates), sign-up opens and closes (date + time), course-choice deadline (date + time). A course-choice deadline that would start the automatic purge at once is refused (BR-55). |
| `GET/POST /admin/import` | Student CSV import | Upload, then either the list of errors with line numbers, or a summary of changes (added, updated, deactivated, sign-ups to be removed, course choices to be cleared) with a Confirm button. The number of active users without a code, and when there are any, a button to the code file page, "Flytja út innskráningarkóða" / "Export verification codes" (BR-75). |
| `GET/POST /admin/codes` | "Innskráningarkóðar": the code file and invalidating a code (BR-75, BR-76) | **The code file:** the number of active users without a code and the number of active students. A choice of scope, "Notendur án kóða" or "Allir nemendur"; for "Allir nemendur" a warning that every student's code stops working and a confirmation box that must be ticked. A button that makes the file. The page says that making it can take up to about a minute, that the file is the only copy of the codes and new codes have to be made if it is lost, that the school sends the codes from its own mail system and the site sends nothing, and that the file should be deleted once the codes are sent. While the admin holds a file: its number of rows, the time it is discarded, and a download button. A message when nobody is in the chosen scope, and when another file is being made. **"Ógilda kóða":** a name search over the active students and teachers, at most 20 results, each with name, role or braut, email address and whether the account has a code, and a button to invalidate that account's code; no button on the admin's own account. |
| `GET /admin/codes/file` | Download the code file (BR-75) | The file the admin holds, as `saeludagar-kodar-<UTC date YYYY-MM-DD>-<UTC time HHMM>.csv`. When the admin holds no file, or it was discarded, back to `/admin/codes` with a message. |
| `GET/POST /admin/teachers` | Event managers ("Viðburðastjórar") | A list of everyone who can manage events (name, email, account type, admin, active). Create a teacher (name, email, kennitala); the message after it says the account has no code until the next code file (BR-10). Deactivate or reactivate. Grant or revoke admin. Make an active student an event manager, or take the role away from a student (BR-67). After taking the role from a student, or deactivating a teacher, who still owns events, the message says how many events there are and that an admin can move them (BR-72, through "Allir viðburðir"). |
| `GET /admin/events` | All events | Every event with its owner, date and time, status and "n / max", linking to the management page. |
| `GET /admin/export` + `GET /admin/export.csv` | Office export | A download button, a "provisional" label before the deadline and a "final" label after it, the number of rows, the number of rows without a course, and a reminder that the file holds kennitölur. The file has the eighth column `merkt_af` (BR-48). |
| `GET/POST /admin/purge` | Purge | A description of what will be deleted and what is kept, and a reminder to download the office export first, with a link to it. A warning while the course-choice deadline has not passed, or is not set, because the export is not final then (BR-55). A typed confirmation: the admin types the word the page shows, "EYÐA" in Icelandic and "DELETE" in English; either word is accepted, in capitals or not, and anything else deletes nothing and shows an error on the field. The date of the automatic purge, 30 days after the deadline, or why none is due: no deadline is set, or the data was already purged after this deadline. The date of the last purge, once there has been one. |
| `GET /admin/audit` | Audit log | Newest first, 100 entries a page, showing who, what and when, the event, and the user the entry is about ("Notandi"). Filterable by event and by a fragment of that user's name, student or teacher (changed 7 December 2026: until then the column was "Nemandi" and the filter matched students only; an invalidated code can be a teacher's, BR-76). An entry about a code file shows its scope and its number of codes. An event or a person that no longer exists is shown as such. |

### Errors
403, 404 and 500 pages, bilingual. Production error pages show no stack traces.

---

## 7. Data model

### Conventions
- **Driver:** SQLite via better-sqlite3.
- **Pragmas** on every connection: `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, `synchronous = NORMAL`.
- **Timestamps** are ISO-8601 UTC text, e.g. `2027-03-11T10:00:00Z`. Iceland is UTC+0 all year with no daylight saving, so local time equals UTC.
- **Event dates and times:** dates are `YYYY-MM-DD` and times are `HH:MM`.
- **Schema version** is kept in `PRAGMA user_version`. Milestone 1 set it to 1; #52 moved it to 2 by adding `is_event_manager`; M6c moved it to 3, where the `event_images` table replaces `events.image_file` and every teacher account has the event-manager role again (BR-67). M9 moved it to 4: the `email_outbox.kind` CHECK list gains `'signup_added'` (BR-37), and the migration rebuilds `email_outbox` with the new CHECK, keeping its rows, and sets each waiting email's priority to its kind's new value (BR-53). M10 moved it to 5: `events` gains `short_description_is` and `short_description_en` (BR-20) and loses `braut_restricted` (BR-24), and the `event_messages` table is new (BR-73). An event that had brautir without the flag is only for those brautir from this version on. M12 moves it to 6 (approved by the project owner on 4 December 2026): the `email_outbox` table and its index `email_outbox_due` are dropped, and so is the column `users.code_requested_at` (BR-74). A migration step takes version 5 to 6. `npm run migrate` upgrades a version 1, 2, 3, 4 or 5 database and keeps its data. The code file (BR-75) adds nothing to the data model: it lives in memory only.

```sql
-- Exactly one row (id = 1).
CREATE TABLE settings (
  id                  INTEGER PRIMARY KEY CHECK (id = 1),
  signup_opens_at     TEXT,                 -- ISO UTC; NULL until set (BR-31)
  signup_closes_at    TEXT,
  choice_deadline_at  TEXT,                 -- BR-44
  last_purged_at      TEXT,                 -- BR-55
  updated_at          TEXT NOT NULL
);

CREATE TABLE saeludagar_days (
  day TEXT PRIMARY KEY                      -- 'YYYY-MM-DD' (BR-21, BR-54)
);

-- Students and teachers in one table, so a kennitala is unique across both (BR-12).
CREATE TABLE users (
  id                 INTEGER PRIMARY KEY,
  role               TEXT    NOT NULL CHECK (role IN ('student','teacher')),
  is_admin           INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0,1)),
  is_event_manager   INTEGER NOT NULL DEFAULT 0 CHECK (is_event_manager IN (0,1)),  -- BR-67
  kennitala_hmac     TEXT    NOT NULL UNIQUE,     -- hex HMAC-SHA256 of the 10-digit string (lookups)
  kennitala_enc      TEXT    NOT NULL,            -- AES-256-GCM: base64(iv).base64(tag).base64(ciphertext)
  name               TEXT    NOT NULL,
  email              TEXT    NOT NULL,
  braut              TEXT,                        -- students only; may be NULL
  active             INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  code_hash          TEXT,                        -- scrypt hash; NULL = no code (BR-75, BR-76)
  failed_logins      INTEGER NOT NULL DEFAULT 0,  -- BR-05
  locked_until       TEXT,
  created_at         TEXT    NOT NULL,
  updated_at         TEXT    NOT NULL,
  CHECK (role = 'teacher' OR is_admin = 0)
);
CREATE INDEX users_role_active ON users(role, active);
CREATE INDEX users_event_manager_active ON users(is_event_manager, active);

CREATE TABLE student_courses (
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  course_code  TEXT    NOT NULL,
  PRIMARY KEY (user_id, course_code)
);

CREATE TABLE events (
  id                INTEGER PRIMARY KEY,
  owner_id          INTEGER NOT NULL REFERENCES users(id),
  status            TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  title_is          TEXT    NOT NULL,
  title_en          TEXT,
  short_description_is  TEXT,                     -- "Stutt lýsing" on the card (BR-20); one line, at most 200 characters;
  short_description_en  TEXT,                     --   NULL on an event saved before version 5, until it is next saved
  description_is    TEXT    NOT NULL,             -- "Nánari lýsing"; plain text; line breaks allowed, no HTML
  description_en    TEXT,
  host              TEXT    NOT NULL,             -- Mótshaldari/Veitandi
  capacity          INTEGER NOT NULL CHECK (capacity >= 1),
  fee_isk           INTEGER NOT NULL DEFAULT 0 CHECK (fee_isk >= 0),
  event_date        TEXT    NOT NULL,             -- must be in saeludagar_days when saved (checked in code)
  start_time        TEXT    NOT NULL,             -- 'HH:MM'
  end_time          TEXT    NOT NULL,
  location          TEXT    NOT NULL,
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL,
  CHECK (end_time > start_time)
);
CREATE INDEX events_status_date ON events(status, event_date, start_time);

-- An event with a row here is only for students of those brautir (BR-24).
CREATE TABLE event_brautir (
  event_id  INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  braut     TEXT    NOT NULL,
  PRIMARY KEY (event_id, braut)
);

CREATE TABLE event_coteachers (
  event_id    INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  teacher_id  INTEGER NOT NULL REFERENCES users(id),
  PRIMARY KEY (event_id, teacher_id)
);

-- Up to 5 images per event (BR-27), in the order chosen. The first is the one on the event's card.
-- An event with no row here shows the default image.
CREATE TABLE event_images (
  id        INTEGER PRIMARY KEY,
  event_id  INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  file      TEXT    NOT NULL UNIQUE,              -- file name in UPLOAD_DIR
  position  INTEGER NOT NULL
);
CREATE INDEX event_images_event ON event_images(event_id, position);

-- Every message posted to an event's participants (BR-50), shown as "Tilkynningar" (BR-73).
-- The sender is not stored. The purge deletes every row (BR-55).
CREATE TABLE event_messages (
  id        INTEGER PRIMARY KEY,
  event_id  INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  subject   TEXT    NOT NULL,
  body      TEXT    NOT NULL,                     -- plain text; line breaks allowed, no HTML
  sent_at   TEXT    NOT NULL                      -- ISO UTC, when the message was posted
);
CREATE INDEX event_messages_event ON event_messages(event_id, sent_at);

-- One row per sign-up. Attendance and the course choice live on the sign-up.
CREATE TABLE registrations (
  id                    INTEGER PRIMARY KEY,
  event_id              INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  student_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  added_by              INTEGER REFERENCES users(id) ON DELETE SET NULL,  -- teacher who added; NULL = self sign-up
  created_at            TEXT    NOT NULL,
  attended              INTEGER NOT NULL DEFAULT 0 CHECK (attended IN (0,1)),
  attendance_marked_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  attendance_marked_at  TEXT,
  course_code           TEXT,                     -- BR-41; NULL = no choice
  course_chosen_at      TEXT,
  UNIQUE (event_id, student_id),
  CHECK (course_code IS NULL OR attended = 1)
);
CREATE UNIQUE INDEX registrations_one_event_per_course
  ON registrations(student_id, course_code) WHERE course_code IS NOT NULL;   -- BR-42
CREATE INDEX registrations_student ON registrations(student_id);

CREATE TABLE sessions (
  sid         TEXT    PRIMARY KEY,
  user_id     INTEGER,                 -- NULL for guests; lets purge/deactivation delete a user's sessions
  sess        TEXT    NOT NULL,        -- JSON
  expires_at  INTEGER NOT NULL         -- epoch milliseconds
);
CREATE INDEX sessions_expires ON sessions(expires_at);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY,
  at          TEXT    NOT NULL,
  actor_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT    NOT NULL,   -- 'signup.create','signup.delete','attendance.set','attendance.unset','choice.set','choice.clear','event-manager.grant','event-manager.revoke','code-file.make','code.invalidate'
  event_id    INTEGER,            -- no FK, so entries survive event deletion until the purge
  student_id  INTEGER,            -- the user the entry is about; for 'code.invalidate' it can be a teacher
  details     TEXT                -- JSON
);
CREATE INDEX audit_at ON audit_log(at);
```

### Relationships
- One user (an event manager, BR-67) owns many events, and many event managers co-teach many events (`event_coteachers`).
- One event has many brautir (`event_brautir`), many registrations and many messages (`event_messages`, BR-73).
- One student has many courses (`student_courses`) and at most 4 registrations, at most 2 of them on one day when a sign-up is made (checked in code, BR-32, BR-65; an event moved later is the exception, BR-28).
- A registration holds that event's attendance and course choice.

### Invariants enforced in code (each with a test)
- Self sign-ups never exceed `capacity` (BR-35).
- No student has more than 4 registrations (BR-32, BR-37).
- No student has overlapping registrations created by self sign-up or manual add (BR-32, BR-37).
- No student has more than 2 registrations on one day created by self sign-up or manual add (BR-65, BR-37).
- No event has more than 5 images (BR-27).
- No student gives away more points than they have earned, or more than 4 to one course (BR-42, BR-69). Both follow from the course living on the sign-up and from the unique index on student and course.
- `course_code` is one of the student's `student_courses` at the time of choosing (BR-41).
- An event's `event_date` is in `saeludagar_days` when saved (BR-21).

---

## 8. Authentication and integrations

### Login and sessions
**Login (BR-02 to BR-05):**
1. Normalize the kennitala (BR-01), compute the HMAC, and look up the user.
2. If no user is found, still run a dummy scrypt verification so the timing is the same, then show the BR-04 message.
3. If `locked_until` is in the future, fail with the BR-04 message.
4. Verify the code with scrypt and `crypto.timingSafeEqual`.
5. On failure, increment `failed_logins`. On the 5th failure, set `locked_until = now + 15 min` and reset the counter.
6. On success, reset `failed_logins` and `locked_until`, regenerate the session ID, and store `{ userId, role, isAdmin, lang }` in the session, plus `theme` if the visitor chose one (BR-62). Logout also keeps the language and theme. Set the cookie's maxAge to 2 h for students or 12 h for teachers, renewed on each request (BR-09).

**Inactive accounts** fail exactly like a wrong code.

**Codes:**
- Generate with `crypto.randomInt(100_000, 1_000_000)`, so a code is always 6 digits and never starts with 0: 900,000 possible codes (BR-06; changed 4 December 2026 from `crypto.randomInt(0, 1_000_000)`, zero-padded).
- Codes are generated in three places only: the code file (BR-75), `npm run create-admin` (BR-13) and `npm run seed:dev`.
- Hash with `crypto.scrypt`, using a random 16-byte salt per code, in a self-describing format such as `scrypt$<salt>$<hash>`.
- Never write a code to logs. `npm run seed:dev` may print the codes of its fake students, because it never runs in production.

**Sessions:**
- express-session with your own store in `src/db/sessionStore.js` that extends `session.Store` and implements get/set/destroy/touch.
- The store fills `user_id` from the session and deletes expired rows every 15 minutes.
- Cookie: name `sid`, HttpOnly, SameSite=Lax, Secure in production. Options `rolling: true` and `saveUninitialized: false`. `saveUninitialized: false` holds in practice: opening a page starts no session for a guest, other than the login page (BR-70).
- The secret comes from `SESSION_SECRET`. Call `app.set('trust proxy', 1)` when `TRUST_PROXY=1`.
- A guest who toggles the language or the light/dark mode gets a session to remember it. This is the same session cookie (BR-57). The login page also starts one, because its form needs a CSRF token (BR-70).

**Authorization:** use middleware such as `requireStudent`, `requireTeacher`, `requireAdmin` and `requireEventAccess(level)`. The level is `owner` (owner or admin) or `editor` (owner, co-teacher or admin). Check on every request and every action. Never trust hidden form fields for identity or permissions.

**CSRF:** create a random token per session. Every form includes it as `_csrf`, and every non-GET request must match it, otherwise respond 403. Requests sent by a script (`fetch`, `XMLHttpRequest`) send it in an `X-CSRF-Token` header. The one exception is `POST /language` and `POST /theme` while nobody is logged in: a guest may have no session yet, so they are accepted without a token (BR-70), but only when they do not come from another site: a `Sec-Fetch-Site` header must say `same-origin`; without that header, an `Origin` header that names another address is refused. An `Origin` of `null` tells nothing and counts as no header, because the site's own forms send it (the pages say `Referrer-Policy: no-referrer`). So another site cannot use them to replace a visitor's session in a browser that sends `Sec-Fetch-Site`. For a logged-in user they need the token. Do not add a package for this.

**First admin (BR-13):** `npm run create-admin -- --name "…" --email "…" --kennitala "…"` creates an active admin teacher account. It prints the code once in the terminal. This is the only time the site prints a real code. No page ever shows one: the code file is a download (BR-75), and `npm run seed:dev` prints only the codes of its fake students.

**Deactivation:** deactivating a user (BR-11, BR-17) deletes that user's sessions.

### Kennitala protection (NFR-01, BR-19)
- **Encryption:** `KENNITALA_ENC_KEY` holds 32 random bytes, base64-encoded. Use AES-256-GCM with a random 12-byte IV per value.
- **Lookups:** `KENNITALA_HMAC_KEY` is a separate key of 32 random bytes, used for HMAC-SHA256.
- **Where the keys live:** only in the environment, never in the repository or the database. The README explains how to generate them, e.g. `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
- **If the keys are lost**, stored kennitölur become unreadable. The fix is to re-import the CSV and re-create the teachers. Keep a copy of the keys somewhere other than the database backups (open question 8).
- **When to decrypt:** only to build the office export. Never show a kennitala in the UI, in URLs or in logs.

### Student CSV import (we define this format; Berglind delivers files in it)
**File format:**
- Header row, in this order: `kennitala;nafn;netfang;braut;afangi`.
- Delimiter `;`. Also accept `,`, detected from the header line.
- Encoding UTF-8, with or without a BOM. If the bytes are not valid UTF-8, decode as Windows-1252 with `TextDecoder('windows-1252')`, so Icelandic letters from Excel survive.
- One row per student per course. A student with no courses gets one row with an empty `afangi`.

Example (fake data):
```
kennitala;nafn;netfang;braut;afangi
0000000001;Jóna Jónsdóttir;jona@example.is;Rafmagnsbraut;STÆR2BH05
0000000001;Jóna Jónsdóttir;jona@example.is;Rafmagnsbraut;ÍSLE2MB05
000000-0002;Páll Pálsson;pall@example.is;Starfsbraut;
```

**Validation, per row, collecting every error:**
- kennitala per BR-01
- `nafn` not empty
- `netfang` looks like an email address
- `braut` may be empty, is at most 100 characters and has no control characters (line breaks and tabs included)
- `afangi` is trimmed, at most 30 characters, and has no control characters
- every row for the same kennitala has the same `nafn`, `netfang` and `braut`
- the kennitala does not belong to a teacher (BR-12)

Errors look like: "Lína 14: kennitala verður að vera 10 tölustafir" (English: "Line 14: …").

**Two-step flow:**
1. Upload. The file goes through multer `memoryStorage` with a 5 MB limit. It is parsed and validated, and the page shows either all errors or a summary of the changes.
2. Confirm. The changes are applied in one transaction (BR-16, BR-17).

Between the two steps, the parsed result is kept only in server memory for at most 10 minutes, keyed by a random token stored in the admin's session. Any new upload in the same session discards the previously held one from memory at once, also one that has errors or no file. It is never written to disk (BR-15).

### The code file (BR-75, BR-76)
This replaced the "Email (SMTP)" subsection on 4 December 2026: the site sends no email (BR-74).

- **Routes,** all for admins only. Every POST carries the CSRF token (§8, CSRF).
  - `GET /admin/codes`: the page (§6).
  - `POST /admin/codes` with `action` = `make` and a `scope` of `without-code` ("Notendur án kóða") or `all-students` ("Allir nemendur"): makes a file and answers with a redirect back to the page. For `all-students` the confirmation box must be ticked; without it the server refuses the request and changes nothing.
  - `POST /admin/codes` with `action` = `invalidate` and the account's id: invalidates that account's code (BR-76) and answers with a redirect back to the page.
  - `GET /admin/codes/file`: downloads the file the admin holds.
- **Making the file:**
  1. If another file is being made, by any admin, refuse with a message and change nothing. Only one file is made at a time.
  2. Read the accounts in scope. If there are none, make nothing and say so.
  3. Generate a code for each (section 8, Codes) and hash it with the asynchronous `crypto.scrypt`, a few at a time, giving the event loop back between them, so that logins are still answered while a file for a thousand students is made. Making it can take up to about a minute, and the page says so.
  4. Write all the hashes in one transaction. Each write applies only to an account still in scope at that moment: still active, and for "users without a code" still without one (and for "all students" still a student). An account whose write changed nothing is left out.
  5. Build the file from exactly the accounts whose hash was written, and hold it. The plain codes exist only in that file.
  6. Writing a new code changes nothing else about the account: the sessions it has stay open, and a lockout or a count of failed logins (BR-05) stays as it is. Only invalidating a code ends sessions (BR-76).
- **The file's format:** the same as the office export below: UTF-8 with a BOM, `;` delimiter, CRLF line endings, the same quoting, and the same apostrophe in front of a value that a spreadsheet would run as a formula. Header `nafn;netfang;kodi`. One row per account: name, email address, code. Sorted by name in Icelandic alphabetical order. No kennitala. File name `saeludagar-kodar-<UTC date YYYY-MM-DD>-<UTC time HHMM>.csv`, from the time the file was made.
- **Holding the file:** in the server's memory only, never on disk and never in the database, keyed to the admin's account. It is discarded 10 minutes after it was made; until then that admin can download it as often as needed. Making a new file discards that admin's earlier one. A restart of the site discards every file held.
- **Response headers** for `GET /admin/codes/file`: `Content-Type: text/csv; charset=utf-8`, `Content-Disposition: attachment` with the file name, and `Cache-Control: no-store`, because the file holds codes.
- **Invalidating a code (BR-76):** the search matches a fragment of the name among active students and teachers, at most 20 results, sorted by name. Invalidating sets the account's code hash to NULL and deletes its sessions, in one transaction. The server refuses it for the admin's own account, and for an account that is not active, and changes nothing.
- **Logs:** making a file or invalidating a code writes no code, kennitala or email address to the logs (section 9, item 10).
- **Audit log (BR-56):** making a file writes one entry, `code-file.make`, in the same transaction as the hashes: the admin as the actor, and as details the scope and the number of codes written. No entry is written when no hash was written. Invalidating a code writes one entry, `code.invalidate`, in the same transaction as the change: the admin as the actor, and the account in `student_id`. A refused request writes no entry. No entry holds a code, a kennitala or an email address. Schema version 6 already holds these entries: `action` is free text, so nothing in the data model changes.

### Absence-system handoff (office export)
- The file is served at `GET /admin/export.csv`, for admins only.
- **Format:** UTF-8 with a BOM, `;` delimiter and CRLF line endings, so it opens correctly in Excel with Icelandic settings.
- **Header:** `kennitala;nafn;braut;afangi;stig;vidburdur;dagsetning;merkt_af`.
- **Rows:** one per registration with `attended = 1`, whether or not the student is still active (BR-17).
  - `stig` = 4
  - `vidburdur` = the Icelandic title
  - `dagsetning` = the event date as `YYYY-MM-DD`
  - `afangi` is empty if no course was chosen
  - `merkt_af` = who marked the attendance (BR-48): `kennari` for a teacher or admin account, `nemandi` for a student who manages the event, empty when that account no longer exists
  
  Sort by name in Icelandic alphabetical order, then date, then start time. Two students with the same name are not mixed: each one's rows stay together.
- **File name:** `saeludagar-fjarvistir-YYYY-MM-DD.csv`, using the download date.
- **Kennitala:** written as `DDMMYY-NNNN`, with the hyphen, so that a spreadsheet keeps it as text and does not drop a leading zero.
- **Quoting:** a value that contains `;`, a double quote or a line break is wrapped in double quotes, and a double quote inside it is doubled.
- **Formulas:** a name, braut, course or title that starts with `=`, `+`, `-`, `@`, `|`, a tab, a line feed or a carriage return gets an apostrophe in front, so that a spreadsheet shows it as text and does not run it as a formula.
- **Caching:** the answer carries `Cache-Control: no-store`, because the file holds kennitölur.
- There is no connection to Inna (out of scope). The office enters the data by hand.

### Image uploads
- Use multer `memoryStorage` with a 2 MB limit per file and at most 5 files (BR-27) in one file field.
- Check the file's magic bytes for JPEG, PNG or WebP, and reject anything else with an error on the field. Then remove the metadata before saving (BR-71); a file whose structure cannot be read is refused.
- Save as `<crypto.randomUUID()>.<ext>` in `UPLOAD_DIR`, which is outside `public/`. Serve it at `/uploads/:file` with the correct content type.
- Removing an event's image deletes its file, and so does deleting the event. A file that could not be saved whole is deleted again.
- The default image is `public/img/default-event.svg`.

### Scheduled jobs (inside the app process, started by `src/server.js`)
- **Session cleanup:** once when the server starts, then every 15 minutes.
- **Auto-purge check:** once when the server starts, then every hour. It purges (BR-55) when all of these hold:
  - `choice_deadline_at` is set
  - now ≥ deadline + 30 days
  - `last_purged_at` is NULL or earlier than the deadline
- **Backups** do not run inside the app. `scripts/backup.js` is run daily by cron or a systemd timer (section 10).

---

## 9. Privacy and security requirements

### What is stored about students
Only these items are stored:
- the kennitala (encrypted, plus a keyed hash)
- name, school email, braut and course codes
- the code hash
- sign-ups, attendance and course choices
- audit entries and the session

No absence balances are stored (BR-46). The uploaded CSV is never stored (BR-15).

### Who sees what
| Data | The student | Other students | Teachers of that event | Admin |
|---|---|---|---|---|
| Name, braut | Own | No | Participants only | Yes |
| Email | Not shown | No | Participants only (to copy), plus, in the student search, the email of a result that shares its name and braut with another matching student, even one beyond the 20 results shown (BR-37) | Yes |
| Kennitala | Only what they type | No | No | Only inside the export file |
| Courses and course choices | Own | No | Not shown | Through the export |
| Attendance | Own | No | Yes | Yes |
| Sign-up counts | Yes | Yes | Yes | Yes |
| Messages to an event's participants, "Tilkynningar" (BR-73) | Those of the events they are signed up for | No, unless signed up for the same event | Yes | Yes |
| Login codes | Nobody sees a code on the site; their own reaches them by email from the school (BR-75) | No | No | Only the codes of the accounts in a code file they made (BR-75) |

### Retention
- Data is purged manually or automatically per BR-55.
- Backups are kept for 7 days, so personal data leaves the backups at most 7 days after a purge.
- The audit log is purged with everything else (BR-56).

### Cookies and third parties
The site sets only the session cookie (BR-57). There is no analytics or tracking, and no third-party requests at all: no CDNs, no external fonts, no external scripts. Everything is served from the site.

### Minors and notices
Many students are under 18. Nobody asked for an extra consent mechanism, and there is a privacy notice (BR-58). The data protection officer's review of the site and of that text is still open question 11.

### Security requirements
Each item must be implemented and covered by tests where testable.
1. HTTPS only in production (nginx terminates TLS). Secure cookies. HSTS through helmet. In production the app listens on `127.0.0.1` only (`HOST` setting), so only nginx on the same machine reaches it.
2. helmet with a strict Content-Security-Policy: `default-src 'self'`, no inline scripts or inline styles, images `'self' data:`. All JavaScript lives in `public/js/`.
3. CSRF tokens on every request that changes state (section 8), except the language and mode switches while nobody is logged in, when they come from the site's own pages (BR-70).
4. Parameterized SQL only (better-sqlite3 prepared statements). Never build SQL by joining strings.
5. Escape all data in EJS with `<%= %>`. Use `<%- %>` only to include your own partials. Descriptions are plain text; render their line breaks safely.
6. Regenerate the session ID at login, destroy the session at logout, and delete the sessions of deactivated users.
7. Login lockout (BR-05), a dummy hash for unknown kennitölur, and timing-safe comparisons. **Do not rate-limit by IP address**: most students share the school's public IP.
8. Check authorization on every teacher and admin route and action (owner, co-teacher or admin).
9. Validate uploads by their content, remove image metadata (BR-71), and store them under random names outside `public/`.
10. No kennitala, code or email address in the application's logs. The command-line scripts (`create-admin`, `seed:dev`) print what they are for (section 8). No stack traces on production error pages.
11. Secrets come only from environment variables. `.env` is git-ignored, and `.env.example` lists only the names.
12. Never put real student data in code, tests, seeds or commits. Use fake kennitölur such as `0000000001`.
13. **Accepted trade-offs (decided by the project owner):**
    - Codes are 6 digits, so protection relies on the per-kennitala lockout.
    - Anyone who knows a classmate's or teacher's kennitala can lock that account for 15 minutes by entering wrong codes.
    - The code file holds the codes of everyone in it as plain text, on the admin's computer and in the school's mail system. Whoever has the file and knows a person's kennitala can log in as that person until the code is replaced. The site's part is that the file has no kennitala, is for admins only, is held in memory for at most 10 minutes and is never cached, and the README tells the admin to delete the file once the codes are sent (BR-75; decided 4 December 2026).
    - A person's code stays the same until an admin replaces it, because there is no way to ask for a new one (BR-76; decided 4 December 2026).
    - Codes never start with 0, which leaves 900,000 of them (BR-06; decided 4 December 2026).

---

## 10. Tech stack and hosting

### Locked stack
These come from the original requirements and must not change:
- Node.js backend
- EJS templating
- SCSS compiled to CSS
- SQLite database
- plain JavaScript in the browser

There is no front-end framework, CSS framework, ORM, TypeScript or bundler.

### Runtime and packages
Versions were checked on the npm registry on 2 October 2026. Install these major versions with caret ranges. Several have had recent major releases, so check the current documentation (Context7 or the package README) before using an API.

| Package | Version | Used for |
|---|---|---|
| Node.js | 24 LTS (24.20.0 on the development machine) | Runtime; set `"engines": { "node": ">=24" }` |
| express | ^5.2.1 | Web framework |
| ejs | ^6.0.1 | Templates (views with included partials; no layout plugin) |
| express-session | ^1.19.0 | Sessions, with the custom SQLite store from section 8 |
| better-sqlite3 | ^13.0.3 | SQLite driver; needs Node ≥ 22 and prebuilt binaries or build tools on the server |
| multer | ^2.4.0 | Image and CSV uploads (memory storage) |
| csv-parse | ^7.0.3 | Parsing the CSV import |
| helmet | ^8.3.0 | Security headers and CSP |
| sass (devDependency) | ^1.105.1 | Compiling SCSS to CSS with the `sass` CLI |

The package for sending email was removed with the project owner's approval on 4 December 2026 (BR-74, M12).

### Use Node built-ins instead of extra packages
| Built-in | Replaces |
|---|---|
| `node:crypto` | AES-256-GCM, HMAC, scrypt, `randomInt`, `randomUUID` (no crypto package) |
| `node:test` and `node:assert` | Test frameworks |
| Global `fetch` | An HTTP client for the load test |
| `node --env-file` | dotenv |
| `node --watch` | nodemon |
| `TextDecoder('windows-1252')` | iconv |
| `Intl.DateTimeFormat` with `timeZone: 'Atlantic/Reykjavik'` and locales `is-IS` / `en-GB` | Date libraries |
| Your own `t()` helper with JSON dictionaries | i18n libraries |

**Not allowed without asking first:** any package not in the table above. That includes i18n, rate-limit, session-store, ORM or query-builder, test-framework, CSS or JS framework, EJS layout, and "concurrently"-style packages.

### npm scripts
`package.json` defines the npm scripts. `docs/run.md` (section 11) says what each one does.

### Automated checks
A GitHub Actions workflow (`.github/workflows/ci.yml`) runs `npm test` and `npm audit` on every pull request (M9, audit A-14). No package is added in M9.

### Project structure
`docs/architecture.md` has the directory map: what each folder holds, where new code of each kind goes, and which planned files do not exist yet.

### Environment variables (`.env.example`)
`.env.example` is the template. `docs/run.md` (section 12) explains every variable. No variable configures email, because the site sends none (BR-74; the mail settings were removed in M12). `BASE_URL` stays, for `create-admin`. `CONTACT_EMAIL` and `PRIVACY_EMAIL` stay too: they are addresses the site shows, not addresses it sends from (BR-58).

### Hosting
These were decided in the interview; the items marked "assumed" still need confirming.
- **Server:** the school's own server. The OS is assumed to be Linux (open question 5). The plan:
  - Node runs as a systemd service.
  - nginx sits in front, terminates HTTPS (Let's Encrypt) and proxies to the app.
  - Set `TRUST_PROXY=1`.
  - In production the app listens on `127.0.0.1` (`HOST`), so only nginx on the same machine reaches it; in development it listens on every interface as before.
- **Domain:** saeludagar.is, replacing whatever is there now (open question 6).
- **Processes:** exactly one Node process, with no cluster mode. SQLite is written from a single process, and WAL mode with `busy_timeout` handles concurrent reads.
- **Email:** none. The site sends no email (BR-74); the school mails the login codes from its own mail system (BR-75).
- **Backups:** `scripts/backup.js` uses better-sqlite3's online backup API (`db.backup()`). It writes a timestamped copy of the database, plus a copy of `UPLOAD_DIR`, to `BACKUP_DIR`. A daily cron job or systemd timer runs it, and it deletes copies older than 7 days. The off-server location is open question 8.
- **Load:** must handle 1,000 concurrent users (original NFR-04). The peak is when sign-up opens. It must pass the load test in milestone 8.
- **Maintenance after launch:** not decided (open question 7). Write the README so someone new can run imports, settings, backups and deployment.

---

## 11. Design

- **Languages:**
  - The whole UI is in Icelandic and English from the first version. This replaces an earlier "Icelandic only" assumption.
  - Icelandic is the default. The ÍS/EN toggle sits in the header, and the choice is kept in the session (BR-59).
  - Set `<html lang="is">` or `<html lang="en">` to match.
  - Every string lives in `src/i18n/is.json` and `en.json`; no hard-coded text in views.
  - The Icelandic UI uses "viðburður" (BR-61). The site sends no email (BR-74).
- **Branding (from `docs/design-requirements.md`, source DES; open question 3 is answered):**
  - **The logo:** `public/img/logo.svg`, the school's red logo, supplied by the project owner. It is served from the site like everything else (§9).
  - **The colours:** white is the main colour and red the accent.
    - The logo's red is `#EB2C32`. White text on it reaches only 4.25:1.
    - Buttons and red text therefore use the darker `#C81E26` (5.7:1 with white).
    - In dark mode, red text uses a lighter red, so it keeps 4.5:1 on the dark background.
  - **Where red is used:** primary buttons, the current navigation item and other important elements.
  - **Tokens:** every colour lives in one tokens file (`scss/_tokens.scss` → CSS custom properties).
  - **Site title:** "Sæludagar – {SCHOOL_NAME}".
- **Light and dark mode (BR-62):**
  - Light mode has white and light-grey backgrounds, dark text and red accents. Dark mode has dark backgrounds, light text and red accents.
  - Both modes keep the contrast rules below.
  - With no choice made, the site is in light mode; it does not follow the device's setting (`prefers-color-scheme`).
  - A choice sets `data-theme` on `<html>` and is kept in the session, so no extra cookie is needed (BR-57).
- **Responsive (original NFR-02):**
  - Mobile first, usable from 320 px wide, with no sideways scrolling.
  - **The event card grid:**
    - one column below 22.5rem (360 px)
    - two columns from 22.5rem, so two per row on most phones
    - three from 56rem
    - at most four from 72rem
  - **Controls:** the search and sort controls wrap onto new lines on narrow screens.
  - **Header:** the header switches to the menu button below 48rem.
  - **Phones:** the attendance checklist is built for phones, with tap targets of at least 44 px.
- **Look and feel:** consistent spacing, buttons, borders and cards, with subtle hover and focus states on buttons, links and event cards. A whole event card opens the event page. The boxes on the event, management, "Upplýsingar" and "Stjórnendasvæði" pages share one card style (M10). Animations are short, and a person who has asked for reduced motion (`prefers-reduced-motion`) gets none.
- **Browsers (original NFR-03):** current Chrome, Firefox and Safari, on desktop and on mobile (iOS Safari, Android Chrome).
- **Accessibility (WCAG 2.1 AA basics):**
  - keyboard access everywhere, with a visible focus indicator
  - text contrast of at least 4.5:1
  - a label on every input
  - errors linked to their fields and announced to screen readers
  - no information carried by colour alone (for example, "Uppselt" is written as text)
  - the event title as alt text for event images
  - a skip-to-content link
- **JavaScript:** core flows work without JavaScript, using plain forms. Search, sort and the theme switch are plain forms too. JavaScript only adds:
  - attendance autosave, with a "Vista" (save) button as fallback
  - copy-emails-to-clipboard
  - image preview on upload
  - for the mobile menu and the front page's "Sía" and "Raða" menus: closing with Escape or by tapping outside; for the mobile menu also its closing animation, closing when a link is chosen and keeping focus inside it while open (these menus work without JavaScript)
  - "Skrá" and "Afskrá" on event cards without reloading the page (they are plain forms without JavaScript): one request at a time, the list stays where it is on screen, the search and filter forms keep what is typed or ticked in them, a second press right after the page's content moves is ignored, so a double-click or a held Enter acts once, and keyboard focus moves on to the next card only after a press with the keyboard
  - the "Nýr viðburður" dialog and, on the management page, the same dialog for "Breyta", each with its zoom in and out (without JavaScript both go to the form page)
  - on the front page, the list following the search field while the person types: it waits a quarter of a second after the last key, sends one request at a time, drops an unfinished request when a newer one starts, sends none while the text is unchanged, and the field keeps the keyboard focus and what is typed in it (without JavaScript, "Leita")
  - in the event form and the dialog, a preview of each chosen image with its own remove button (without JavaScript the file field still takes several images, and saved ones have a remove checkbox)
  - on the event page, the arrows, which go round in the direction pressed (BR-27), and the "Mynd n af m" count for the images (without JavaScript the images scroll sideways)
  - on "Fjarvistastig", the steppers without reloading the page (they are plain forms without JavaScript)
  - when a page loads with an error message (a form that came back with errors, a failed login, a refused action), moving keyboard focus to that message, so that a screen reader reads it out (without JavaScript the message is in the same place, and the errors are still linked to their fields)
- **Fonts:** system font stack only, with no external requests.
- **Formats:**

| Item | Icelandic | English |
|---|---|---|
| Date and time | "11. mars 2027, kl. 10:00–12:00" | "11 March 2027, 10:00–12:00" |
| Date and time on an event card (M10) | Two lines: "11. mars 2027", then "10:00–12:00", with no comma and no "kl." | "11 March 2027", then "10:00–12:00" |
| The Sæludagar days (M10) | In date order. Days in a row are one range, "11. mars - 13. mars 2027", with the year once, at its end; other days stand apart, "11. mars 2027, 15. mars 2027"; both can occur together, "11. mars - 12. mars 2027, 15. mars 2027" | "11 March - 13 March 2027" |
| Fee | "2.500 kr." | "ISK 2,500" |
| Free | "Ókeypis" | "Free" |

- **Print:** a print stylesheet for the participant list (BR-51).

---

## 12. Scope

### MVP (finished and approved by 1 February 2027)
Everything in sections 3–11:
- **Accounts:** one login form (kennitala + code), lockout, sessions and roles.
- **Admin:** settings, CSV import, the code file and invalidating a code, teacher accounts, all events, office export, purge (manual and automatic), audit log.
- **Teacher:**
  - events: drafts, preview, publish, edit, delete, image, brautir (which restrict the event, BR-24), co-teachers
  - participants: manual add and remove, copy emails, post a message, printable list
  - attendance checklist
- **Student:** browse and filter by braut, sign up and cancel with every rule, "Þínir viðburðir", course choices.
- **Site-wide:** public front page and event pages, ÍS/EN throughout, responsive, WCAG AA basics.
- **Design (M5b):** the school's logo and colours, light and dark mode, the shared header with the mobile menu, search and sort on the front page, the two sections for students, and the Upplýsingar page (BR-62 to BR-64).
- **Front page (M6b):** sign-up on event cards, "Sía" with every filter and "Raða", the "n/4" counter and the 2-per-day limit, the student and teacher pages folded into the front page, the "Nýr viðburður" dialog (BR-63 to BR-66).
- **Operations:** daily backups, the 1,000-user load test, deployment notes in the README.
- **Audit fixes (M9):** the privacy notice, image metadata removal, no session for guests, email queue order, event ownership transfer and the smaller fixes (section 13). M12 removed the email queue.
- **Redesign (M10):** the header and the fb.is-style footer, event cards with a short description and separate date and time lines, live search, day ranges, the rebuilt event, "Upplýsingar", "Stjórnendasvæði" and management pages, "Tilkynningar" (BR-73), editing in the dialog, and brautir that restrict an event without a flag (BR-24).
- **Inbox (M11):** the school's mailbox on an admin page. It waits for the school to register the app (open question 26).
- **The code file (M12):** no email from the site, the code file and invalidating a code (BR-74 to BR-76).

### Later: Should (first after the MVP)
- Statistics for the admin: sign-ups and attendance per event and per braut.

### Later: Could
- Copy an existing event to create a new one.
- QR-code attendance.
- Add-to-calendar (.ics) for a student's events.

### Later: not prioritized
- A waiting list for full events.

### Out of scope
- Payment on the site. The participation fee is display only.
- A direct connection to Inna. The CSV export replaces it.
- Microsoft (school account) login.
- Analytics or tracking. This was decided against.
- An email reminder, a few days before the deadline, to students who attended but have not chosen a course, and a confirmation email when a student signs up or cancels. Both were Later items until 4 December 2026; they cannot be built, because the site sends no email (BR-74).

---

## 13. Build plan

**Status:** `README.md` (Status) lists the milestones that are built. The entries for built milestones stay below as the record of what each one asked for; later milestones changed some of it.

**General:**
- Build one milestone at a time.
- `CLAUDE.md` has the rules that apply to every milestone: what to ask first, the tests each business rule needs, fake data only, and the report to give before waiting.

### M1: Scaffold and data model (no features)
Do:
- **Project files:**
  - `package.json` with exactly the dependencies in section 10 and the scripts in `docs/run.md` (section 11).
  - `.gitignore` already exists. It covers `node_modules`, `.env`, `data/*`, `uploads/*`, `backups/*`, `public/css/*` and `.claude/settings.local.json`, and keeps each `.gitkeep`. Only extend it if something new needs ignoring.
  - `.env.example`.
  - `README.md` already exists. Its setup steps, key generation, scripts and environment variables now live in `docs/run.md`, and the README's "Setup" section points there.
- **App shell:**
  - An Express 5 app with EJS, helmet (CSP), static files and error pages.
  - Header and footer partials.
  - The i18n module with `is.json` and `en.json`, and a working ÍS/EN toggle.
- **Styles:** an SCSS pipeline (`scss/main.scss` plus `_tokens.scss`) compiling to `public/css/main.css`.
- **Database:** the SQLite connection with its pragmas, `src/db/schema.sql` with every table and index in section 7, and `npm run migrate`, which creates the database and sets `user_version = 1`.
- **Stub pages:** a route and empty view for every path in section 6, showing only its title in both languages.
- **Tests:** smoke tests.

Acceptance:
- On a clean checkout with Node 24, `npm install`, `npm run migrate`, `npm run build:css` and `npm run dev` all work.
- `http://localhost:3000` shows the page shell, and the ÍS/EN toggle switches the header text.
- Every path in section 6 renders its stub. Access guards are not needed yet.
- `npm test` passes: the app starts, `/` returns 200, every table and index in section 7 exists, and `user_version = 1`.
- There is no business logic, and no dependencies beyond section 10.

### M2: Login, accounts and email
Do:
- **Security building blocks:** the crypto module (BR-19), code generation and hashing, the custom session store, CSRF and the role guards.
- **Login:** login, logout and lockout, session timeouts, and "Fá nýjan kóða".
- **Accounts:** the `create-admin` script, and admin management of teacher accounts (create, new code, deactivate or reactivate, admin flag).
- **Email:** the outbox, the worker and the development console transport.

Acceptance:
- Tests cover BR-01–BR-06, BR-08–BR-13, BR-19, BR-52 (for code emails) and BR-57.
- A teacher created by the admin receives a code (printed to the console in development) and can log in.
- 5 wrong codes lock that kennitala for 15 minutes.
- A second new-code request within 10 minutes is refused, with the same on-screen message.
- A deactivated teacher cannot log in and loses their sessions.
- The database file contains no plaintext kennitala (test this by searching the file).

### M3: Admin settings, student import, sending codes
Do:
- The settings page: Sæludagar days, sign-up window and deadline (BR-54).
- The CSV import from section 8, with its report and confirm step.
- Re-import behaviour (BR-17).
- The braut list (BR-18).
- "Senda kóða" with throttling and a progress display (BR-07, BR-53).

Acceptance:
- Tests cover BR-07 and BR-14–BR-18.
- A file with several bad rows lists every error and saves nothing.
- A valid file shows a summary, then saves on confirm.
- A re-import deactivates missing students and removes their sign-ups that have no attendance.
- A Windows-1252 file with Icelandic letters imports correctly.
- Codes are sent no faster than `SMTP_MAX_PER_MINUTE`, and priority-0 emails go out first.

### M4: Events
Do:
- **Event editing:** the event form with every field (bilingual title and description, brautir, the restriction flag, image), drafts, preview, publish and co-teachers.
- **Edit and delete rules:** the change and delete rules, with their emails (BR-28, BR-29).
- **Pages:** the teacher home, the admin all-events page, and the public front page and event pages with the braut filter.

Acceptance:
- Tests cover BR-20–BR-30, BR-60 and BR-61.
- A guest sees only published events.
- The preview matches the public page.
- An image over 2 MB, or a file that is not an image, is rejected.
- An event date outside the Sæludagar days is rejected.
- A co-teacher cannot delete the event or manage co-teachers.

### M5: Student sign-up
Do:
- Sign up and cancel, with every check from BR-32 done inside one `BEGIN IMMEDIATE` transaction.
- The sign-up part of "Mínir viðburðir".

Acceptance:
- Tests cover BR-31–BR-36 and BR-43.
- In a concurrency test, 50 simultaneous sign-ups for an event with 10 places give exactly 10 successes.
- The overlap message names the other event.
- A 5th sign-up is refused.
- Sign-up and cancel fail outside the window.

### M5b: Design and layout
Added on 15 October 2026 from `docs/design-requirements.md` (source DES), and built before M6. It changes no data model and adds no packages.

Do:
- **Brand and theme:** the logo, the red-and-white tokens for light and dark mode, and the light/dark switch (BR-62).
- **Header:** the shared header from §6, with the wide-screen navigation and the mobile drawer (`public/js/menu.js` only enhances it).
- **Front page:** the new event card and grid (§11), search and "Sía" (BR-63), and the two sections for students (BR-64).
- **Pages:** the Upplýsingar page (`GET /info`), and the login and new-code pages in a centred box with a back link.
- **Restyle:** the existing pages, using the new tokens. Their content does not change.

Acceptance:
- **Tests:** they cover BR-62 to BR-64 and the new §6 rows (`GET /info`, `POST /theme`).
- **Search and sort:** search, sort and the braut filter combine, and changing one keeps the others. The same holds between the two student sections.
- **The two sections:** an event the student signs up for shows in "Þínir viðburðir" and not in "Aðrir viðburðir". After cancelling, it moves back.
- **Without JavaScript:** the menu opens and closes, and the theme switch, search and sort all work.
- **Cookies:** the theme choice sets no cookie beyond the session cookie (BR-57).
- **Rules kept:** no new packages, no inline scripts or styles (§9 item 2), and no "atburður" (BR-61).
- **Checked by hand:** in the browser's device emulation at 320 px, 360 px, 768 px and 1280 px, in both modes. No page scrolls sideways, the grid has the §11 column counts, and the menu works with mouse, touch and keyboard.

### M6: Teacher tools and attendance
Do:
- **Participants:** the participant table, name search and manual add (BR-37), and removing students.
- **Communication and print:** copying emails, sending a message (BR-50), and the printable list (BR-51).
- **Attendance:** the checklist with autosave and its time window (BR-38, BR-39), and audit entries (BR-56).

Acceptance:
- Tests cover BR-37–BR-39, BR-50, BR-51 and BR-56 (for sign-ups and attendance).
- Adding a student by hand over the maximum works.
- Adding a student by hand who already has 4 sign-ups, or who would get an overlap, is refused.
- Attendance cannot be changed before the event's date or after the deadline.

### M6b: Front page improvements
Added on 2 November 2026 from `docs/improvements-requirements.md` (source IMP), and built before M7. It adds no packages and does not change the data model.

Do:
- **Card sign-up (BR-66):** "Skrá" and "Afskrá" on event cards, without reloading the page where JavaScript runs.
- **"Sía" and "Raða" (BR-63):** every filter and order, working together, with each active choice shown and clearable.
- **Limits and counter (BR-64, BR-65):** the "n/4" counter in "Þínir viðburðir", and at most 2 sign-ups on one day.
- **One front page:** "Þínir viðburðir" replaces the "Mínir viðburðir" page, and "Viðburðir sem þú sérð um" replaces the teacher home. `/my-events` and `/teacher` redirect there, the header links go, and everyone lands on the front page after logging in (BR-02). Each event's management page stays. "Stjórnendasvæði" does not change.
- **"Nýr viðburður":** the floating button and the dialog from §6. It saves a draft (BR-22), shows validation errors next to the fields and keeps what was entered, shows upload progress, and keeps its content if closed and reopened.
- **Drafts:** the preview also shows the event's card as students will see it.
- **Mobile menu:** the drawer and its icon animate on every open and close, by mouse, touch or keyboard.

Acceptance:
- **Tests:** they cover BR-02, BR-63 to BR-66, the two redirects, the dialog's saving and its permissions.
- **Sign-up:** a student signs up and cancels from a card, and the event, its count and the counter all update. A third sign-up on one day and a fifth overall are refused with a clear reason, also for a teacher adding by hand, and simultaneous sign-ups cannot get past them.
- **Filters and orders:** each works alone and combined, can be cleared on its own, and unknown values in the address are ignored.
- **Drafts:** an event saved from the dialog is a draft, kept with its creator, listed for them, and neither listed for nor open to students until it is published.
- **Permissions:** only those who can manage events get the button and the dialog, and the server refuses everyone else. "Stjórnendasvæði" works as before.
- **Without JavaScript:** sign-up, filters and orders work, and "Nýr viðburður" goes to the form page.
- **Rules kept:** no new packages, no inline scripts or styles (§9 item 2), and no "atburður" (BR-61).
- **Checked by hand:** in the browser, at phone and desktop widths: the card sign-up (also by keyboard, with a double-click and with a key held down), the dialog's layout (only its middle scrolls), and the mobile menu's animation on repeated open and close.

### M6c: Event page and "Fjarvistastig"
Added on 16 November 2026 from `docs/wireframes-requirements.md` (source WIR), with the project owner's decisions of 13 November 2026, and built before M7. It adds no packages. It changes the data model (schema version 3), which the project owner approved.

Do:
- **Event page (§6, BR-68):** the two-column page, with the images and the description on the left and the sign-up box, "Viðburðastjóri" and "Hópur" on the right, stacked on narrow screens.
- **Images (BR-27):** up to 5 per event in the `event_images` table, chosen and removed in the event form and in the "Nýr viðburður" dialog. The migration moves each event's existing image over.
- **"Fjarvistastig" (BR-41, BR-69):** the page, its link in the header for students, and the rules on the server. It replaces the course choice that M7 planned for "Þínir viðburðir".
- **Re-import (BR-17):** a course that leaves a student's list gives its points back.
- **Open question 21 (BR-38, BR-67):** nobody marks their own attendance; the event-manager role can be taken away only from a student; the migration gives it back to any teacher account that lost it.
- **Wording:** the site says "fjarvistastig".

Acceptance:
- **Tests:** they cover BR-17 (cleared choices), BR-23 and BR-68 (who sees what on the event page: a guest, a student, the owner, a co-teacher, an admin and a student who runs the event), BR-27 (up to 5 images, the limits, removal, the migration), BR-38 (own attendance), BR-40 to BR-44 and BR-69 (earning, giving and taking back points, the limits, the deadline, simultaneous requests) and BR-67 (the role and teacher accounts).
- **Event page:** the columns are 60% and 40% wide on a wide screen and stack on a narrow one, with "Hópur" directly below "Viðburðastjóri". The arrows step through every image and wrap around; one image or none shows no arrows.
- **"Fjarvistastig":** the counter and the steppers always agree with the database. No request can give away more points than were earned, or more than 4 to one course. Unmarking attendance removes the choice.
- **Migration:** a version 2 database upgrades with its events, images and accounts kept.
- **Without JavaScript:** every image can be reached by scrolling sideways, the steppers work as forms, and several images can be chosen and removed in the event form.
- **Rules kept:** no new packages, no inline scripts or styles (§9 item 2), and no "atburður" (BR-61).
- **Checked by hand:** in the browser, at phone and desktop widths: the event page's layout, its image arrows by mouse, touch and keyboard, and the "Fjarvistastig" steppers.

### M7: Course choices and office export
Do:
- The course choice (BR-40–BR-44) was built in M6c as the "Fjarvistastig" page; what remains here is its export.
- The office export (BR-48, BR-49).
- The audit log page.

Acceptance:
- Tests cover BR-45 to BR-49 and BR-56 (the audit log page).
- For a seeded scenario, the export matches an expected CSV byte for byte: BOM, `;`, header, rows, and an empty course column where nothing was chosen.

### M8: Purge, backups, load test, polish, deployment notes
Do:
- The manual and automatic purge (BR-55).
- `scripts/backup.js` with 7-day rotation.
- `scripts/loadtest.js`.
- An accessibility and browser pass.
- A Linux deployment guide in the README (systemd, nginx, HTTPS, cron or timer for backups, how to set the environment variables, and an nginx request size limit of at least 12 MB, so that an event form with 5 images of 2 MB gets through). **Do not deploy.**

Acceptance:
- **Purge:** tests show the purge deletes all student data (BR-55) and sets events to draft, that an event owned by a student event manager moves to the admin who ran the purge, and that the automatic purge triggers exactly as described in section 8.
- **Backup:** a backup restores into a temporary database, and that is tested.
- **Load test:** against a local test server, 1,000 fake students who are already logged in send their sign-up requests within the same minute. The result must show zero 5xx errors, no event over its maximum and no student over 4 sign-ups or over 2 on one day. Report p50 and p95 response times, including login timings.
- **Manual checks:** a keyboard-only walkthrough of the student, teacher and admin flows, and checks in Chrome, Firefox and Safari (desktop plus mobile emulation), documented in the README.

### M9: Audit fixes
Added on 24 November 2026 from the external audit of 23 November 2026 (14 findings, A-01 to A-14), which the project owner declared the source of truth on 24 November 2026 (source AUD). It adds no packages. It changes the data model (schema version 4), which the project owner approved.

Do:
- **A-01 (BR-58, BR-57):** the privacy notice page `/privacy`, its footer and "Upplýsingar" links, and the `CONTACT_EMAIL` and `PRIVACY_EMAIL` settings, which production requires.
- **A-02 (BR-71):** remove image metadata before saving, and refuse a file that cannot be read.
- **A-03 (BR-70, BR-57):** no session or cookie for a guest who opens a page; the language and mode switches work without a token while nobody is logged in.
- **A-04 (BR-37, BR-48):** a student added by hand gets the `signup_added` email, which does not name who added them; the export gets the `merkt_af` column.
- **A-05 (BR-50, BR-53, section 8, section 9):** at most one message per event every 5 minutes; the email queue sends in order of priority 0, 1, 2; a failed send is logged with the row number, the kind and the error codes only, so no email address reaches the log.
- **A-06 (BR-07, BR-08, BR-11):** a person has at most one code email waiting; "Senda kóða" skips a student who already has one.
- **A-07 (section 9, section 10):** in production the app listens on `127.0.0.1` only (`HOST`).
- **A-08 (section 8):** the CSV import checks the length and the characters of `braut` and `afangi`; the export's formula characters gain a line feed and `|`.
- **A-09 (BR-72, BR-67, BR-11):** "Færa umsjón" for admins; taking the role from a student removes their co-teacher links; the pages say how many events a former manager still owns.
- **A-10 (BR-38):** the attendance checklist's script gives up on a save after 15 seconds, so one stuck request cannot hold back the ticks after it, and says so when the login has ended.
- **A-11 (BR-37):** the student search shows the school email for namesakes only.
- **A-12 (BR-15, section 8):** a new CSV upload discards the one held from the earlier upload at once.
- **A-13 (BR-63, BR-29, BR-17, section 8):** with no Sæludagar days every address date is ignored; deleting an already deleted event counts as done; the import message gives the course choices cleared; the session cleanup and the auto-purge check also run once at server start.
- **A-14 (section 10):** code: the CI workflow `.github/workflows/ci.yml`. Left for people: Firefox and Safari checks, off-server backups and key storage, and confirming the CSV, the export and SMTP with the school. These stay open questions (4, 8, 9, 10) and README checklists.
- **Data model:** schema version 4 (section 7), with a migration that rebuilds `email_outbox`.

Acceptance:
- Each of BR-70, BR-71 and BR-72, and each amended rule above, has a test named with its ID.
- `npm test` passes.
- A guest GET creates no session row, other than a GET of the login page or "Fá nýjan kóða".
- An uploaded image with GPS metadata is stored without it.
- A migration test takes a version 3 database to 4 and keeps its rows.
- The load test still passes.

### M10: Redesign and feature update
Added on 30 November 2026 from `docs/redesign-requirements.md` (source RED), its sections 1 to 7, 9 and 10, with the decisions of that day: everyone still sees an event that is only for some brautir (BR-24); "Tilkynningar" are the messages sent with "Senda póst" (BR-73); and the inbox, section 8 of the brief, is M11. It adds no packages. It changes the data model (schema version 5), which was approved on 30 November 2026.

Do:
- **Data model (section 7):** schema version 5, with a migration that keeps every row: `short_description_is` and `short_description_en` on `events`, `braut_restricted` dropped, and the `event_messages` table.
- **Brautir (BR-24, BR-20):** a chosen braut makes the event only for its students; the flag and its checkbox go. Cards and the event page say "Aðeins fyrir: {brautir}", and a student the event is not for gets no "Skrá".
- **Short description (BR-20):** "Stutt lýsing" in the form and the dialog, above "Nánari lýsing"; the card shows it.
- **Header and footer (§6):** the larger logo and the controls near the corners; the fb.is-style footer with the contact address (BR-58).
- **Front page (§6, §11, BR-63):** the card's date, time and location lines; "Umsjón" next to "Forskoða"; the Sæludagar days as ranges, there and wherever the days are listed in a sentence; the list following the search field; more space between the sections.
- **Dialog (§6):** larger, with a wider image area; the zoom in and out; "0 þýðir ókeypis" as the fee field's placeholder.
- **Event page (§6, BR-27, BR-73):** "Til baka" at the top left; the facts inside "Lýsing"; "Tilkynningar" below it; arrows that go round the way they point. The preview no longer shows the card.
- **"Upplýsingar" (§6):** the two columns, "Dagsetningar" and the accordion with the seven questions.
- **"Stjórnendasvæði" (§6):** the bento grid; the dates and the "Tölvupóstur" section go, and the queue's two numbers move to the "Senda kóða" card.
- **Event management (§6, BR-72):** the facts in a box; "Breyta" opens the dialog holding the event's values and saves the same event; "Skrá Mætingu"; the co-teacher box and "Færa umsjón" move here from the edit page; one look for the management, attendance, message and print pages.
- **Purge and privacy (BR-55, BR-58):** the purge deletes the kept messages, and the privacy notice mentions them.
- **Not in this milestone:** the inbox, and with it "Innhólf" in the header and on "Stjórnendasvæði" (M11).

Acceptance:
- **Tests:** each of BR-20, BR-24, BR-27 (the markup the arrows need), BR-50, BR-55, BR-58, BR-63 (what the page gives the script), BR-72 and BR-73 has a test named with its ID for what M10 changed in it. `npm test` passes.
- **Migration:** a test takes a version 4 database to 5 and keeps its rows; an event with brautir and no flag is only for those brautir afterwards.
- **Brautir:** a student of another braut, or of none, cannot sign up for an event with brautir, from the card, from the event page or with a request made by hand, and still sees the event. A teacher can still add that student by hand (BR-37).
- **"Tilkynningar":** a signed-up student, the event's managers and an admin see a sent message below the description; a guest, a student who is not signed up and a teacher who does not manage the event do not; a student who cancels no longer does; a purge leaves none.
- **Editing:** saving from the dialog on the management page changes that event and creates no other; the page then shows the new values; validation errors show next to their fields and nothing is saved.
- **Days:** days in a row show as one range and others apart, in date order, on the front page and on "Upplýsingar".
- **Without JavaScript:** search works with "Leita", the accordion opens and closes, "Breyta" and "Nýr viðburður" go to the form page, and the images scroll sideways.
- **Rules kept:** no new packages, no inline scripts or styles (§9 item 2), every text in both dictionaries, and no "atburður" (BR-61). A guest who opens a page still gets no session (BR-70).
- **Checked by hand:** in the browser, at phone, tablet and desktop widths, in light and dark mode, with no errors in the console: the header and footer, the front page with the live search, the dialog opening and closing (also with reduced motion), the event page and its arrows by mouse, touch and keyboard, "Upplýsingar", "Stjórnendasvæði", and the management, attendance, message and print pages.

### M11: The school's inbox ("Tölvupóstur")
Added on 30 November 2026 from `docs/redesign-requirements.md` (source RED), section 8. **Not started: it waits for open question 26.** The brief asks for the school's real mailbox, shown to admins only, and forbids a mock; so nothing is built until the school has given the site access to a mailbox.

Known so far:
- **The provider:** the school's mail is Microsoft 365 (the MX record of `fb.is` points to `mail.protection.outlook.com`, checked 30 November 2026), so the inbox reads the mailbox through Microsoft Graph.
- **The access:** the site itself, not the person using it, reads one mailbox, with an app registration in the school's Microsoft Entra ID that is limited to that mailbox. This is not Microsoft login for users, which stays out of scope (section 12).
- **The page (RED section 8):** three panels: folders on the left with unread counts, the list of messages in the chosen folder beside it, and the chosen message below both, across the page; stacked on narrow screens. Opening a message marks it read in the mailbox. Loading, empty and error states, with a clear message when the mailbox cannot be reached or the access has expired.
- **"Innhólf":** a button in the header between the login control and the language toggle, and a card on "Stjórnendasvæði", for admins only.
- **Constraints to keep:** no secret in the browser or in the repository (section 9 item 11); a message's HTML is never run in the site's own pages; the mailbox is read when the page asks, and no copy of it is kept in the database.

The "Do" and "Acceptance" lists are written when open question 26 is answered.

### M12: The code file, and no email from the site
Added on 4 December 2026 from the project owner's decisions of that day (source COD). The school's office could not give the site a way to send mail, so the school sends each student their code itself, once a term, to the student's school address, from the school's own Microsoft 365 mail, using a file from the site. It removes a package (nodemailer) and changes the data model (schema version 6), both approved by the project owner. It is built before M11, which still waits for open question 26. It removes what M2, M3, M4, M6 and M9 built for email.

Do:
- **No email (BR-74):** remove all email sending: the mailer, the outbox worker, the email templates, the `nodemailer` package, the SMTP settings (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `SMTP_MAX_PER_MINUTE`) and `NEW_CODE_LIMIT`. Keep `BASE_URL`, `CONTACT_EMAIL` and `PRIVACY_EMAIL`.
- **Removed pages:** "Senda kóða" and "Fá nýjan kóða" (BR-07, BR-08). `/login/new-code` answers 404.
- **The three notices:** a changed event (BR-28), a deleted event (BR-29) and a student added by hand (BR-37) send nothing. The delete confirmation says that the site does not tell the students signed up.
- **Messages (BR-50, BR-73):** "Ný tilkynning" only posts the message to "Tilkynningar"; it works while nobody is signed up. The 5-minute limit stays.
- **Codes (BR-06):** a code never starts with 0 (section 8, Codes).
- **The code file (BR-75):** the "Innskráningarkóðar" page with both scopes, the download and the in-memory holding (section 8, The code file).
- **Invalidating a code (BR-76):** the name search and "Ógilda kóða" on the same page.
- **Counts and buttons (BR-75):** the number of active users without a code on the admin home card and the import page, and "Flytja út innskráningarkóða" on the import page.
- **Audit entries (BR-56, added 7 December 2026):** making a code file and invalidating a code are written to the audit log (section 8, The code file). On the audit log page the last column is "Notandi" and the name filter matches every user (§6).
- **Teacher accounts (BR-10, BR-11):** creating a teacher sends nothing and the page says the account has no code until the next code file; "send a new code" goes from "Viðburðastjórar".
- **Texts:** the login page and the "Upplýsingar" answer about logging in (§6); the privacy notice (BR-58) says how the code reaches the person and no longer mentions when a code was last sent.
- **Data model (section 7):** schema version 6, with a migration step from 5 to 6 that drops `email_outbox`, its index and `users.code_requested_at`, keeping every other row.
- **Docs:** `README.md`, `docs/run.md`, `docs/architecture.md` and `docs/conventions.md` no longer describe email. The README tells the admin how to send the codes from the school's own mail system, gives a text for that email to start from (open question 20), tells the admin to delete the file once the codes are sent, and tells the school to keep at least two admin accounts (open question 27).

Acceptance:
- Each of BR-74, BR-75 and BR-76, and each amended rule (BR-06, BR-10, BR-11, BR-28, BR-29, BR-37, BR-50, BR-55, BR-56, BR-58, BR-70, BR-73), has a test named with its ID.
- `npm test` passes.
- `/login/new-code` answers 404.
- After a code file is made, no code and no kennitala is in the database file or the logs.
- A file for "users without a code" leaves every other code working.
- A file for "all students" replaces every student's code and no teacher's, and is refused without the confirmation box.
- The same file can be downloaded twice within 10 minutes, and not after.
- A second file requested while one is being made is refused and changes nothing.
- An admin cannot invalidate their own code. An invalidated account cannot log in, has no sessions left and is in the next "users without a code" file.
- A migration test takes a version 5 database to 6 and keeps its rows.
- `nodemailer` is in neither `package.json` nor the code.
- The load test still passes.
- **Rules kept:** no new packages, no inline scripts or styles (§9 item 2), every text in both dictionaries, and no "atburður" (BR-61).

---

## 14. Agent rules

The rules for agents are in `CLAUDE.md`: the hard rules (privacy, what to ask first, scope, git, docs), the never-touch list, the definition of done, and what to do when rules conflict.

---

## 15. Open questions

Each item names the section or milestone it blocks and what to do until it is answered.

| # | Question | Blocks | Until answered |
|---|---|---|---|
| 1 | **Final student verification method.** The working plan is kennitala + a 6-digit code sent by email; the team said "we'll figure it out later". Answered on 4 December 2026: kennitala and a 6-digit code, which the school mails out from the code file (BR-75). | §8, M2 | Built in M2; the code file is M12. |
| 2 | **School name** for the site title. Answered on 15 October 2026: Fjölbrautaskólinn í Breiðholti (FB), the school of the supplied logo. | §11 | Set `SCHOOL_NAME` in `.env`; the code keeps no default. |
| 3 | **School logo files and colour codes.** Answered on 15 October 2026: the red logo (`#EB2C32`) and red and white (DES, §11). | §11 | Built in M5b. |
| 4 | **SMTP access** from the kerfisstjóri: host, port, account, noreply address, per-minute sending limit. Answered on 4 December 2026: no SMTP access is coming; the site sends no email (BR-74). | Nothing | Built in M12. |
| 5 | **Server details:** OS (assumed Linux), Node 24 availability, nginx/HTTPS, who sets it up. | §10, M8 deployment notes | Write the notes for Linux. |
| 6 | **Domain saeludagar.is:** who controls the DNS, and what is on the site now. | §10 deployment | Nothing to build. |
| 7 | **Who maintains the site** after launch (imports, settings, updates, problems). | §10, M8 README handover | Write the README for a newcomer. |
| 8 | **Off-server storage** for daily backups and for the encryption keys. | §9, §10, M8 | Back up to `BACKUP_DIR` only. |
| 9 | **Can Berglind deliver the CSV** in the defined format, including emails, course codes and braut names suitable for display? | §8 import, M3 | Build the defined format. |
| 10 | **Does the office accept** the export columns for entering into Inna? The kennitala is written with a hyphen (`DDMMYY-NNNN`) so that Excel keeps a leading zero, and text that Excel would run as a formula gets an apostrophe in front; confirm both with the office too. The export now also has the `merkt_af` column (BR-48), to be confirmed with the office too. | §8 export, M7 | Build as specified. |
| 11 | **Data protection officer:** must the school's persónuverndarfulltrúi review the site before launch, and would they require a privacy notice? | §9, launch | Answered in part on 24 November 2026: the site has a privacy notice (BR-58), written as a draft. Still open: the data protection officer's review of the site and of that text, including the legal basis for the processing, which the draft does not state. Since 4 December 2026 they should also see the code file (BR-75): plain codes in a file on the admin's computer and in the school's mail system. |
| 12 | **"Senda kóða" a second time:** currently it gives everyone new codes and the old ones stop working (BR-07). Should it skip students who have already received a code? Answered on 4 December 2026: the code file has both scopes (BR-75), so a second file can leave out everyone who already has a code. | BR-75, M12 | Built in M12. |
| 13 | **Removing a marked attendee:** may a teacher remove a student whose attendance is already marked? That would also delete the attendance and the course choice. Answered on 15 October 2026: no. While attendance is marked there is no remove button, only a note to unmark the attendance first (BR-37). | BR-37, M6 | Built in M6. |
| 14 | **Course list changes on re-import:** if a re-import removes a course from a student's list after they chose it, is the choice kept or cleared? Answered on 13 November 2026: cleared. The points return to the student, and the audit log records it (BR-17). After the course-choice deadline the choice is kept instead (BR-17). | BR-17 / BR-41, M7 | Built in M6c. |
| 15 | **Unpublishing:** can a teacher take a published event back to draft? This is not specified, so it is not built. | §6 | Do not build. |
| 16 | **Who is "gögn gæji"** in the planning notes? | Nothing | — |
| 17 | **Exact dates for Sæludagar 2027**, the sign-up window and the deadline (expected March 2027). | Nothing (the admin enters them) | — |
| 18 | **Reminder timing:** how many days before the deadline the Should-list course reminder goes out. | Nothing: since 4 December 2026 the reminder is out of scope, because the site sends no email (BR-74, section 12) | — |
| 19 | **Where to run the load test:** a staging copy on the school's server, or locally only? | M8 | Run it locally. |
| 20 | **Wording of all emails** (codes, notices): school management to approve. Answered in part on 4 December 2026: the site sends no email (BR-74), so only the school's own email with the code needs wording; the README gives the admin a text to start from. | Launch | Draft that text in the README. |
| 21 | **Student event managers and privacy:** #52 lets an admin make a student an event manager (BR-67). That student then sees the names, brauts and emails of the participants of their events and can email them, and can search every active student by name and braut, although §9 and BR-23 say students never see other participants' names and only an event's teachers see emails. They can also sign up for their own event and mark their own or a friend's attendance, which removes absence points. Is that acceptable? Separately: an admin can take the role from a teacher too, and that teacher then cannot be given it back without editing the database. Should the role be removable only from students? An account that loses the role also leaves the "Viðburðastjórar" page, admins and the admin's own account included, so it can no longer be sent a code, deactivated or have its admin rights changed there (BR-11). | §9, BR-11, BR-23, BR-38, BR-67 | Answered on 13 November 2026: students can still be given the role, and they see their own events' participants as #52 built it. But nobody marks their own attendance (BR-38), and the role can be taken away only from a student, so a teacher account always has it and stays on the "Viðburðastjórar" page (BR-67). Built in M6c. The audit of 23 November 2026 led to three changes on 24 November 2026: a student added by hand is told by email (BR-37; reversed on 4 December 2026, BR-74), the export marks attendance a student marked (BR-48), and taking the role away removes co-teacher links (BR-67). |
| 22 | **The purge and student event managers:** BR-55 deletes every student and keeps the events. A student with the event-manager role (BR-67) can own or co-teach events, and the database refuses to delete a user who does. What should the purge do with those events and that student? Answered on 17 November 2026: the events move to the admin who runs the purge, and the student's co-teacher links are removed with the student (BR-55). The automatic purge has no admin running it, so there the events go to the active admin whose account is oldest; that part is the builder's choice, for the project owner to change. | BR-55, M8 | Build as answered, in M8. |
| 23 | **Moving an event onto a full day:** when a published event is moved to another day, a student signed up for it can end up with more than 2 events that day (BR-65). Is that acceptable, as it is for overlaps (BR-28), or should the move be refused? | BR-28, BR-65 | Not checked again, as for overlaps. Since 4 December 2026 the site does not tell the students of the change (BR-28, open question 28). |
| 24 | **Purging before the deadline:** BR-55 says the admin purges "after the export". Should the site refuse a purge until the course-choice deadline has passed? Answered on 20 November 2026: no. A purge is allowed at any time, so test data can be cleared before Sæludagar; the typed confirmation and a warning before the deadline guard against a mistake (BR-55). | BR-55, M8 | Built in M8. |
| 25 | **Contact addresses:** the school must supply `CONTACT_EMAIL` (questions about Sæludagar) and `PRIVACY_EMAIL` (the data protection officer), which the privacy notice shows; the footer of every page shows `CONTACT_EMAIL` too (BR-58). | BR-58, launch | The settings stay empty in development, and the site will not start in production. |
| 26 | **Access to a mailbox for the inbox (M11).** The school's kerfisstjóri must decide which mailbox the inbox shows (a shared mailbox for Sæludagar is safer than the school's main one, which holds mail that has nothing to do with Sæludagar) and register an app for the site in the school's Microsoft Entra ID: the tenant ID, the client ID, a client secret or certificate, and the right to read mail and mark it read in that one mailbox only. Microsoft's way to limit an app to one mailbox is "RBAC for Applications" in Exchange Online (the "Application Mail.ReadWrite" role with a scope that holds only that mailbox), which replaces the older application access policies; the same permission must then not also be granted for the whole organisation in Entra ID, or the limit does not hold (checked against Microsoft's documentation on 30 November 2026; check again when M11 starts). The server must also be able to reach `login.microsoftonline.com` and `graph.microsoft.com`. The data protection officer should see this before it is used (open question 11). | M11 | Do not build the inbox, and do not show "Innhólf". |
| 27 | **A lone admin who loses their code.** With no way to ask for a new code, an admin who loses their code needs another admin to invalidate it and make a code file (BR-76). Should there be a command on the server that gives an account a new code? | Nothing | The README tells the school to keep at least two admin accounts. |
| 28 | **Telling participants about a change.** Now that no email is sent, should the site itself show participants that an event's day, time or place changed, or that an event was deleted, for example as an automatic entry under "Tilkynningar"? | Nothing | The site shows nothing; managers post a message or email the participants themselves (BR-28, BR-29). |
| 29 | **A record of who made a code file.** An admin can invalidate any account's code, another admin's included, and then make a "Notendur án kóða" file that holds that account's new code (BR-75, BR-76). Until 7 December 2026 neither step was written to the audit log (BR-56), so nothing recorded who did it. Should making a code file and invalidating a code be written to the audit log? Answered on 7 December 2026: yes, both (BR-56). | BR-56, BR-75, BR-76, M12 | Built in M12. |

---

## 16. Sources

### Source key
- **REQ**: `docs/requirements.md`, the original requirements: purpose, users, FR-01–FR-10, NFR-01–NFR-04, user stories, and the "Tæki" stack.
- **NOTES**: `docs/saeludagar-notes.txt` (originally `Sæludagar.txt`), the meeting notes: people, needs, the data source, kennitala checks.
- **INT**: the interview with the project owner on 2 October 2026, including its confirmation round.
- **EMAIL**: the school's email to students of 8 March 2026, pasted by the project owner during the interview (INT).
- **DES**: `docs/design-requirements.md`, the design requirements and logo from the project owner on 15 October 2026, with the owner's decisions of that day. The site stays bilingual. The login stays kennitala + code, with no self-registration. The rest is built in M5b.
- **IMP**: `docs/improvements-requirements.md`, the improvements brief from the project owner on 2 November 2026.
- **WIR**: `docs/wireframes-requirements.md`, the event page and "Fjarvistastig" brief from the project owner on 12 November 2026, with the owner's decisions of 13 November 2026 (who sees "Hópur", 4 points a step, up to 5 images, and open questions 14 and 21).
- **AUD**: the external audit of 23 November 2026 (findings A-01 to A-14), which the project owner declared the source of truth on 24 November 2026. It is built in M9.
- **RED**: `docs/redesign-requirements.md`, the redesign and feature brief of 30 November 2026, with the decisions of that day (who sees an event that is only for some brautir, where "Tilkynningar" come from, schema version 5, and the inbox as its own milestone). Sections 1 to 7, 9 and 10 are built in M10; section 8 is M11.
- **COD**: the project owner's decisions of 4 December 2026: the site sends no email, login codes leave the site only in a code file that the school mails out from its own mail system, and schema version 6. It is built in M12.
- **#52**: the pull request of that number by a team member, merged on 2026-10-29 before the spec described it.

Older drafts on the `kari` and `Andri` git branches mentioned the roles "Gestur" and "Áfangastjóri" and some teacher notes. They were used only to prompt interview questions; every decision they touched is listed as INT.

### Business rules
| Rule | Source |
|---|---|
| BR-01 | NOTES (10 digits; kennitölur stored as strings); INT (hyphen allowed) |
| BR-02 | REQ FR-01 (kennitala login), FR-02 (Kennarakóði); INT (one form; teachers use kennitala + code); IMP (everyone lands on the front page) |
| BR-03 | NOTES ("Kerfi kíkir hvort hann sé nemandi"); REQ FR-04/FR-07 (open, resolved in INT) |
| BR-04 | REQ FR-04 (open, resolved in INT: generic message) |
| BR-05 | INT |
| BR-06 | REQ FR-07 (open, resolved in INT); NOTES ("Verification code frá", clarified in INT); INT (6 digits); COD (never starts with 0) |
| BR-07 | Removed on 4 December 2026 (COD; BR-74, BR-75). It was: INT; AUD A-06 (a student with a code email waiting is left out) |
| BR-08 | Removed on 4 December 2026 (COD; BR-74, BR-76). It was: INT; AUD A-06 (one code email waiting at a time) |
| BR-09 | INT |
| BR-10 | REQ FR-02; INT; COD (no code until the next code file) |
| BR-11 | INT; AUD A-09 (moving a deactivated teacher's events); COD (no new code from "Viðburðastjórar"; BR-76 replaces it) |
| BR-12 | INT (confirmation round) |
| BR-13 | INT (confirmation round) |
| BR-14 | NOTES (CSV of kennitölur from Berglind); INT (columns and format) |
| BR-15 | NOTES ("Skjalið eyðir síðan út eftir að setja inn") |
| BR-16 | INT (confirmation round) |
| BR-17 | INT; WIR (a removed course gives its points back: open question 14); AUD A-13 (cleared choices in the message) |
| BR-18 | NOTES (braut information for filtering, "ef hægt"); INT (derived from the CSV) |
| BR-19 | REQ NFR-01 (open, resolved in INT: reversible encryption) |
| BR-20 | REQ FR-05 (title, host, braut, description, maximum, fee, image); INT (date, times, location, several brautir, flag, bilingual text, co-teachers); RED (the short description; the flag removed) |
| BR-21 | INT |
| BR-22 | REQ user story (see how my event appears to students); INT (drafts, preview, publish) |
| BR-23 | REQ FR-06; NOTES ("Heimasíðu sem sýnir öll atburðin"); INT (public viewing; names hidden); WIR ("Hópur", for the event's managers only) |
| BR-24 | INT; RED (a chosen braut restricts the event; everyone still sees it: decided 30 November 2026) |
| BR-25 | REQ FR-03; NOTES (button to filter by braut) |
| BR-26 | REQ FR-05 (Þátttökugjald); INT (display only; 0 = free; whole ISK) |
| BR-27 | REQ FR-05 (Mynd); INT (optional, ≤ 2 MB, file types); WIR (up to 5 images, stepped through with arrows); RED (the arrows go round the way they point) |
| BR-28 | INT; IMP (the limit on one day; that a move is not checked against it is open question 23); COD (a change sends nothing) |
| BR-29 | INT; AUD A-13 (deleting twice counts as done); COD (deleting sends nothing) |
| BR-30 | NOTES ("Fyrir sér-atburður / ferða atburður"); INT (no special rules) |
| BR-71 | AUD A-02 (image metadata); decided 24 November 2026 |
| BR-72 | AUD A-09 (moving an event to another manager); decided 24 November 2026; RED (moved from the edit page to the management page) |
| BR-73 | RED ("Tilkynningar"); decided 30 November 2026 (built from "Senda póst", BR-50); COD (messages are posted, not emailed) |
| BR-74 | COD (the site sends no email) |
| BR-75 | COD (the code file) |
| BR-76 | COD (invalidating one user's code) |
| BR-31 | INT; EMAIL (one sign-up period for all events) |
| BR-32 | REQ FR-08 (only while places remain); INT (window, braut rule, 4 sign-ups, no overlaps); IMP (the limit on one day) |
| BR-33 | INT (overlaps banned; standard definition of overlapping time ranges) |
| BR-34 | INT |
| BR-35 | REQ FR-08, NFR-04 |
| BR-36 | REQ FR-08 (cancel on change of mind); INT (only while the window is open) |
| BR-37 | REQ FR-09, user stories (add or remove students); INT (name search, which limits apply); IMP (the limit on one day); AUD A-04 (the email to an added student) and A-11 (the email for namesakes only); decided 24 November 2026; COD (no email to an added student, reversing A-04) |
| BR-38 | REQ FR-10, user story (record attendance on the day); INT (checklist, saved immediately); WIR (nobody marks their own: open question 21); AUD A-10 (a stuck save, a lost login) |
| BR-39 | INT |
| BR-40 | EMAIL ("Hver mæting á viðburð gildir sem 4 stig í einum áfanga") |
| BR-41 | INT (own courses from the CSV; chosen after attendance is marked); WIR (chosen on the "Fjarvistastig" page) |
| BR-42 | EMAIL (at most 4 points per course) |
| BR-43 | EMAIL (up to 4 courses, 16 points); INT (at most 4 sign-ups) |
| BR-44 | INT |
| BR-45 | INT |
| BR-46 | INT |
| BR-47 | INT; IMP (the limit on one day) |
| BR-48 | INT; AUD A-04 (the `merkt_af` column); decided 24 November 2026 |
| BR-49 | INT (confirmation round) |
| BR-50 | REQ user story (email everyone signed up for my event); INT (copy list and send from site; Reply-To in confirmation round); AUD A-05 (one message per 5 minutes); RED (messages kept as "Tilkynningar", BR-73); COD (posted only, no email; allowed with nobody signed up) |
| BR-51 | REQ user story (overview of everyone signed up); INT (printable list) |
| BR-52 | Removed on 4 December 2026 (COD; BR-74). It was: INT |
| BR-53 | Removed on 4 December 2026 (COD; BR-74). It was: INT; AUD A-05 (send order by priority) |
| BR-54 | INT |
| BR-55 | INT; the project owner's decisions of 17 and 20 November 2026 (open questions 22 and 24); RED (the purge deletes the kept messages, BR-73); COD (no queued emails to delete) |
| BR-56 | INT; #52 (the event-manager role); COD (the code file and invalidated codes, open question 29) |
| BR-57 | INT; AUD A-03 (no cookie for a guest, BR-70); COD ("Fá nýjan kóða" removed) |
| BR-58 | INT; AUD A-01 (a privacy notice replaces "no privacy page"); decided 24 November 2026; RED (the contact address moved to the footer); COD (how the code reaches the person) |
| BR-59 | INT (bilingual from the start, changed during the interview) |
| BR-60 | INT |
| BR-61 | INT; EMAIL (the school uses "viðburður") |
| BR-62 | DES (light and dark mode, theme switch) |
| BR-63 | DES (search, "Leita" and "Sía"); IMP ("Raða", every filter and order); BR-25 (the braut filter, kept inside "Sía"); AUD A-13 (no days set); RED (the list follows the search field) |
| BR-64 | DES ("Þínir atburðir" / "Aðrir atburðir", written "viðburðir" per BR-61); IMP (the counter, and one place for a student's events) |
| BR-65 | IMP |
| BR-66 | IMP |
| BR-67 | #52; WIR (taken away only from a student: open question 21); AUD A-09 (co-teacher links removed); decided 24 November 2026 |
| BR-68 | WIR; BR-23 and §9 (what a student may see of other students) |
| BR-69 | WIR; EMAIL (4 points per attendance, in one course, at most 4 per course) |
| BR-70 | AUD A-03 (no session for a guest); decided 24 November 2026; COD (only the login page starts a session) |

### Non-functional requirements and stack
| Item | Source | Where |
|---|---|---|
| NFR-01 (kennitala protection) | REQ, resolved in INT | §8, §9 |
| NFR-02 (responsive) | REQ | §11 |
| NFR-03 (Chrome, Firefox, Safari) | REQ | §11 |
| The logo, red and white, the header and mobile menu, the card grid, the Upplýsingar page | DES | §6, §11, M5b |
| The header corners and larger logo, the fb.is-style footer, the card's date and time lines, the day ranges, the dialog's size and zoom, the pages rebuilt in M10 | RED | §6, §11, M10 |
| NFR-04 (1,000 concurrent users) | REQ; INT (load test) | §10, M8 |
| Audit fixes: log content, `127.0.0.1` listening, CSV checks, the held import, startup jobs, CI | AUD A-05, A-07, A-08, A-12, A-13, A-14 | §8, §9, §10, M9 |
| No email from the site, no mail package, the code file, codes that never start with 0, schema version 6 | COD | §7, §8, §9, §10, M12 |
| Stack: Node.js, EJS, SCSS, SQLite, JavaScript | REQ ("Tæki") | §10 |
| Express 5, express-session, better-sqlite3, Node 24 LTS, school server, saeludagar.is, daily backups kept 7 days, WCAG AA, school branding, timeline (1 February 2027 / March 2027), MVP, Should, Could, Later and Out of scope lists | INT | §10–§13 |
