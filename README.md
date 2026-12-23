# CHC Pilana Staff Attendance

CHC Pilana Staff Attendance is a portal for recording and reviewing shifts at the Community Health Centre.

Employees and administrators can use the portal in English or Hindi.

Employees sign in with their staff ID and password. At the hospital gate, they choose **Start shift** or **End shift**, take a photo, and confirm the entry. They can review their recorded shifts and hours in **Attendance logs**.

Provisioned starter passwords use the format `FirstName@12345`. Replace existing linked accounts with simple starters by running `npm run staff:passwords:simplify` in the original Windows account; the command prompts for hosted Supabase credentials and does not persist them.

Administrators can view daily attendance, see who is on duty or has checked out, review shift photos, export attendance records, and manage employee access.

The portal displays times in India Standard Time. An overnight shift stays open until the employee checks out.
