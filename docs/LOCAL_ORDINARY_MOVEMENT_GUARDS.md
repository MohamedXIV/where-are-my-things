# Local ordinary movement guards — candidate

Route legacy item dialogs and location-detail container moves through an explicit trip-aware ordinary write boundary. Current trip, item, node and layout checks share one Dexie transaction with the movement. Registered containers require a live single stored allocation and cannot bypass bound geometry by using a legacy dialog. Unlinked location-tree moves remain conservatively gated when trips exist or the subtree includes a spatial binding. Packing and atomic spatial relocation retain their own validated transaction entry points. No hosted database changes. CI pending.

Initial CI #47395695482 passed typecheck/build and cloud job; local regression timed out on incorrectly capitalized button label (actual translation: Confirm Move). Correct selector, preserve #87 regression, re-test combined head.
