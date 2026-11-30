# Website Redesign & Feature Update — Full Development Specification

## Overall Instructions

Update the existing website according to the requirements below.

Before making changes:
- Review the existing project structure, components, design system, database, integrations, and current functionality.
- Reuse the existing architecture and components wherever possible.
- Preserve all existing functionality unless a requirement explicitly asks for it to be changed or removed.
- Do not introduce unnecessary duplicate components or features.
- Ensure all new and updated features work with real application data. Do not use placeholder or mock functionality in the finished implementation.
- Maintain a consistent, modern, clean, and professional design throughout the website.
- Make all pages responsive and ensure they work properly on desktop, tablet, and mobile.
- Keep the website's existing language and branding. All specified Icelandic labels must be displayed exactly as written.
- Use smooth, subtle animations where requested. Respect reduced-motion accessibility preferences.

---

# 1. Header

### Layout and positioning
- Move the header controls — **Innskráning, Language, and Theme** — further towards the top-right corner.
- Give the controls consistent spacing and sufficient padding from the right edge of the screen.
- Increase the logo size.
- Move the logo closer to the top-left corner, while keeping appropriate padding from the edges.
- Maintain a balanced and clean header layout.

### Inbox button
- Add a new **Innhólf** button in the header, positioned between **Innskráning** and **Language**.
- Clicking this button should navigate to the new Tölvupóstur page described in Section 8.
- The button should match the style and behaviour of the other header controls.
- Only users with the appropriate permissions should be able to access the administrative inbox.

---

# 2. Footer

- Redesign the website footer to match the footer design and layout used on https://www.fb.is/.
- Use the reference website as inspiration for the footer's structure, spacing, alignment, and visual styling.
- Adapt the footer to the existing website's branding, colours, content, and navigation.
- Ensure the footer is responsive and looks good on all screen sizes.

---

# 3. Homepage

### 3.1 Event cards

**Date and time**
- Separate the event date and time inside each event card.
- Display the date on its own line.
- Display the time directly underneath the date, with clear visual separation.
- Display the location underneath the time.
- Remove the comma currently separating the date and time.
- Remove the text `kl.` before the time.

**Short and detailed descriptions**
- When creating a new event, rename the existing **Lýsing** field to **Nánari lýsing**.
- Add a new field called **Stutt lýsing**.
- The **Stutt lýsing** field should be used as the description displayed on the event cards on the homepage.
- The **Nánari lýsing** field should contain the full event description and be displayed on the event's detailed information page.
- Save both descriptions independently and ensure they are correctly loaded when editing an existing event.

### 3.2 Event manager controls
- For events managed by the currently logged-in user, add an **Umsjón** button next to the existing **Forskoða** button.
- Clicking **Umsjón** should perform exactly the same navigation/action as clicking the event name under **Viðburðir sem þú sérð um**.
- Ensure the button is only shown to users who have permission to manage the event.

### 3.3 Sæludagar date formatting
- When multiple dates are selected for Sæludagar, display consecutive dates as a date range.
- For example: `Sæludagar: 10. maí - 12. maí`.
- When the selected dates are not consecutive, display them separately with commas, as the website currently does.
- Sort the dates chronologically before displaying them.
- Ensure the correct dates are displayed consistently throughout the website.

### 3.4 Live event search
- Update the event search field so that results filter automatically while the user types.
- The **Leita** button should remain available as a fallback, but it should no longer be necessary for the search to update.
- Searching should feel immediate and responsive.
- Avoid unnecessary repeated requests or performance issues while typing.

### 3.5 Homepage spacing
- Increase the vertical spacing and margins between homepage sections.
- The current sections feel too cramped together.
- Improve the visual hierarchy so that each section is clearly separated without making the page unnecessarily long.

---

# 4. + Nýr Viðburður Modal

### 4.1 Modal size and layout
- Increase the overall size of the event creation modal slightly.
- Give the **Myndir fyrir viðburð** section more horizontal space so that the image area is wider and easier to use.
- Keep the form layout balanced and comfortable to work with.

### 4.2 Opening and closing animations
- Add a smooth zoom/expansion animation when the user clicks **+ Nýr viðburður**.
- The modal should expand into view with a subtle zoom transition.
- When the user clicks **Hætta við**, the modal should smoothly zoom back out and close.
- Keep the animation fast and polished rather than distracting.

