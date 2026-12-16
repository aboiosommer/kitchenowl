# Spark capacity envelope

The table is a scenario model. No production capacity guarantee or provider performance measurement is implied. Baseline assumes two members, 16 shopping changes, a 15-line receipt, two list reloads, two activity pages and configuration changes per household-day. Use 450 Firestore reads including rule dependencies and reconnects, 56 writes, eight live listeners across two sessions, 50 KiB of added document and index storage daily and 23 MB of Hosting transfer monthly per household. Meter the actual observed listeners and quota metrics before increasing the cohort.

Push scenario adds 165 Firestore reads and 45 sends/day per household plus 1,440 global scan calls/day. Model 34 sender invocations per household-day beyond the global scans. The old push forecast assumed a lower baseline, so this integrated estimate is more conservative.

| Households | Base reads/day | Writes/day | Listener envelope | Reads with push/day | Push attempts/day | Sender calls/day | Storage growth MiB/month | Hosting GB/month |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 450 | 56 | 8 | 2055 | 45 | 1474 | 1.5 | 0.023 |
| 5 | 2250 | 280 | 40 | 4515 | 225 | 1610 | 7.3 | 0.115 |
| 10 | 4500 | 560 | 80 | 7590 | 450 | 1780 | 14.6 | 0.230 |
| 25 | 11250 | 1400 | 200 | 16815 | 1125 | 2290 | 36.6 | 0.575 |
| 50 | 22500 | 2800 | 400 | 32190 | 2250 | 3140 | 73.2 | 1.150 |
| 100 | 45000 | 5600 | 800 | 62940 | 4500 | 4840 | 146.5 | 2.300 |

Firestore Spark caps include 50,000 reads/day, 20,000 writes/day and 1 GiB storage for one qualifying database. Hosting includes 10 GB monthly transfer. Cloudflare publishes 100,000 Workers requests/day and up to 10 ms CPU/invocation in the Free pricing table. D1 Free enforces daily 5M rows read and 100k rows written. Worker CPU and real D1 rows remain unmeasured. [Firestore quotas](https://firebase.google.com/docs/firestore/quotas) · [Hosting quotas](https://firebase.google.com/docs/hosting/usage-quotas-pricing) · [Workers](https://developers.cloudflare.com/workers/platform/pricing/) · [D1](https://developers.cloudflare.com/d1/platform/pricing/)

Warn at 60% of any project quota. Pause onboarding at 70%. Drop optional refreshes and defer or expire background work at 80%. Surface the in-app/offline fallback if throttled. Never change plan. The model rules out a 100-household production commitment. A 25-household planning ceiling leaves room for a twofold modeled read burst under the cap even with the optional sender. Start with one authorized household until current telemetry and reconnect load are measured. Runtime thresholds for the external sender are part of the pending adapter and operational rollout.
