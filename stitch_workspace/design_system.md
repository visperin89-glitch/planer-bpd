---
name: "Система БПД — Одеський відділ"
description: "High-trust dual-theme enterprise CRM and administrative workspace design system for the Odesa Free Legal Aid Department (Система БПД)."
---

## Overview

The design system for «Робочий планер Одеського відділу надання безоплатної правничої допомоги» (Система БПД) embodies institutional trust, clarity, and operational precision. Built for legal specialists, bureau heads, and department leadership, the interface pairs calm slate-neutral surfaces with the official Free Legal Aid Emerald (`#1f7a3e` in Light Mode, `#2ea055` in Dark Mode) and crisp traffic-light deadline indicators.

The visual language follows a **Corporate / Modern** enterprise aesthetic: high-legibility tabular numbers, restrained hairline borders (`1px`), clear typographic hierarchy, and zero decorative clutter. Both Light Mode and Dark Mode are first-class citizens, supporting long-shift administrative work and rapid status scanning across Desktop (`1440px`), Tablet (`768px–1024px`), and Mobile (`375px–430px`) viewports.

## Colors

Official Free Legal Aid (Система БПД) emerald anchors primary actions and active navigation, while cool slate neutrals separate surfaces without heavy drop shadows. Traffic-light semantic tokens (`safe`, `warning`, `critical`) are reserved strictly for deadline urgency, staff availability, and overload states—never used decoratively.

- **Brand Emerald:** `#1f7a3e` (Light) / `#2ea055` (Dark) for primary actions, active bureau indicators, and `( )` brand mark.
- **Surfaces:** `#f4f6f8` app canvas and `#ffffff` cards in Light Mode; `#0b1116` app canvas, `#131c24` cards, and `#1a2631` elevated modals in Dark Mode.
- **Traffic-Light Semantics:** Safe (`>48h` / Available), Warning (`<48h` / Today / Duty), Critical (`Overdue` / Urgent / Overload).

```yaml
colors:
  info: "#1d4ed8"
  on-info: "#ffffff"
  light:
    primary: "#1f7a3e"
    on-primary: "#ffffff"
    primary-hover: "#14542a"
    on-primary-hover: "#ffffff"
    primary-tint: "#eef7f1"
    on-primary-tint: "#14542a"
    background: "#f4f6f8"
    on-background: "#0f172a"
    surface: "#ffffff"
    on-surface: "#0f172a"
    surface-elevated: "#ffffff"
    on-surface-elevated: "#0f172a"
    surface-variant: "#f8fafc"
    on-surface-variant: "#475569"
    outline: "#e2e8f0"
    safe: "#1f7a3e"
    on-safe: "#ffffff"
    safe-container: "#eef7f1"
    on-safe-container: "#14542a"
    warning: "#d97706"
    on-warning: "#0f172a"
    warning-container: "#fef3c7"
    on-warning-container: "#92400e"
    critical: "#dc2626"
    on-critical: "#ffffff"
    critical-container: "#fef2f2"
    on-critical-container: "#991b1b"
  dark:
    primary: "#2ea055"
    on-primary: "#041f0d"
    primary-hover: "#3bb866"
    on-primary-hover: "#041f0d"
    primary-tint: "#132d1e"
    on-primary-tint: "#9df6ad"
    background: "#0b1116"
    on-background: "#f1f5f9"
    surface: "#131c24"
    on-surface: "#f1f5f9"
    surface-elevated: "#1a2631"
    on-surface-elevated: "#f1f5f9"
    surface-variant: "#1a2631"
    on-surface-variant: "#94a3b8"
    outline: "#263442"
    safe: "#2ea055"
    on-safe: "#041f0d"
    safe-container: "#132d1e"
    on-safe-container: "#82da92"
    warning: "#f59e0b"
    on-warning: "#0b1116"
    warning-container: "#2d1f07"
    on-warning-container: "#fcd34d"
    critical: "#ef4444"
    on-critical: "#0b1116"
    critical-container: "#2d1215"
    on-critical-container: "#fca5a5"
```

## Typography

Full Cyrillic legibility is paramount for Ukrainian legal and administrative records. **Inter** serves headlines and KPI metrics with tight geometric precision; **PT Sans** handles body copy, dense tables, and form labels with open counters; **PT Mono** renders ASKOD document numbers, ticket codes (`№ БПД-20261127-1430`), and phone numbers with `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.15px
  title-lg:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: 0px
  title-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "PT Sans"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "PT Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "PT Sans"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.25px
  label-sm:
    fontFamily: "Inter"
    fontSize: 11px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.25px
  mono-md:
    fontFamily: "PT Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
```

## Layout & Spacing

The workspace uses a **4px base grid** with primary layout steps at `8px`, `12px`, `16px`, `24px`, and `32px`.

- **Desktop (`1440px`):** Fixed collapsible left sidebar (`260px`), sticky top utility bar (`64px`), fluid multi-column content grid with `24px` outer padding and `16px`–`24px` card gutters.
- **Tablet (`768px–1024px`):** Icon-only mini-rail sidebar (`72px`) expandable on tap, 2-column KPI and bureau cards, horizontally scrollable time-slot matrix with sticky time column.
- **Mobile (`375px–430px`):** Compact top header with bureau selector dropdown, single-column stacked cards (`16px` page margin), collapsible accordion time slots, floating action button (`+`), and a fixed 5-tab Bottom Navigation Bar (`Огляд`, `Запис`, `Завдання`, `Доручення`, `Ще`).

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy is established through **tonal surface layering** and crisp **`1px` hairline borders** (`light-outline` / `dark-outline`) rather than heavy drop shadows. Elevated modals (`dark:bg-dark-surface-elevated`) and sticky headers use subtle `1px` borders and clean z-index stacking without glassmorphic backdrop blurs, ensuring maximum legibility for dense Ukrainian legal text.

## Shapes

Corner radii are disciplined and functional: `8px` (`DEFAULT`) for buttons, inputs, and table containers; `12px` (`md`) for cards and modals; `9999px` (`full`) for status pills, availability chips, and avatars.

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are crisp and understated (`100ms` for button/chip hover states, `200ms` for theme switches, accordion expansions, and modal entry). Only `transform`, `opacity`, and `color` are animated. Overdue critical badges may use a subtle pulse indicator to draw immediate supervisory attention, while honoring `prefers-reduced-motion`.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of Voice:** Official, clear, respectful, and action-oriented Ukrainian administrative language. Avoid slang or vague labels.
- **Capitalisation:** Sentence case for headings, navigation items, and button labels (`Записати клієнта`, `Талон PDF / Word`, `Доручення керівництва`).
- **Terminology:** Consistent use of «Бюро правничої допомоги», «АСКОД», «КІАС», «Талон попереднього запису», «Контрольний строк».
- **Numbers & Dates:** Ukrainian date format (`27 листопада 2026`, `27.11.2026`), 24-hour time (`09:00 – 18:00`), phone format `(048) 726-14-45`, hotline `0 800 213 103`, all rendered with `tabular-nums`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
