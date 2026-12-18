# iPhone authentication acceptance

Remember me uses Firebase IndexedDB persistence when the browser can commit a first-party IndexedDB transaction. Otherwise the application uses Firebase local persistence. Ordinary sign-in stays session-scoped. Explicit sign-out clears the Firebase session. The application never copies credentials to application-managed storage. A shell update defers its automatic reload while an authentication request is pending.

On a physical iPhone, open MANZIL from the installed Home Screen icon. Sign in there with Remember me selected. Return to the Home Screen, dismiss MANZIL from the app switcher, and reopen it from the same icon. Confirm the household appears. Then explicitly sign out, dismiss and reopen. Confirm the login form appears. Repeat in a fresh browser tab with Remember me unselected to verify a separate tab starts signed out. Safari and a Home Screen app can have separate website data. Use the same installed icon for the relaunch check. Keep passwords and codes private.

Check native Passwords autofill in Safari and the Home Screen app in light and dark mode. The email and password input text should retain readable foreground and a theme surface. Use English on the Arabic entry form and العربية on the English form to verify the alternate switch.

The browser harness can round-trip IndexedDB into a new context and check session or explicit sign-out separately. Physical device persistence and the operating-system password UI are separate acceptance checks. The rollback anchor is Hosting release 1797576451031000. Keep the production Rules, roster and account configuration during Hosting rollback.