### 4.3 Þátttökugjald
- Move the text `0 þýðir ókeypis` into the participation fee input as its placeholder.
- Do not display it as separate helper text outside the input.

### 4.4 Brautir and event access restrictions
- Change the behaviour of the **Brautir** selection.
- When a track is selected, the event should automatically become exclusive to students belonging to the selected track or tracks.
- Only eligible students should be able to access and register for that event.
- Remove the separate **Aðeins fyrir nemendur brautar** option, since selecting a track should automatically apply the restriction.
- Apply the restriction consistently in event listings, event details, and registration functionality.
- Ensure that students who are not eligible cannot register for restricted events, even if they attempt to access the event directly.

---

# 5. Nánar — Event Information Page

### 5.1 Event information layout
- Redesign the event details page to make it cleaner and easier to read.
- The information fields currently displayed at the top of the page should be moved into the event's **Lýsing** section.
- This includes:
  - Hvenær
  - Hvar
  - Mótshaldari/Veitandi
  - Þátttökugjald
  - Skráðir
- Present this information neatly within the description area rather than having it disconnected at the top of the page.

### 5.2 Image gallery
- Fix the image gallery's directional navigation.
- The gallery should always move in the same direction as the user's input.
- When the user reaches the last image and presses the right arrow, the next image should be the first image.
- This transition must continue moving to the right, not reverse direction or animate backwards.
- Apply the same circular behaviour when navigating left from the first image to the last image.
- Ensure the animation is smooth and consistent.

### 5.3 Event manager preview
- Remove the event card preview from the detailed event information page when viewed by an event manager.
- Event managers should not see the card preview while managing or viewing the detailed information page.

### 5.4 Tilkynningar
- Restore the missing **Tilkynningar** section.
- Display the announcement section directly below the event description.
- Students who have registered for the event should be able to see the relevant announcements.
- Ensure announcements are associated with the correct event and are visible to the appropriate registered students.
- Keep the announcement section clean and easy to read.

### 5.5 Back button
- Move the back button to the top-left corner of the page.
- Rename **Allir viðburðir** to **Til baka**.
- Keep its existing back-navigation functionality.

---

# 6. Upplýsingar — Information Page

Redesign the information page to be more compact, structured, and easier to navigate.

### 6.1 Remove existing elements
- Remove the **Spurningar** section from its current location.
- Remove the **Skoða viðburði** button from the Upplýsingar page.
- Remove any unnecessary content that makes the page feel crowded.

### 6.2 New page layout

Use a clean two-column layout, with each column occupying approximately 50% of the available content width.

**Left column — approximately 50% of the page**

Divide this column into two sections:

**Upplýsingar — approximately 30% of the left column**
- Add a heading called **Upplýsingar**.
- Place a short general description underneath the heading.

**Dagsetningar — approximately 70% of the left column**
- Add a separate section called **Dagsetningar**.
- Display:
  - Sæludagar dates.
  - Registration opening date.
  - Registration closing date.
  - Course selection deadline.

**Right column — approximately 50% of the page**
- Display the frequently asked questions in an interactive accordion layout.
- Each question should be clickable.
- Display a **+** icon when the question is collapsed.
- When clicked, expand the question to reveal its answer and change the icon to **−**.
- When clicked again, collapse the answer and return the icon to **+**.
- Keep the collapsed questions compact, displaying only the question text on a single line where possible.
- Do not display all answers by default.
- Allow users to expand the questions they need without leaving the page.

### 6.3 Frequently asked questions and answers

Use the following questions and answers exactly:

**1. Hvernig skrái ég mig inn á vefinn?**

Þú færð 6 stafa innskráningarkóða í tölvupóstinn þinn. Til að skrá þig inn notarðu kennitöluna þína og kóðann. Ef þú týnir kóðanum eða hann rennur út geturðu óskað eftir nýjum kóða á innskráningarsíðunni.

**2. Hvernig skrái ég mig á viðburði?**

Á meðan skráning er opin geturðu skráð þig á allt að 4 viðburði. Þú getur þó aðeins skráð þig á 2 viðburði sama dag. Skráningar mega ekki skarast í tíma og sumir viðburðir eru eingöngu í boði fyrir nemendur á ákveðnum brautum.

**3. Get ég afskráð mig af viðburði?**

