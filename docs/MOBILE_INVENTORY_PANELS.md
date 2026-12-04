# Mobile inventory panels

At host widths below the existing 760 px desktop threshold, the shared inventory window session uses a single focused panel by default or an opt-in two-panel comparison (stacked on narrow screens). Open-window buttons switch focus without closing other panels. Minimized windows retain the existing restore/close path. Opening a location or revealing a search result scrolls to the panel switcher. Transfer confirmation scrolls into view. Close/minimize and item move controls use larger touch targets; panel body height is bounded to reduce scrolling.

The desktop window geometry, focus order and pinning remain unchanged. Hidden but open destination windows are still eligible in the quantity-confirmation chooser, subject to the same location, allocation, version and travel restrictions. Only mounted panels are physical drop targets; linked world markers remain eligible. No new writer or persistent window state.

The cloud browser regression resizes to 390x844, tests single/compare mode and switching without closing panels, transfers to a hidden open destination using the chooser, verifies server allocation conservation, and checks Arabic RTL width. Domain tests verify focus/minimize selection. These are viewport and mouse-driven automation, not a physical Android touchscreen certification. No public deployment or flag activation.
