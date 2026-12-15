# YO Community mobile UI contract

Status: approved design direction; implementation pending. Armenian-first, responsive, original YO branding.

## Home
Use compact accordion navigation inspired by YO's Blogger dashboard. One expanded section at a time. Sections: Ընդհանուր չատեր, Թեմատիկ համայնքներ, Տեղեկատվական ալիքներ, Ադմինիստրատիվ հայտարարություններ, Համայնքի մասին. Show only published public spaces; empty states must be honest. Header includes YO Community and slogan Սովորիր, գործիր, ստեղծիր ապագան. Bottom navigation: Գլխավոր, Չատեր, Ալիքներ, Իմ էջը (account disabled until authentication is ready). Search and notifications must not appear functional until implemented.

## Conversation
Telegram-inspired conversation layout, not a clone: back navigation, space title and kind, chronological messages, date separators, pinned messages, topic navigation up to three levels, and load older messages via cursor. Channel and chat use same renderer. Alpha footer says Միայն դիտման ռեժիմ. No composer, private messages, registration or uploads in public alpha. Render bodies as text, never raw HTML. Avoid exposing private identity information.

## Responsive and accessibility
Mobile first, compact panels, touch targets >=44px, safe-area bottom padding, keyboard navigation, aria-expanded, visible focus, light/dark theme respecting system preference. Desktop can show sidebar and conversation side by side. No fake unread counts or live activity indicators.

## Implementation
Build a separate preview shell on the development branch. Connect to public read API only after integration tests; do not change production setup gate until administrator provisioning and release checks pass. Reuse existing dependencies where practical. No deployment for individual UI changes.