Já, þú getur afskráð þig af viðburði á meðan skráning er opin. Þegar þú afskráir þig losnar plássið strax og öðrum nemendum gefst kostur á að skrá sig.

**4. Hvernig er mæting skráð?**

Þegar þú mætir á viðburð skráir viðburðastjóri mætinguna þína. Eftir að mæting hefur verið skráð geturðu farið á síðuna „Fjarvistastig“ og valið þann áfanga sem þú vilt nýta mætinguna fyrir.

**5. Hversu mörg fjarvistastig get ég fengið dregin frá?**

Hver mæting á viðburð gefur þér 4 fjarvistastig til frádráttar í einum áfanga. Þú getur fengið að hámarki 4 fjarvistastig dregin frá í hverjum áfanga og nýtt mætingar í allt að 4 áföngum. Það þýðir að þú getur nýtt samtals 16 fjarvistastig.

**6. Get ég breytt því hvaða áfanga ég nýti mætinguna í?**

Já, þú getur breytt vali þínu á síðunni „Fjarvistastig“ fram að þeim fresti sem gefinn er upp á vefnum. Þegar fresturinn rennur út lokast fyrir breytingar.

**7. Eru fjarvistastigin færð sjálfkrafa inn í Innu?**

Nei, vefurinn heldur ekki utan um fjarvistastigin í Innu. Eftir að fresturinn rennur út sér skrifstofa skólans um að færa frádráttinn inn í Innu.

---

# 7. Stjórnendasvæði — Administration Page

### 7.1 Remove duplicated information
- Remove **Dagsetningar og frestir** from the Stjórnendasvæði page.
- This information is already displayed on the Upplýsingar page and should not be duplicated.

### 7.2 Replace Tölvupóstur section
- Remove the existing **Tölvupóstur** section from the Stjórnendasvæði page.
- Replace it with an **Innhólf** section or shortcut.
- The new Inbox button in the main header should navigate to the separate Tölvupóstur page described in Section 8.

### 7.3 Bento Grid redesign
- Redesign the Stjórnendasvæði page using a modern **Bento Grid** layout.
- Convert all existing **Stjórnun** bullet-point links into individual grid cards.
- Each card should represent a specific management function.
- Cards should have clear titles, appropriate icons, and short descriptions where useful.
- Maintain a consistent grid with good spacing, alignment, and visual hierarchy.
- Each card must retain the functionality and destination of its original management link.
- Make the grid responsive and ensure it rearranges cleanly on smaller screens.

---

# 8. Tölvupóstur — New School Email Inbox Page

Create a completely new Tölvupóstur page connected to the school's actual email account.

**Important:** This must be a real email inbox, not an internal website messaging system and not a static demonstration. The page must retrieve and display actual emails from the school's email provider.

### 8.1 Email integration
- First, inspect the existing project and identify whether the school already uses Google Workspace, Microsoft 365, or another email provider.
- Connect the page to the appropriate existing school email account.
- Use the school's actual email account and real mailbox data.
- Use a secure, supported authentication method, preferably OAuth where available.
- Never hardcode email account passwords, expose credentials in frontend code, or store credentials insecurely.
- Keep email access restricted to authorized users.
- Do not invent an email address. Use the existing configured school account or request the required administrator configuration if it has not yet been provided.
- Do not create mock emails or placeholder mailbox data as a substitute for the real integration.
- If access to the email provider requires additional administrator authorization or credentials, identify the exact integration requirements rather than pretending the connection is working.

### 8.2 Overall layout

Use three main panels:

**Panel 1 — Left side: Navigation**
- Position this panel on the left.
- Use it to navigate between email folders and categories.
- Include options such as:
  - Inbox
  - Unread
  - Sent
  - Drafts
  - Other relevant folders supported by the connected email provider.
- Clearly highlight the currently selected category.
- Display unread email counts where supported.

**Panel 2 — Right side: Email list**
- Position this panel to the right of the navigation panel.
- Display all actual emails belonging to the currently selected category.
- For example, when **Inbox** is selected, show the emails in the school's inbox.
- Display useful information for each email, such as sender, subject, date, preview, and read/unread status.
- Clicking an email should select it and display its full contents in the bottom panel.
- Support pagination or incremental loading so that large mailboxes do not negatively affect performance.

