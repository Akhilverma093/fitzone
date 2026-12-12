---
name: "FitZone Design System"
description: "High-contrast dark athletic design system for FitZone featuring obsidian surfaces, electric neon lime accents, Bebas Neue display typography, and Inter body copy."
---

## Overview

FitZone is a premium commercial fitness and gym membership platform built for serious athletes, strength seekers, and everyday members who value precision training and modern facilities. The visual language is **High-Contrast / Bold Athletic**: deep obsidian grounds (`#080808`, `#151515`) eliminate visual noise so high-impact gym photography and electric Neon Lime (`#B6FF00`) calls to action command immediate attention.

## Colors

The palette anchors on three dark neutral surface tiers (`#080808`, `#151515`, `#1B1B1B`) paired with crisp white (`#FFFFFF`) and muted steel (`#A0A0A0`) typography, energized by **Neon Lime** (`#B6FF00`) for primary actions, active states, and key typographic highlights.

- **Primary / Neon Lime (`#B6FF00`):** Reserved for primary CTA buttons, active navigation indicators, popular plan badges, and key headline emphasis. Paired with `#080808` (`on-primary`) for maximum legibility.
- **Surfaces (`#080808`, `#151515`, `#1B1B1B`):** Tonal layering separates the page canvas (`surface`), alternating bands and sidebars (`surface-secondary`), and interactive cards (`surface-card`).
- **Status Colors:** Semantic tokens (`success`, `warning`, `error`) are used strictly for membership status badges, payment states, and form validation.

```yaml
colors:
  neon-lime: "#B6FF00"
  primary: "#B6FF00"
  on-primary: "#080808"
  primary-container: "#243600"
  on-primary-container: "#D6FF8B"
  surface: "#080808"
  surface-secondary: "#151515"
  surface-card: "#1B1B1B"
  surface-elevated: "#242424"
  on-surface: "#FFFFFF"
  on-surface-muted: "#A0A0A0"
  outline: "#2C2C2C"
  outline-strong: "#474646"
  success: "#B6FF00"
  on-success: "#080808"
  warning: "#FACC15"
  on-warning: "#080808"
  error: "#FF5449"
  on-error: "#080808"
```

## Typography

FitZone pairs **Bebas Neue**—a condensed, authoritative uppercase display face—with **Inter** for clean, legible interface copy, forms, and dashboard metrics. Display and headline tokens use tight tracking and uppercase styling; body copy and numeric tables use `Inter` with `tabular-nums` on prices, dates, and KPIs.

```yaml
typography:
  display-xl:
    fontFamily: "Bebas Neue"
    fontSize: 72px
    fontWeight: 400
    lineHeight: 72px
    letterSpacing: 1.5px
  display-xl-mobile:
    fontFamily: "Bebas Neue"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 36px
    letterSpacing: 1px
  display-lg:
    fontFamily: "Bebas Neue"
    fontSize: 56px
    fontWeight: 400
    lineHeight: 58px
    letterSpacing: 1.2px
  display-lg-mobile:
    fontFamily: "Bebas Neue"
    fontSize: 32px
    fontWeight: 400
    lineHeight: 36px
    letterSpacing: 0.8px
  headline-lg:
    fontFamily: "Bebas Neue"
    fontSize: 40px
    fontWeight: 400
    lineHeight: 44px
    letterSpacing: 1px
  headline-lg-mobile:
    fontFamily: "Bebas Neue"
    fontSize: 28px
    fontWeight: 400
    lineHeight: 32px
    letterSpacing: 0.6px
  headline-md:
    fontFamily: "Bebas Neue"
    fontSize: 30px
    fontWeight: 400
    lineHeight: 34px
    letterSpacing: 0.8px
  headline-sm:
    fontFamily: "Bebas Neue"
    fontSize: 24px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0.6px
  title-lg:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 700
    lineHeight: 28px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.1px
  body-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 26px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.3px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.5px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.6px
```

## Layout & Spacing

Marketing pages use a **Fixed-Max-Width Container** (`max-w-7xl` / `1280px`) with generous vertical section rhythm (`64px`–`96px`) and a 12-column responsive CSS Grid (`16px`–`24px` gutters). Dashboard views use a persistent `260px` left sidebar on desktop that collapses into a top mobile navigation bar below `1024px`, paired with a fluid main workspace. An `8px` base unit (with `4px` micro-steps) governs all padding and gaps.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 64px
  section-lg: 96px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is achieved through **Tonal Layering** and **Crisp 1px Outlines** (`#2C2C2C`) rather than heavy drop shadows. Primary cards sit on `surface-card` (`#1B1B1B`) over `surface` (`#080808`) or `surface-secondary` (`#151515`). Subtle neon lime border highlights and restrained outer glow (`0 0 24px rgba(182, 255, 0, 0.18)`) are reserved exclusively for primary CTAs and the featured "MOST POPULAR" membership card.

## Shapes

FitZone uses clean, athletic rounded corners that feel engineered rather than overly soft. Cards use `12px` (`md`) or `16px` (`lg`) radii; inputs and buttons use `8px` (`DEFAULT`); status badges and pills use `9999px` (`full`).

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Interactions feel crisp, immediate, and athletic. Hover transitions on buttons and cards animate `transform`, `opacity`, `border-color`, and `background-color` within `150ms`–`200ms`. Layout-shifting properties are never animated, and `prefers-reduced-motion` is respected.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of voice:** Direct, motivating, athletic, and credible—never cheesy or cliché. Lead with concrete outcomes ("Build strength that lasts") rather than hollow buzzwords.
- **Capitalisation:** Display headings in `Bebas Neue` render uppercase; UI buttons, form labels, and table headers use clean Title Case or Sentence Case.
- **Numbers & Currency:** Prices use Indian Rupee (`₹999`, `₹4,999`, `₹8,999`) with `tabular-nums`. Dates use `DD MMM YYYY` (e.g., `12 Dec 2026`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
