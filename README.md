# Jah and Co — Public Assets (R2 CDN)

Source directory and staging layout for the `jahandco-public-assets` Cloudflare R2 bucket, served globally at **`https://cdn.jahandco.com`**.

---

## Directory Structure

```text
public-assets-prod/
├── shared/                             # Assets used across multiple sites & services
│   ├── brand/
│   │   ├── logos/
│   │   │   ├── monogram/               # Channel-specific & default monogram marks (.svg, .png)
│   │   │   └── wordmarks/              # Full, compact, dark, and platinum marks (.svg, .png)
│   │   ├── social/                     # Default OpenGraph and Twitter social share images
│   │   └── typography/                 # Self-hosted brand web fonts (.woff2)
│   ├── favicons/                       # Global fallback favicon bundle (ico, svg, 96px, 180px)
│   └── icons/
│       ├── outline/                    # Universal UI stroke icons
│       ├── app/                       # Suite site-selection icons (accounts, shop, dev, etc.)
│       └── solid/                      # Universal UI solid icons
│
├── apps/                               # Strictly app-specific assets
│   ├── accounts/                       # accounts.jahandco.com
│   ├── admin/                          # admin.jahandco.com
│   ├── blog/                           # blog.jahandco.com
│   ├── developer/                      # developer.jahandco.com
│   ├── home/                           # jahandco.com (landing & overview)
│   ├── hub/                            # jahandco.com/hub
│   ├── play/                           # play.jahandco.com
│   ├── shop/                           # shop.jahandco.com (lookbooks, product media)
│   └── support/                        # support.jahandco.com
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
* **Shared logo:** `https://cdn.jahandco.com/shared/brand/logos/wordmarks/wordmark-platinum.svg`
* **Site icon:** `https://cdn.jahandco.com/shared/icons/site/play.svg`
* **App favicon:** `https://cdn.jahandco.com/apps/shop/favicons/favicon.ico`
* **Public document:** `https://cdn.jahandco.com/files/docs/terms.md`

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
