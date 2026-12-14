// Page entry for the header account slot (docs/design/ux-spec.md § 6.1).
// Pages that verify the session (Radar, Account) import account-slot.mjs
// again to correct the slot; How it works and Resources only load this file.
import { initAccountSlot } from "./account-slot.mjs";

initAccountSlot();
