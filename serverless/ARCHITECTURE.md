# MANZIL V2.4 architecture

```mermaid
flowchart LR
    PWA[Arabic RTL PWA] --> AUTH[Firebase Auth]
    PWA --> F[Firestore with tenant Rules]
    F --> R[Household authority]
    F --> S[Shopping, immutable revisions and profiles]
    F --> N[Private notification state]
    F --> E[Receipts, exact product prices and budgets]
    H[Firebase Hosting] --> PWA
    D[Synthetic committed activity] -.-> M[Isolated push prototype]
    M -.-> L[Mock delivery ledger and transport]
```

Production runs the household allowlist, private profiles, quick-add and in-app notifications. The development branch integrates tenant Rules and selection, barcode workflows, exact-package preferences, manual receipts and private spending. Service-worker updates remain content-addressed. The static public cache is separate from Firestore memory state, which is recreated on a household route change. Render authorization begins with a server-backed household snapshot.

The cloud control plane owns tenant creation and migration. Firebase Auth account verification establishes identity. Firestore Rules assign each role per household and validate revision or receipt evidence within the same tenant. The push prototype is outside the Hosting build and has no network adapter.