**Panel 3 — Bottom: Email content**
- Position this panel underneath both the navigation and email list panels.
- Extend it across the full available width of the page.
- Display the complete contents of the currently selected email.
- Include the sender, recipient, subject, date, and full message text.
- Display HTML email content safely and prevent potentially unsafe embedded content from executing.
- Make long emails readable through appropriate scrolling and spacing.
- Handle attachments safely where supported by the connected provider.

### 8.3 Behaviour
- Selecting a category in the left panel updates the email list.
- Selecting an email in the right panel loads its content in the bottom panel.
- Read/unread states should be displayed clearly.
- Opening an email should update its read status in the connected mailbox, where supported.
- Ensure the email list and selected email update correctly when the user changes categories.
- Reflect relevant mailbox changes when emails arrive or their statuses change.
- Add appropriate loading, empty, and error states.
- Provide clear feedback when the email provider cannot be reached or authentication expires.
- Maintain synchronization with the actual mailbox rather than keeping a disconnected local copy.

### 8.4 Responsive layout
- Keep the three-panel layout on larger screens.
- On smaller screens, rearrange the panels into a practical vertical or navigable layout without losing functionality.

---

# 9. Umsjón Viðburðar — Event Management Page

Redesign the event management page to make it cleaner, more organized, and easier to use.

### 9.1 Event information section
- Place the top section containing information about the event inside a clearly defined box/card.
- Improve the spacing, alignment, and visual hierarchy of the event information.
- Make important event details easy to find.

### 9.2 Edit event functionality
- When the manager clicks **Breyta**, reopen the existing **Viðburður** modal.
- Pre-fill every relevant field with the current information belonging to that event.
- This includes the event name, short and detailed descriptions, dates, times, location, participation fee, selected tracks, images, and all other editable event fields.
- The modal should function as an editing form rather than a blank event creation form.
- Allow the manager to make changes and save them using **Vista**.
- After saving successfully, close the modal and return the manager to the same **Umsjón Viðburðar** page.
- Refresh the displayed event information so that the updated data is visible immediately.
- Do not create a duplicate event when saving edits.

### 9.3 Attendance and event management pages
- Rename the **Mætingarlisti** button to **Skrá Mætingu**.
- Improve the design and usability of the following pages:
  - Mætingarlisti / Skrá Mætingu
  - Senda Póst
  - Prenta Lista
  - Netföng
- Ensure all these pages have a consistent visual design.
- Improve spacing, typography, alignment, buttons, tables, and general readability.
- Make the pages feel like part of the same redesigned website.
- Preserve their existing functionality and ensure all actions continue to work correctly.

---

# 10. Final Quality Checks and Acceptance Criteria

Before considering the work complete, verify the following:

### Design
- All pages use a consistent design language.
- The header and footer are consistent across the website.
- The homepage has improved spacing.
- The information page uses the specified two-column 50/50 layout, with the left column divided into Upplýsingar (30%) and Dagsetningar (70%).
- The FAQ accordion appears in the right column.
- The administration page uses a responsive Bento Grid.
- The inbox uses the requested three-panel layout and connects to the real school mailbox.
- Event creation, event details, and event management pages have a clean and consistent appearance.

### Functionality
- Live search works while typing.
- Short and detailed descriptions are saved and displayed in the correct places.
- Event date formatting works for consecutive and non-consecutive dates.
- Selecting a track correctly restricts event access and registration.
- The event manager's Umsjón button navigates correctly.
- Event editing loads existing event data and saves changes without creating duplicates.
- The image gallery loops in the correct direction.
- Tilkynningar appear below the event description for registered students.
- The FAQ accordion expands and collapses correctly.
- The new Inbox page correctly retrieves and displays real school emails, folders, and email contents.
- Read/unread status reflects the actual mailbox.
- Email permissions and authentication are secure.
- Existing attendance, email, printing, and event management functionality remains operational.

### Technical quality
- No existing data should be lost.
- No duplicate events, incorrect registrations, or broken navigation should be introduced.
- User permissions and access restrictions must be enforced, including on the backend where applicable.
- All forms should have appropriate validation and error handling.
- Loading, empty, success, and error states should be handled appropriately.
- Test the new functionality at desktop, tablet, and mobile sizes.
- Check for console errors and broken interactions before completion.
- Verify the real email integration rather than considering a visual inbox mockup a completed feature.

**Important:** Implement the requested changes in the existing application. Do not simply create static visual mockups. All buttons, forms, navigation, permissions, data updates, email integration, and interactions must work as intended.
