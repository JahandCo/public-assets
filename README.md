# Jah and Co — Public Assets (R2 CDN)

Source directory and staging layout for the `public-assets` Cloudflare R2 bucket, served globally at **`https://cdn.jahandco.com`**.

---

## Directory Structure

```text
public-assets-prod/
├── brand/
│   ├── logos/
│   │   ├── lettermarks/                # Default, dark, and favicon JC lettermarks (.svg, .png)
│   │   └── wordmarks/                  # Compact default and dark marks (.svg, .png)
│   └── apps/                           # App-specific brand assets
│       ├── accounts/                   # accounts.jahandco.com (favicons/, icon-accounts.svg)
│       ├── admin/                      # admin.jahandco.com (favicons/, icon-admin.svg)
│       ├── blog/                       # blog.jahandco.com (favicons/, icon-blog.svg)
│       ├── developer/                  # developer.jahandco.com (favicons/, icon-dev.svg)
│       ├── home/                       # jahandco.com (favicons/, icon-home.svg)
│       ├── play/                       # play.jahandco.com (banners/, favicons/, icon-play.svg)
│       ├── shop/                       # shop.jahandco.com (favicons/, icon-shop.svg)
│       └── support/                    # support.jahandco.com (favicons/, icon-support.svg)
│
├── packages/                           # Bundles, libraries, release artifacts, plugins
│   └── @jahandco/                      # Scoped packages and public distribution archives
│
└── files/                              # Static public documents & data
    ├── docs/                           # Legal dispatches (terms.md, privacy.md, etc.)
    └── templates/                      # Starter kits and design templates
```

---

## Conventions & Best Practices

### 1. File Format Co-Location
* **Do not split into format folders (`/svg` vs `/png`).** Keep paired vector and raster files co-located with matching basenames (e.g., `wordmark-dark.svg` alongside `wordmark-dark.png`).
* This keeps path roots identical for responsive `<picture>` tags and makes auditing missing fallbacks straightforward.

### 2. URL Mapping
Paths in this directory map 1:1 to public URLs on `cdn.jahandco.com`:
* **Shared wordmark:** `https://cdn.jahandco.com/brand/logos/wordmarks/wordmark-compact-default.svg`
* **Shared lettermark:** `https://cdn.jahandco.com/brand/logos/lettermarks/lettermark-default.svg`
* **Site icon:** `https://cdn.jahandco.com/brand/apps/play/icon-play.svg`
* **App favicon:** `https://cdn.jahandco.com/brand/apps/shop/favicons/favicon.ico`
* **Public document:** `https://cdn.jahandco.com/files/docs/terms-of-service.md`

### 3. Caching Strategy
| Category | File Types / Patterns | Cache-Control Header |
| :--- | :--- | :--- |
| **Immutable Assets** | Content-hashed files, versioned releases, static product media | `public, max-age=31536000, immutable` |
| **Living / Canonical Assets** | `favicon.ico`, default logos, legal markdown | `public, max-age=3600, stale-while-revalidate=86400` |

### 4. Upload MIME Types
Always verify content-type metadata when ingesting to avoid browser rendering or security quirks:
* `.svg` → `image/svg+xml`
* `.ico` → `image/x-icon`
* `.png` → `image/png`
* `.webp` → `image/webp`
* `.woff2` → `font/woff2`
* `.md` → `text/markdown; charset=utf-8`
