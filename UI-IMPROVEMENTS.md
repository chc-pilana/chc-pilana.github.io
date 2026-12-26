# CHC Pilana UI and user-flow improvements

Original review: 25 December 2026, covering desktop overview, logs, photo details, employees, help and both themes. Implementation updated on 26 December 2026.

## 1. Attendance action and state — implemented

- The available Start or End action receives the primary treatment. The unavailable action is disabled, dimmed and outlined with a dashed border.
- The shift state explains why another shift cannot start and includes the start date and time in IST.
- Both actions stay disabled when attendance records have not loaded successfully.

## 2. Today's attendance and daily hours — implemented

- Overview and logs both identify shifts overlapping the selected IST date, including overnight shifts.
- Supporting copy distinguishes daily hours from shift duration. The table also displays the checkout date for an overnight shift.
- Employee **Hours worked today** and the administrator breakdown share the same IST day-clipping calculation. An open shift begun yesterday no longer adds yesterday's time to today's employee total.
- Automated cases cover same-day, completed overnight and open overnight shifts, multiple shifts, exact midnight, the first minute after midnight and historical day caps.

## 3. Photo details — implemented

- Both photos have fixed frames: 200 px on desktop and 180 px on narrow screens. Image size and loading/error feedback cannot resize the frame.
- Loading feedback remains until the image's load event, rather than disappearing when its URL becomes available. Check-in and checkout load independently.
- An open shift explains that its checkout photo will appear later. A completed action with no photo explains that no photo was recorded.
- Request and image failures show a labelled retry action. Retry evicts only that photo's cached image before requesting it again. Existing private storage and session cache clearing are preserved.
- Synthetic component tests cover delayed resolution, image load, request rejection, image failure, successful retry and missing photos.

## 4. Contrast and hierarchy — implemented; visual audit pending

- The temporary-password warning has its own dark palette and link colour. Statuses retain visible text labels as well as colour.
- Inputs and secondary controls have stronger boundaries. Focus outlines use theme-specific colours; the attendance hero uses a white outline.
- Automated checks calculate WCAG contrast from the source CSS. These are selected colour-pair checks, not a complete rendered accessibility audit.

| Colour pair | Light contrast | Dark contrast | Required |
| --- | --- | --- | --- |
| Warning text | 6.91:1 | 8.68:1 | 4.5:1 |
| Warning link | 8.05:1 | 7.63:1 | 4.5:1 |
| Secondary text on panel | 5.31:1 | 7.67:1 | 4.5:1 |
| Completed status | 5.14:1 | 8.66:1 | 4.5:1 |
| On-duty status | 5.74:1 | 8.68:1 | 4.5:1 |
| Inactive status | 4.56:1 | 7.21:1 | 4.5:1 |
| Control boundary on panel | 3.37:1 | 4.54:1 | 3:1 |
| Focus outline on panel | 5.70:1 | 8.61:1 | 3:1 |

Primary action text is 5.70:1 in both themes. Disabled controls are excluded from these thresholds.

## 5. Employee actions — implemented

- Reset and access actions are separated buttons with at least 44 px height. Deactivation has a distinct destructive outline and confirmation button.
- Access confirmations identify the employee by name and number and explain access/history consequences. Reset confirmation explains that the current password stops working.
- Add employee explains automatic ID assignment and the following login/password step. Invalid fields receive specific associated guidance and focus moves to the first invalid field. English storage and the Hindi preview remain intact.
- Opening or cancelling reset/deactivation is covered by synthetic tests that assert no account mutation occurs.
- Fixed the password-change callback so a successful change clears the temporary-password warning without a missing-function error.

## 6. Verification

Completed with Node.js 22:

- `npm install` and `npm run build`.
- `npm test`: 2 IST calculation tests, 17 source-CSS contrast checks and 6 UI component tests, all using synthetic data. UI tests run in demo mode without hosted API calls.
- Component checks include dialog focus restoration/body scroll cleanup, missing/error photo states, employee validation/confirmation and Hindi photo guidance. Native dialog methods are shimmed in JSDOM; this does not verify browser focus trapping or layout.
- Tables can receive keyboard focus for horizontal scrolling. Main buttons, icon controls and employee actions have larger targets. Camera/location help explains browser permissions and missing-location review.
- GitHub Pages CI runs the tests before building.

Still pending because this session's browser and native UI tools were unavailable:

- [ ] Inspect at 320, 375, 768 and 1440 px in both languages/themes; check wrapping, horizontal table scrolling and actual touch-target sizes.
- [ ] Verify Tab/Shift+Tab trapping, Escape, focus visibility and focus return in a real browser, including chained employee dialogs and busy states.
- [ ] Throttle image loading in a real browser and confirm the close button/frame position stays stable through loading, success, failure and retry.
- [ ] Check rendered contrast, hover/focus states, Hindi labels and empty/error states across all pages.
- [ ] On a phone over HTTPS, check camera denial/retry and location denial/unavailability guidance using test accounts only.

No real attendance, employee accounts, database migrations or storage policies were changed during verification. Keep the remaining checks on synthetic data and preserve private photos, fresh captures, server timestamps, retry-safe writes, overnight handling and IST boundaries.
