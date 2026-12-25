# CHC Pilana UI and user-flow improvement backlog

Review of the live desktop UI on 25 December 2026. Recommendations only; no UI changes were made.
Scope: overview, logs, photo details, employees, help and both themes. No shift or employee was submitted. Mobile, keyboard and measured contrast were not audited.

## 1. Attendance action and state
With an open shift, Start looks more prominent than End. Emphasize the available action, clearly disable the other, and show the start date as well as time.

## 2. Clarify today's attendance
The overview includes open shifts begun yesterday despite saying check-ins and check-outs for today. Explain that it includes overlapping shifts, as the logs page does.
Explain daily hours versus total shift duration. Verify same-day, overnight and completed shifts around midnight in IST.

## 3. Stabilize photo details
The placeholder disappeared before the photo rendered; then the modal resized and its close button moved. Reserve a stable frame and retain loading feedback until the image loads.
Distinguish a missing checkout photo from a load failure; provide retry on failure. Test slow network, success and failure. This is separate from caching.

## 4. Contrast and hierarchy
In dark theme the temporary-password banner has a light-blue link on pale cream. Use a darker, theme-appropriate link and measure contrast in both themes.
Check secondary text, controls, focus and status badges against applicable WCAG contrast; do not rely on color alone for meaning.

## 5. Employee actions
Reset password and Deactivate are small adjacent links. Enlarge and separate them; distinguish the destructive action and verify an informative confirmation before committing.
The Add employee dialog asks for name and post in English. Consider explaining the next step for account access and showing clear validation.

## 6. Verification
Test mobile layouts and touch targets, keyboard focus and modal focus return, Hindi and English labels, empty/error states, and camera/location permission guidance.
Use test data; do not change real attendance or accounts during verification. Preserve attendance rules and privacy.