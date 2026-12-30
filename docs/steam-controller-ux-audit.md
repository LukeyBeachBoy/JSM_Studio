# Steam Controller keyboard and controller UX audit

17 December 2026 · JSM Evolved · Windows · 0.7.249

The most disruptive failures happened after finding the right control. A shortcut could operate on the whole page, a new page could open underneath its parent, and Down could jump from a mode directly to removal. These failures made it hard to trust the focus ring. The fixes give the focused binding priority and keep editing within the selected input.

## Reproduce the main flow

From Edit layout, use Page Down four times for Trackpads, then ] for the right pad. The route assumes a dual-pad controller, starting on the left. Arrows move focus, Enter accepts, Escape backs out. X and Y perform the footer actions.

1. Move down past Sensitivity, Touch and Click to **Right pad click held**. Its summary shows the four assignments. Enter opens the shifted version of the regular trackpad editor.
2. Move down through When and the mode cards. At the zone row, use X for the next direction. Y opens the binding menu with Rename first. Cancel once, then rename. Both routes should return to that same direction.
3. Down twice reaches **Zone overlay**. Enter lands on **Appears**. Enter, choose Never, then Enter. Back returns to Zone overlay. The preview remains available in the editor even when the game overlay is hidden.
4. Back to the pad, then M and Review changes. Open the renamed zone. For the pad-click shift, the editor should select that direction again. Ctrl+S saves. Save and make live is a separate action.

## Findings and changes

| Area | Observed behavior and outcome |
| --- | --- |
| Zone shortcuts | Keyboard Y reached the binding menu but simulated pad Y reached page-wide More. Focused binding shortcuts now take priority. Rename used to drop focus on Held button. Clear was the first enabled action on the shifted binding. |
| Large window | Down from the leftmost mode card could skip the entire settings column for Remove this mode shift. The shared shifted pad, stick and trigger pages now keep vertical navigation inside their controls first. |
| Small window | Switching pads after scrolling could leave the focused card offscreen. The overlay preview pushed its first control below the fold. Both are now visible at 900 × 600. |
| Overlay | The position editor was behind the shift editor. Never was described as visible. Names came from the base pad even after renaming a shifted direction. The editor now opens above the shift, shows the saved visibility, resolves shifted labels and icons, and starts on visibility. Names, keys and icons toggle with one press. |
| Mode shifts | Pad, stick, trigger and gyro pages show existing shifts with a summary and direct edit action. This removes one page from the usual edit route. The management list still supports add, rebind and removal. Shifted controls reuse the existing editors. |
| Review and save | Go to it previously opened raw text for the renamed direction. Pad-click zone edits now return to the zone. Save and Undo no longer blur ordinary buttons. Ctrl+Y also redoes an edit. |
| Stick touch | The binding was under More or Fine-tune. It now sits beside stick click on supported controllers. Assigned a gamepad button and verified undo, redo and save without losing the row. |
| Action picker | Searching for command or script produced no result. Both now lead to JSM command entry. Tested a configuration filename and a brightness command in the mock editor. No script was run. |
| Gyro and pressure | Changed gyro activation, sensitivity, acceleration, smoothing and an L4 sensitivity shift. Changed left pad sensitivity and right click pressure independently. Trackpads → Fine-tune → Click now puts gyro damping beside trackpad damping. Their strengths are independent. The pressure where damping reaches full strength is shared. Both strengths at 100% suppress both motion sources at full damping. |
| Rear inputs and lighting | Changed L4 to Space, opened R4 Hold and L5 Rename, searched from R5, visited Menu, View, Steam and Quick Access, and bound a light command on a grip. Adjusted grip sensitivity, both release delays and LED brightness. Separated the overlapping low-range grip labels. |
| Haptics | Changed click strength and effect. Traced the pressure-derived click through the mapper's button mask to click feedback. Production-code tests covered press, release, suppression of duplicate pulses and damping. |

## Follow-up fixes in 0.7.249

| Task | Shortcut route and result |
| --- | --- |
| Find a mode shift without knowing its trigger | From Layout, Y → Down → Enter lists shifts across layers for the controller being edited. Each group names the affected input. Each row shows the condition, behavior and layer. Enter opens the editor. Back from the list returns to Mode shifts. |
| Configure lighting | Layout → Y → Down twice → Enter opens Controller light & sounds. This took nine Down presses from R5 before the change. |
| Bind an empty grip | Enter on Left grip, then Enter on Press. The searchable action picker opens immediately. Page Down twice selects Gamepad and focuses A. The output scheme remains available above the buttons. |
| Return from Review | Recognized shifted settings, bindings and zone names route to their pad, stick or trigger editor. A pad zone opens at the affected direction. Deleted shifts, settings without an identifiable side and unsupported keys can still require the source view. |

## Verification boundaries

Navigation used keys and the app's simulated controller button handler, without pointer interaction. The exploratory session used an in-memory copy of a real controller-specific layout with simulated telemetry. Save and reopen used browser storage. The repeatable test uses synthetic profile data and checks both 1440 × 1000 and 900 × 600.

Run `node tests/steam_controller_shortcuts_browser_regression.cjs` with `JSM_TEST_URL` pointing to the local renderer. The test checks the selected direction, cancel and confirm, overlay focus and visibility, review routing, saved label and neighboring bindings.

The installed Windows check used GTA VI with keyboard navigation. It opened the right pad shift, cycled to the right zone, opened and cancelled Rename, verified the hidden overlay, opened lighting and confirmed gamepad focus on A from the empty left grip. The saved profile was left intact. The direction rename, visibility changes and save tests used isolated browser storage. The audit did not exercise every control, the installed Tauri save path, hardware output or in-game behavior.
