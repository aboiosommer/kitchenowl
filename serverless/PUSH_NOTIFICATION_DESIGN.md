# Push notification design

Prefer standards-based Web Push with VAPID for an approved, isolated pilot. WebKit documents Home Screen Web Push starting in iOS/iPadOS 16.4 and a permission request initiated by a deliberate user action. FCM is a no-cost alternative on Spark. An FCM sender still needs a trusted server and project-authorized FCM credentials. The direct approach keeps a VAPID key independent of Firebase IAM. The unresolved dependency for both designs is a narrow, authoritative dispatch projection with immediate membership recheck. [WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) · [Firebase pricing](https://firebase.google.com/pricing) · [FCM trusted sender](https://firebase.google.com/docs/cloud-messaging/server-environment)

The isolated prototype accepts a committed-event reference and derives candidates from a trusted source interface. It rechecks eligibility immediately before mock transport, suppresses muted/self events, defers within quiet hours, expires stale jobs, claims per event and device generation and revokes terminally invalid subscriptions. It stops retrying if the transport outcome is ambiguous. The worker fixture displays generic Arabic copy and opens only its own scope. Active production service workers have no push handler from this prototype.

A future sender must use temporary, independently scoped authority to read a dedicated projection and membership result. Application operators approve provider, privacy, geography, retention, credentials and actual Free-plan account state first. Persist encrypted device subscriptions only in the approved store, bind ownership to verified Auth plus an endpoint ownership challenge, and validate HTTPS destinations against supported providers at registration and egress. Use one durable atomic delivery ledger, with D1 only if that is the approved store. Scheduled alerts and payload metadata remain disabled. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)

| Acceptance layer | Evidence to collect |
| --- | --- |
| Provider | Accepted/rejected receipt and retry timing with synthetic endpoints. |
| Worker | Chromium DevTools injected a synthetic push after the app tab closed. The isolated registered worker created one generic notification, including on redelivery of the same tag. Subscription renewal and badge reconciliation remain open. |
| OS | Actual closed-app lock-screen alert on physical iPhone, Android Chrome and supported desktop environments. |

Permission UI, device registration and renewal, VAPID encryption, live sender and durable adapters, authoritative reminders, authenticated content deep links and physical-device validation remain pending. The current in-app center remains available regardless of push eligibility.

Run the isolated browser receipt check with `node prototype/push/browser-probe.mjs`. A separate inspector verifies the browser registration only. Live provider acceptance and physical-device OS display require their own pilot. [DevTools ServiceWorker protocol](https://chromedevtools.github.io/devtools-protocol/tot/ServiceWorker/)

## Controlled rollout prototype

The isolated Node prototype adds a SQLite delivery claim ledger, session-bound enrollment with short-lived one-time proof, renewal and sign-out revocation, and an explicit provider-origin allowlist. The scheduler accepts only a constrained due-item projection and creates stable reminder IDs. The resolver returns a same-origin query only for the assigned authenticated current member. The device and projection adapters are synthetic fixtures. A local SQLite ledger proves atomic restart behavior before implementing an approved deployment store.

The pinned isolated Web Push test generates ephemeral keys, independently verifies the ES256 VAPID authorization audience and decrypts the AES-128-GCM payload. Run `npm ci --prefix prototype/push/crypto --ignore-scripts --no-fund` then `node --test prototype/push/*.test.mjs prototype/push/crypto/offline-crypto.test.mjs`. No transport runs in this test. The provider must still enforce narrowly scoped production projection access. Real enrollment and delivery need durable encrypted subscription custody, an authorized frontend and a separate physical pilot. [Web Push library](https://github.com/web-push-libs/web-push)
