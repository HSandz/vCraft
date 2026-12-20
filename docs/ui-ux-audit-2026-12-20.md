# UI/UX audit — vBloom, every page and flow (2026-12-20)

> Written in English for the person who asked for it; UI strings are quoted in Vietnamese as they appear. Screen IDs (`buyer-dash`, `farm-wallet`, …) match the cards in `reports/ui-review/index.html`. The audit itself changed no code; what was implemented afterwards is listed in [Implementation status](#implementation-status-20122026). It follows the earlier [UI/UX review of 28/11](ui-ux-review.md), which fixed layout and tables; this round is about the details that make the site feel unfinished once you actually use it.

## How this was checked

- `npm run ui:report` on the isolated `_e2e` demo database: **103 of 109 screens** captured at 1440×900 and 390×844, every role (guest, auth, member, farm owner, pending farm, shipper, moderator, coordinator, finance, super admin). The 6 farm-staff screens failed, see [tooling](#6-tooling-problems-found-while-auditing).
- Real flows driven with Playwright on the dev server (`127.0.0.1:5173`), desktop and iPhone 13: browsing, header search, quick view, add to cart, remove from cart, checkout without an address, checkout with a farm that cannot take payments, a successful SePay checkout, account menu, notification bell, mobile menu, filter sheet.
- Code read for the shared shell: [chrome.tsx](../apps/web/src/components/chrome.tsx), [app.tsx](../apps/web/src/app.tsx), [ui.tsx](../apps/web/src/components/ui.tsx), [workspace.module.css](../apps/web/src/features/workspace/workspace.module.css), cart, checkout, payment box and SePay panel.
- Not checked: farm-staff role screens, real phones, Safari/Firefox, screen readers, the real `qr.sepay.vn` image in the report (it's faked there; the dev server showed a real one).
- Severity: **P0** breaks or misleads a flow · **P1** makes the product feel unfinished · **P2** polish.

## Verdict

The marketing surface (home, catalogue, product, farm page, map, login) looks designed. Almost everything that happens **after a click** doesn't: confirmations are a line of plain text, the payment and “done” screens are raw lists, the signed-in shell repeats the same information three times and ends in a footer it doesn't need, and the header tries to hold every feature at once. Most of this comes from **six missing system pieces** (section 1). Fixing them once changes 60+ screens, so do them before polishing pages one by one.

## Implementation status (20/12/2026)

Implemented on branch `ui/overhaul` the same day. Feature behaviour is documented in the Vietnamese pages under [features/](features/); this list only maps the audit to what shipped.

| Audit item                     | Status                                                                                                                                                                                                                                                                                                                    | Where                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 1.1 Toasts                     | Done. One `notify` API over Sonner with a brand toast card (icon or product thumbnail, action buttons, undo); action outcomes moved out of inline text across cart, checkout, payment, consoles, inbox, account and lot pages; new notifications also arrive as toasts. Field validation and blocking states stay inline. | [notify.tsx](../apps/web/src/lib/notify.tsx), [toaster.tsx](../apps/web/src/components/toaster.tsx) |
| 1.2 Header                     | Done. Three zones, avatar menu with role and account links, BQL role chip, cart bump.                                                                                                                                                                                                                                     | [chrome.tsx](../apps/web/src/components/chrome.tsx)                                                 |
| 1.3 Workspace shell and footer | Done. No footer on workspace, map and auth routes; slim footer on cart/checkout; compact sidebar; phone bottom tab bar with a “Thêm” sheet; greeting banner only on overview pages; quick search beside the page title on phones.                                                                                         | [workspace.md](features/workspace.md)                                                               |
| 1.4 Buttons                    | Done. Quiet buttons look like buttons; disabled buttons fade and can explain why (`disabledReason`).                                                                                                                                                                                                                      | [ui.tsx](../apps/web/src/components/ui.tsx)                                                         |
| 1.5 Loading, empty, success    | Done. Skeletons with accessible loading labels, `Empty` with an action, zero-count summary tiles hidden.                                                                                                                                                                                                                  | [workspace.md](features/workspace.md)                                                               |
| 1.6 Currency                   | Done. Always `… đ`.                                                                                                                                                                                                                                                                                                       | [format.ts](../apps/web/src/lib/format.ts)                                                          |
| 1.7 Motion                     | Partly. Toast enter/leave, cart icon bump, cart row removal, payment-confirmed check, save-bar entrance, all behind `prefers-reduced-motion`. Disclosure/tab transitions were not reworked and no motion library was added.                                                                                               |                                                                                                     |
| 2.1–2.5 Money-flow bugs        | Done, including API changes: farms that cannot transact are hidden from retail and flagged in the cart; checkout continues without them; inline address form; sticky summary; four-step stepper; `POST /api/payments/:id/recreate` for expired transfers (only after the old code has expired).                           | [retail.md](features/retail.md), [payments.md](features/payments.md)                                |
| 2.6–2.8                        | Done. Invalid catalogue URL filters dropped on the client (`?loai=` still works and becomes `?phan-loai=`); dashboard counts match the sidebar; price tiers below the minimum hidden.                                                                                                                                     | [catalog.md](features/catalog.md)                                                                   |
| Section 3 pages                | Done for the pages listed, by area: public (quick view, gallery, reviews, sticky buy bar shown only when the buy box is off screen), buyer (orders, inbox, notifications, account tabs, three-step RFQ), farm, shipper and BQL consoles.                                                                                  | feature pages                                                                                       |
| 4 Libraries                    | Sonner and Yet Another React Lightbox adopted (versions in [architecture.md](architecture.md)). The others were not needed for this round.                                                                                                                                                                                |                                                                                                     |
| 6 Tooling                      | Fixed: `ui:report` and E2E seed with the fixed demo password regardless of `.env`; farm-staff screens now capture (111 screens). E2E can run in parallel worktrees via `E2E_PORT`.                                                                                                                                        | [development.md](development.md)                                                                    |

Found and fixed while implementing: the moderation list API omitted each farm's `status` (pre-existing bug, now covered by an integration test).

---

## 1. Missing system pieces (fix once, fixes many screens)

### 1.1 No toast / notification feedback system — P0

There is no toast component anywhere in the app (`grep -ri toast` finds nothing). Every success, removal, copy or save confirmation is an inline `<p role="status">` placed wherever the form is — about 45 of them. Consequences seen in testing:

- **Add to cart** ([add-to-cart.tsx](../apps/web/src/features/retail/add-to-cart.tsx)): the buy box grows by one line, “Đã thêm vào giỏ. Xem giỏ hàng”, and stays there. Nothing happens near the cart icon apart from the number changing.
- **Remove from cart**: a status line appears above the stepper; there is no undo.
- **Save buttons on `/tai-khoan`** (profile, invoice info, notification preferences, password): each section shows its own inline message, often out of view.
- **“Sao chép”** on the SePay panel: the link text changes to “Đã chép” for 2 s.
- **Cart and checkout errors** appear deep in the summary card.

**Fix**: add one toaster in the layout (bottom-right on desktop, top-center on phones), styled with the brand tokens. Use it for every outcome that isn't part of the page's own content:

| Event                                                                                         | Toast                                                                                                                       |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Added to cart                                                                                 | Product thumbnail, name, quantity, subtotal · actions **“Xem giỏ”** and **“Thanh toán”**; the cart icon gets a small bounce |
| Removed from cart                                                                             | “Đã bỏ … khỏi giỏ” · action **“Hoàn tác”** (re-add)                                                                         |
| Saved (profile, address, invoice, preferences, product, batch log, landmark…)                 | “Đã lưu” · auto-dismiss                                                                                                     |
| Copied (account number, amount, transfer content, share link)                                 | “Đã chép số tài khoản”                                                                                                      |
| Payment confirmed by polling                                                                  | Success toast **and** page update                                                                                           |
| New notification while on another page (the stream already exists in `useNotificationStream`) | Toast with title and **“Xem”** link to the target                                                                           |
| Network/5xx errors on background writes                                                       | Error toast with **“Thử lại”**                                                                                              |

Keep inline messages only for **field validation** and for **blocking states** that must stay on the page (e.g. “payment expired”).

**Library**: [Sonner](https://github.com/emilkowalski/sonner). Checked against its docs: it supports `action` / `cancel` buttons with `onClick`, `toast.promise` and loading→success updates by `id`, per-toast `position` and `duration`, and `unstyled` + `classNames` so it can use the project's own CSS instead of its default look. Small, no other UI kit needed.

### 1.2 Header: too many unrelated controls, no hierarchy — P1

**Public header, signed in (1440 px)**: logo · 5 nav links · search icon · “Tra cứu lô” pill · “Mở nhà vườn” text · cart · bell · name pill truncated to “Nguyễn Min…”. That's 11 targets in four different visual styles (plain text, outlined pill, icon, filled pill). Seen issues:

- The name is truncated on every page at 1440 px because the bar runs out of room.
- “Mở nhà vườn” is a plain-text link sitting between icons; it reads like a label, not a call to action.
- Opening search replaces the nav with a full-width field and turns the search icon yellow, so the field and the icon both look “active”. On `/hoa` the page has its own search box directly below, so there are two searches on screen.
- “Tra cứu lô” on phones is only a stamp icon with no label; first-time visitors can't guess it.
- No avatar anywhere in the product: the account control is a text pill.

**Workspace header**: section name (“Sổ đặt hoa”) · ⌘K search · inbox icon **in a bordered box** · “Mở nhà vườn” / “Về mua hàng” text · cart · bell · name pill. The inbox icon is the only boxed icon; badges use three colours (red inbox, yellow cart, yellow bell) with no meaning behind the difference.

**Fix**:

- Group into three zones: **brand + nav** | **one search** (combined flower search and lot lookup with a mode switch or smart detection of `TT-…` codes) | **actions**: cart, bell, inbox, avatar menu. Move “Mở nhà vườn” / “Kênh nhà vườn” into the avatar menu as a highlighted row, and keep one prominent switch button only in the workspace header.
- One icon-button style (same size, same hover, no border) and one badge style (brand accent; red only for “needs action now”).
- Avatar with initials (or farm logo for farm owners) instead of the name pill; full name inside the menu.
- On the catalogue, hide the header search or make it focus the page search.
- On phones, label the lot button (“Tra lô”) or put it in the menu.

### 1.3 Signed-in shell repeats itself and ends in a footer — P1

Seen on every workspace screen (`buyer-dash`, `farm-overview`, `mod-artisans`, `shipper-board`, …):

- **Slim footer** “Ban quản lý làng hoa Tây Tựu · vBloom · Hoa · Trải nghiệm · Bảng giá sỉ · Bản đồ · Nguồn ảnh & giấy phép” under every workspace page, including the inbox. On phones it wraps into three rows. It is rendered by [app.tsx](../apps/web/src/app.tsx) `SiteFooter variant="slim"` for all workspace routes. **Remove it from workspace routes**; credits can live in the account menu. The cart and checkout pages (public layout) also end in the full dark footer, which pulls focus away from paying; use a minimal footer (or none) there too.
- **Breadcrumb duplicates the title**: “Tổng quan” breadcrumb, “Tổng quan mua hàng” H1 and the active sidebar item “Tổng quan” on one screen. Show the breadcrumb only from the second level (detail pages).
- **“Xem trang công khai ↗” floats top-right** of every page, on its own row, aligned with the breadcrumb. It's also in the account menu. Remove it from the page header.
- **Greeting banner on list pages**: the “Chào buổi trưa, … · Ngày 12 tháng Một · Còn 3 ngày đến Rằm” banner appears on `/quan-tri/duyet-nha-vuon` and `/giao-hang`, not only on overviews. It pushes the actual list below the fold. Keep it on the overview only, and make it shorter.
- **The user's name appears three times** (sidebar card, header pill, greeting). The farm “closed, reopens 06:30” status appears three times on `farm-overview` (sidebar, banner, card).
- **Sidebar profile block** wraps to 4 lines for BQL roles (“Ban quản lý làng hoa / Đỗ Mai Linh · Kiểm duyệt · Kiểm duyệt viên” + “BQL” stamp + collapse button), repeating the role twice.
- **Sidebar overflow**: the sidebar is `100dvh − header` with an inner scroll. For farm owners and super admins on a 1440×900 laptop, the last items (“Ví”, “Thống kê”, “Kiểm duyệt đánh giá”, “Tài khoản”) are cut at the bottom with no fade or scroll hint. Shorten the profile block, collapse groups, or add a bottom fade.
- **Phone workspace header**: a half-width “Tìm nhanh mục…” box on the left and a lone inbox icon on the right, then a small H1, then a section dropdown labelled “Tài khoản · 2 mục khác có việc” where the badge text is underlined like a link. Use a proper bottom tab bar for the 4–5 main sections of each role, put search behind an icon, and drop the dropdown.

### 1.4 Actions look like text — P1

Many actions are underlined body-text links with no button affordance: “Sửa địa chỉ”, “Thêm địa chỉ giao hàng”, “Bỏ khỏi giỏ”, “Sao chép”, “Xóa bộ lọc”, “Đánh dấu tất cả”, “Tạm ngưng đón khách”, “Gửi khiếu nại trong thời hạn kiểm nhận”. Meanwhile some secondary actions are solid primary buttons (see 3.x). Add a **ghost/tertiary button** style (icon + label, hover background, 40 px target) and use it for row actions; keep underline only for navigation inside text. The report counted small tap targets on most screens (e.g. 39 on `pub-home`, 22 on `farm-profile`, 61 on `pub-credits`).

Disabled buttons use a pale grey-green fill (“Đăng xuất các thiết bị khác”, “Đặt mua” without an address, “Trang trước”) that reads as broken rather than unavailable, and never say why. Add a reason next to or under the button.

### 1.5 Loading, empty and success states are plain text — P1

- `Loading` ([ui.tsx](../apps/web/src/components/ui.tsx)) is a spinner plus a sentence; skeletons exist in only a few places (news, data table). Use skeletons that match the final layout for cards, tables, order detail and dashboards so pages don't jump.
- Empty states inside panels are one grey sentence in a large white card (“Không có việc nào đang chờ bạn.” on `buyer-dash`, “Chưa có đề nghị chờ duyệt” on `mod-artisans`). Use the existing ink illustrations at a small size with one suggested action (“Tạo yêu cầu báo giá”, “Xem hoa đang mùa”).
- KPI tiles showing **0 / 0 / 0** take a full row on `buyer-dash`. Hide zero tiles or turn them into a friendly “Mọi thứ đã xong” state.

### 1.6 Two currency formats — P2

[lib/format.ts](../apps/web/src/lib/format.ts) has `money()` → `10.000 đ` and `vnd()` → `10.000 ₫`. Both appear on the same screens (product price tag “28.500 đ / cành”, cart totals “75.500 ₫”, the “Đặt mua · 40.000 ₫” button). The ₫ glyph also renders underlined in Be Vietnam Pro, which looks like a link at large sizes (`Tổng dự kiến 85.500 ₫`). Pick one formatter and one symbol.

### 1.7 Little motion where it helps most — P2

Public pages have entrance animations; the working parts have almost none: no feedback when the cart count changes, no transition when a row is removed, accordions snap open, tabs switch instantly, the SePay panel doesn't celebrate a confirmed payment. Add small, consistent motion (150–250 ms) for: cart icon bump, list item add/remove, disclosure open/close, tab underline, toast enter/leave, payment confirmed. Respect `prefers-reduced-motion` (already used in 30 CSS files). The View Transitions setup in `app.tsx` can carry page-level changes; [Motion](https://motion.dev) is an option for list/layout animation if CSS isn't enough.

---

## 2. Flow bugs found by testing (P0)

1. **Cart accepts products the farm can't sell.** Products from “Vườn ly Cô Thu” appear under “Mua lẻ” with a working “Thêm vào giỏ”. Checkout then fails with HTTP 409 and the error box “Nhà vườn cần hoạt động, có hồ sơ công khai và tài khoản ngân hàng đã duyệt để giao dịch.” It doesn't say **which** farm, offers no “remove these items” action, and the whole order is blocked even though other farms in the cart are fine. Fix: don't show retail purchase for farms that can't transact (backend filter + UI), flag such lines in the cart with a clear badge, and let checkout continue without them.
2. **Checkout with no address**: the address card contains only the link “Thêm địa chỉ giao hàng”; the “Đặt mua” button is disabled and the reason (“Chọn địa chỉ giao hàng để đặt mua.”) is small grey text in the right column. Fix: show the address form inline when there is none, and put the reason under the button.
3. **Checkout summary is clipped**: with an address and two farms, “Quay lại giỏ hàng” is cut off at the bottom of the summary card (`b-thanh-toan` at 1440 px). The summary is also not sticky, so on long carts the pay button scrolls away.
4. **“Done” step before payment**: after “Đặt mua” the stepper marks all three steps green including “Hoàn tất”, while the order is still waiting for a bank transfer. Add a “Thanh toán” step, or show step 3 as “Chờ thanh toán” until the payment confirms.
5. **Expired payment dead end**: the SePay panel says “Hãy tạo yêu cầu thanh toán mới” but has no button to do it ([sepay-transfer.tsx](../apps/web/src/features/payments/sepay-transfer.tsx)).
6. **Unknown URL filter values reach the API**: `/hoa?kenh=le` sends `channel=le` and gets 422 twice. Ignore invalid values on the client.
7. **Dashboard contradicts the sidebar**: `buyer-dash` shows “Cần bạn xử lý 0” while the sidebar shows badges on “Yêu cầu báo giá” and “Đơn sỉ”. One of the counts is wrong or they count different things; make them agree or label them.
8. **Price tiers contradict the minimum**: product page tiers start at “20 cành” but the note says “Đặt sỉ tối thiểu 100 cành” (`/hoa/ly-tiber-hong-…`). Hide tiers below the minimum.

---

## 3. Page-by-page findings

### 3.1 Payment and order-complete screens (your example) — P0/P1

Current `/thanh-toan` after placing an order (“Đã tạo 1 đơn bán lẻ”):

- A line “Chuyển khoản QR (SePay) · 35.500 ₫ · Hạn 13:01 20/12/2026”, then immediately “Hạn thanh toán 13:01 20/12/2026 · còn 29 phút 55 giây”: the deadline twice.
- Five label/value rows (bank, account, holder, amount, content) as a plain definition list, with “Sao chép” as small underlined text at the far right edge, ~900 px away from the value.
- The QR is 208 px, top-right, with no bank logo and no instruction next to it.
- “Mô phỏng thanh toán” (sandbox only) is a solid primary button, the strongest element on the page.
- The created order is a **bullet list** link “BL-D5A27F8DCED54B35 · 35.500 ₫”.
- No “Xem đơn”, “Tiếp tục mua hoa”, or what-happens-next.

**Redesign**: a centred two-column payment card: left, the QR large (≥ 260 px) on white with the bank logo, amount in large type and a circular countdown; right, three numbered steps (“Mở app ngân hàng → Quét mã → Giữ nguyên nội dung”) and the copy rows as **chips with a copy icon** inside the field, plus a toast on copy. Under it, an order summary card per farm with thumbnail, items, and a **“Xem đơn”** button; a status line “Đang chờ ngân hàng báo…” with a subtle pulse; on success, a full confirmation state (check animation, “Đã nhận thanh toán”, buttons “Xem đơn” / “Tiếp tục mua”). Mark the sandbox button as a dev tool (dashed outline, “Chế độ thử”). Payment method cards on checkout need logos (VietQR, VNPay, MoMo) instead of text-only radio cards.

The same panel is reused on `buyer-tour-sepay` (tour deposit), where “Thanh toán giữ chỗ” appears both as the header button and as the panel title, and on wholesale deposits; fix once.

### 3.2 Public pages

| Screen                                  | Findings                                                                                                                                                                                                                                                                                                                                             |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home `pub-home`                         | Strong. P2: on phones the four time-of-day cards are gone and the product grid uses two narrow columns where “Xem nhanh” wraps into large outlined buttons under each card; use one larger card + horizontal scroller. “Chuyện làng hoa” at the bottom is three bare accordion rows; make it a visual section or remove it.                          |
| Catalogue `pub-catalog`                 | Two search fields (header + page). The active channel is shown three times (hero pill “Mua lẻ”, chip “Kênh: Bán lẻ ×”, “Lọc (1)”). Cards have a fixed-height title area that leaves a gap before the farm name. No add-to-cart or wishlist on the card; the only card action is “Xem nhanh”. Badges “Có nhật ký lô · Có bán sỉ” are plain grey text. |
| Quick view                              | No retail price and no “Thêm vào giỏ” even for retail products; only “Yêu cầu báo giá sỉ”. It should mirror the product buy box.                                                                                                                                                                                                                     |
| Product `pub-product`                   | One photo on the left with a large empty column under it (not sticky). Rating “★ 4,8 (5)” is shown but there is no reviews section on the page. No related products / “Cùng nhà vườn”. The lot card “Lứa tháng 12/2026” is a small box with lots of white space. On phones there is no sticky buy bar; add one with price + “Thêm vào giỏ”.          |
| Farm `pub-artisan-store`                | Long page (8 600 px desktop, 12 100 px phone); add in-page tabs (Hoa · Lứa · Trải nghiệm · Đánh giá).                                                                                                                                                                                                                                                |
| Map `pub-map`                           | Good. P2: the “Điểm chung” toggle looks like a dark slider with no state label.                                                                                                                                                                                                                                                                      |
| Tours, tour detail, trace, prices, news | Consistent with the brand. P2: price board change indicator “▲ Tăng” is the only colour cue; add a small sparkline (component already exists).                                                                                                                                                                                                       |
| Cart `pub-cart` / `buyer-cart`          | Farm group cards are fine. “Bỏ khỏi giỏ” is an underlined link; use an icon button + undo toast. Summary repeats “Giao từ …” lines that are already in each group. Full dark footer below; remove.                                                                                                                                                   |
| 404                                     | Good.                                                                                                                                                                                                                                                                                                                                                |
| Footer (full)                           | The bottom bar only has the bicycle icon and “Ban quản lý làng hoa Tây Tựu · vBloom”: no year, no policy links (privacy policy exists as a requirement, ND 13/2023), no contact email/phone, no social.                                                                                                                                              |

### 3.3 Auth

Login/register look good. P2: the mobile menu's close button “×” sits at the bottom of its box (misaligned glyph) and the guest “Đăng nhập” in the mobile menu is a small underlined link at the bottom; make it a full-width button at the top of the menu.

### 3.4 Member (buyer) workspace

| Screen                                  | Findings                                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `buyer-dash` `/khach-hang`              | See 1.3 and 1.5. Recent orders table only shows wholesale (“Đơn sỉ”) rows even though the user has retail orders; rows have no hover/chevron so they don't look clickable; status pills in 5 colours on one table. “Chi tiêu tháng này 33.666.500 ₫ / Tổng đã chi 33.666.500 ₫” repeats the number.                                                                                                         |
| `buyer-retail` `/don-mua`               | A white panel of rows, fine; add filters (status) and a “Mua lại” action on completed orders.                                                                                                                                                                                                                                                                                                               |
| `buyer-retail-detail`                   | No order timeline/stepper (wholesale has one). “Người nhận Nguyễn Minh Anh” appears twice (address block and under the table). An unlabeled photo thumbnail sits between “Nhắn tin với nhà vườn” and “Đặt sỉ giống hoa này” with no explanation (it's the delivery photo). Group actions in one row; label and enlarge the photo with the existing lightbox.                                                |
| `buyer-order-detail` (wholesale)        | Status band and primary action are good. Very text-dense below; “Các phần phân bổ” is a list of sentences; delivery proof photo is a 60 px thumbnail.                                                                                                                                                                                                                                                       |
| `buyer-tour-sepay`, `buyer-tour-detail` | See 3.1.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `buyer-rfq-new`                         | Long single form; consider steps matching the existing stepper.                                                                                                                                                                                                                                                                                                                                             |
| `buyer-inbox` / `buyer-thread`          | The message pane is ~120 px tall inside a large card, so even one message nearly fills it. Own and other messages look the same (no left/right alignment, no bubble colour). “Đính kèm ảnh” / “Đính kèm thẻ” are disclosure triangles above the send button. No Enter-to-send hint, no typing/sent state. Make the thread fill the viewport height with a sticky composer and icon buttons for attachments. |
| `buyer-notif` `/thong-bao`              | 46 identical grey cards; the unread dot overlaps the icon; every item says “12:29 20/12/2026” under a “Hôm nay” header (use relative time); no filter by type; no visible link affordance. On phones titles wrap to four lines. Use a compact list with type icon in colour, title, relative time, and row hover.                                                                                           |
| `buyer-account` `/tai-khoan`            | One long page with seven forms and seven save buttons; the left in-page nav doesn't follow scroll. No avatar upload. “Tải dữ liệu cá nhân (JSON)” and “Yêu cầu ẩn danh tài khoản” buttons touch with no gap. Split into tabs (Hồ sơ · Địa chỉ · Hóa đơn · Bảo mật · Thông báo · Quyền riêng tư), one save per tab, warn on unsaved changes.                                                                 |
| Account menu (header)                   | Duplicates the sidebar. The first item “Mua hàng” goes to the dashboard (label mismatch).                                                                                                                                                                                                                                                                                                                   |

### 3.5 Farm channel

| Screen                                                          | Findings                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `farm-overview`                                                 | Good content. Sidebar cut off (1.3). Batch tiles have beige background + thumbnails + green pills + a dark “Ghi mốc” button each: too many styles in one card.                                                                                                                          |
| `farm-products`                                                 | Table has no sort or pagination; products with 0 variants show “Đang hiển thị” (they can't be bought; show a warning pill). On phones each product is a 9-row key/value card; use a compact card (photo, name, price, stock, status) and move the rest into the detail.                 |
| `farm-batch-detail`                                             | The three tabs “Ghi nhật ký · Xem nhật ký · Tem QR” look like chips, not tabs. The entry form is shown before the journal even when the user came to read. Every journal entry has a “Sửa hoặc xóa mốc …” disclosure: use an overflow menu. Journal photos aren't clickable to enlarge. |
| `farm-profile`, `farm-open-farm`                                | 8 200 px long single form; use sections with a sticky save bar.                                                                                                                                                                                                                         |
| `farm-wallet`, `farm-analytics`, `farm-tourism`, `farm-reviews` | Consistent with the table pattern; P2 only (charts would help analytics).                                                                                                                                                                                                               |

### 3.6 Shipper

`shipper-board`: the most important action per stop, “Nhận hàng và bắt đầu giao”, is an outlined small button **below** the primary-coloured “Chỉ đường lấy hoa”. Make the status action the primary button. The progress bar “0 / 3 đã bàn giao” is an empty grey line. Put the route map first on phones (it's at the bottom). Greeting banner wastes the first screen on a phone.

### 3.7 BQL (moderator, coordinator, finance, super admin)

| Screen              | Findings                                                                                                                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `mod-artisans`      | Greeting banner on a list page. Search box with label but no placeholder. Application card shows a tiny grey empty circle as avatar.                                                                                                                         |
| `coord-plan-detail` | Allocation inputs default to “0” and show three thin capacity bars at 0 %; “Xem gợi ý phân bổ” is a small link that should be a button that fills the inputs. Two summaries (“Tạm tính 0 ₫ · Còn 4.000 cành” and “0 / 4.000 cành · 0 ₫”) say the same thing. |
| `sa-accounts`       | Filters wrap to two rows with one select alone on the second; disabled “Trang trước” is a grey filled block. Phone cards are long key/value lists.                                                                                                           |
| `fin-console`       | Fine but mostly empty; the 2FA notice could be a banner with a button instead of a text link.                                                                                                                                                                |
| All BQL pages       | The “BQL” red stamp in the sidebar is the only role identity; the role colour could carry into the header to make it obvious which console you're in.                                                                                                        |

---

## 4. Libraries worth adding

The project rules prefer self-written CSS; you asked to ignore that for this review. These are small, headless or easily themed, so they keep the brand look:

| Need                                                                         | Library                                          | Why                                                                                                                 |
| ---------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Toasts (1.1)                                                                 | **Sonner**                                       | Action/undo buttons, promise toasts, `unstyled` + `classNames` for brand styling. API checked against current docs. |
| Accessible primitives: dropdown menu, popover, tabs, tooltip, dialog, select | **Radix UI Primitives** or **Base UI**           | Replace hand-rolled popover/disclosure/tab behaviour; consistent focus and keyboard handling; unstyled.             |
| Phone bottom sheets (filters, quick view, cart preview)                      | **Vaul**                                         | Draggable sheets that feel native on phones.                                                                        |
| List/layout animation (1.7)                                                  | **Motion**                                       | `AnimatePresence` for removing cart rows and toasts; only if CSS + View Transitions aren't enough.                  |
| Tables with sort, column visibility, pagination                              | **TanStack Table**                               | Headless; fits the existing `DataTable` and TanStack Query.                                                         |
| Icons                                                                        | **Lucide**                                       | Larger consistent set than the 33 custom glyphs; tree-shaken.                                                       |
| Photo galleries (product, journal, delivery proof)                           | **Yet Another React Lightbox** or **PhotoSwipe** | Zoom, swipe, keyboard; replaces ad-hoc thumbnails.                                                                  |
| Date pickers (tour booking, delivery date, batch log)                        | **React Day Picker**                             | Vietnamese locale; replaces native date inputs that look different per browser.                                     |
| Charts (analytics, price board)                                              | **visx** or **Recharts**                         | For `farm-analytics` / `sa-analytics` and price history.                                                            |

Only Sonner's API was verified for this audit; check each of the others for React 19 support before adopting it.

---

## 5. Suggested order of work

1. **System pass** (1.1 toasts, 1.3 workspace shell and footer removal, 1.2 header, 1.4 button styles, 1.6 currency): touches shared files only, improves every screen.
2. **Money flows** (section 2 items 1–5 and 3.1): cart → checkout → payment → confirmation, plus tour deposit.
3. **High-traffic pages**: product page (gallery, reviews, sticky buy bar), quick view, inbox, notifications, account tabs.
4. **Role consoles**: farm batch detail, farm products on phones, shipper board, coordinator allocation.
5. **Motion and skeletons** last, once layouts are stable.

## 6. Tooling problems found while auditing

- `npm run ui:report` fails when `.env` sets `DEMO_SEED_PASSWORD`: the seed reads it from `.env`, but [capture-ui-report.mjs](../scripts/capture-ui-report.mjs) only reads `process.env` and falls back to `Demo12345`, so every login returns 401. Workaround used: export the variable and run with `--no-build --no-seed`. The farm-staff account is created during the first (failed) run with the other password, so those 6 screens still fail until a reseed.
- The report fakes the SePay QR and map tiles, so it can't be used to judge those visually.
