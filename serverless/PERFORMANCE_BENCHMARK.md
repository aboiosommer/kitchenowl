# MANZIL V2.5 performance benchmark

The retired Noto Sans Arabic WOFF2 was 165,960 bytes. The four Tajawal WOFF2 subsets total 38,208 bytes, a 127,752-byte (77.0%) reduction in raw font assets. Early offline cache warming uses two weights for Arabic and Latin. The earlier font excluded Latin and relied on device fonts. These byte totals are asset size comparisons and do not measure browser download timing. [Google Fonts Tajawal](https://fonts.google.com/specimen/Tajawal)

The existing catalog assets and quick-add code remain the same in the typography increment. Compare p50, p95 and p99 for interaction feedback, server-confirmed visibility, search and first catalog render, using fixed synthetic fixtures. Measure transferred bytes separately for initial catalog load and scroll. Label browser-engine tests, local transport and physical or production measurements. [V2.4 reference](V24_TENANT_ACTIVATION.md)
