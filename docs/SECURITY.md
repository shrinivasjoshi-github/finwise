# Security policy

Finwise stores personal financial data in the user's browser and, optionally, in the user's own Google Drive, so security reports are taken seriously.

## Reporting a problem
Please **do not open a public issue** for security problems. Instead use GitHub's private reporting:
**Security → Report a vulnerability** on this repository.

Include what you found, how to reproduce it, and which version and OS you used. Please don't include real financial data.

## Scope
- Code running from a crafted import file (CSV, Finwise export, Actual export)
- Data being sent anywhere other than the user's own Google Drive
- Finwise reading Google Drive files it did not create (it only asks for the `drive.file` permission)
- Weaknesses in the optional password protection of the Drive copy (PBKDF2-SHA256 + AES-GCM-256, in the browser)
- Bypassing the Content Security Policy of the published app

## Known limits
- There is **no app lock yet**: anyone who can use your computer and browser can open Finwise.
- The copy in the browser is not encrypted. The Google Drive copy is encrypted only if you turn on the Drive password.
- Google Drive access is as safe as your Google account: use a strong password and 2-step verification.
