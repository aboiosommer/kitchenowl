# MANZIL Serverless prototype
Arabic mobile web client, independent of the existing Flutter/Flask implementation. No Firebase project is provisioned.
Use npm install, then MANZIL_FIREBASE_CONFIG with the actual Firebase web config JSON and npm run build. Never provide admin credentials to the web build. Deploy only after rules, two approved UID documents, and authentication have been configured. Do not enable billing for the free prototype. Email/password login is a prototype choice, not MFA. Auth accounts alone do not grant household access.
Persistent cache requires a trusted personal device. Transactions require online access; offline read cache is not offline editing. Completed catalog items currently require undo to return to the active list; repeated purchases with immutable history need a separate implementation before production.
Original catalog and code remain under the upstream AGPL license.
