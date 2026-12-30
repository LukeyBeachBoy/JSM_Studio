# JSM Evolved 0.7.249 — controller usability test plan

**163 scenarios across 19 areas.** These are proposed acceptance tests for the Windows app. Nothing here is a recorded pass. The scenarios cover the editor, configuration library, runtime and settings. The control log is a starting list for checking individual shortcuts and buttons.

Give the player **only the task** and the necessary starting state. On the first attempt, let them use the app’s own hints. Record the point at which they finish or get stuck. Then check the result, including what should have stayed unchanged, and score the experience independently.

**A clean pass requires all three results** — the player reached the goal, the app behaved correctly and the route was understandable. If Y does nothing but the player finds Rename elsewhere and saves the right name, mark **Reached / App Fail / UX Fail**. Record the broken shortcut even if the workaround is fast.

## Where to start

Use the following short runs on fresh test data. Follow the [run guide](#run-guide) for scoring and the [four-state test](#four-state-test) for the combined layer and click shift. The [control log](#control-log) applies throughout.

| First run | Cases | What it should tell you |
| --- | --- | --- |
| 1. Orientation | N01, N02, N04 | Can I tell what is live, visit every editor tab and get back to the same button? |
| 2. Two variants and a controller | G04, D01, B01, C01 | Can I make Drive distinct from Foot, target only Steam and label an action? |
| 3. Reuse an existing mapping | C04, C05, C09 | Can I transfer a whole input or one action across games and into a specific layer? |
| 4. Driving and right pad click | L01, M01, M03, M04, M05 | Can I find and edit a shift, rename a direction, hide the overlay and override just one zone? |
| 5. Confirm and revisit | E03, S01, Q01 | Can I recognise the layer, review exactly what changed and find it again after restarting? |
| 6. Check actual output | G05, M06, P04, R04 | Do view and apply, overlapping conditions, independent damping and foreground rules really work? |

The first five runs use the editor. The sixth requires the mapper or a controlled replay through it. Each ID stands alone unless the scenario itself asks for an end-to-end journey. Use throwaway copies throughout.

## Scenario index

| Area | Scenarios | First | All |
| --- | --- | ---: | ---: |
| [Navigation](#area-n) | Find your way around without a mouse | 3 | 10 |
| [Games](#area-g) | Create and manage configurations for one game | 2 | 10 |
| [Bases & imports](#area-i) | Reuse a base, import and inspect a file | 0 | 7 |
| [Controller layouts](#area-d) | Choose between shared, model and device layouts | 1 | 9 |
| [Bindings](#area-b) | Map everyday buttons and advanced actions | 1 | 11 |
| [Labels & copying](#area-c) | Name actions and move bindings between configurations | 4 | 10 |
| [Save & review](#area-s) | Prove what was saved, applied and recoverable | 1 | 10 |
| [Layers](#area-l) | Create, activate, stack and retire layers | 1 | 9 |
| [Mode shifts](#area-m) | Use mode shifts alone and inside layers | 5 | 10 |
| [Trackpads](#area-p) | Tune Steam Controller trackpads, click and haptics | 1 | 8 |
| [Gyro & tilt](#area-y) | Set up aiming, motion output and calibration | 0 | 8 |
| [Sticks & triggers](#area-t) | Configure capacitive sticks and analogue triggers | 0 | 7 |
| [Menus](#area-v) | Design and use wheels, grids and hotbars | 0 | 9 |
| [Grips & feedback](#area-e) | Configure grip sensors, lighting and sound | 1 | 6 |
| [Switching](#area-r) | Switch profiles, slots and global controls | 1 | 9 |
| [Keyboard](#area-k) | Type from the controller and restore input ownership | 0 | 5 |
| [Settings](#area-h) | Change app-wide settings without damaging game settings | 0 | 10 |
| [Help & diagnostics](#area-f) | Ask for help, test output and recover from problems | 0 | 9 |
| [Full journeys](#area-q) | Combine everyday tasks and deliberately look for UX defects | 1 | 6 |
| **Total** | | **22** | **163** |

**Round** — First covers the 22 priority cases above. Full adds 115 regular scenarios. Edge adds 26 boundary, failure and recovery cases.

**Evidence** — Editor uses the installed app. Mapper needs an output trace or replay. Device requires hands-on hardware. Lab uses a controlled test environment. Keep keyboard, simulated controller and physical controller observations separate.

Use arrows, shortcuts or controller input only. Any route requiring a mouse, programmatic focus or external configuration edit fails the in-app task. Each UX column supplements the [common checks](#common-checks) for focus, feedback, legibility, recovery and effort.

<a id="area-n"></a>

## Find your way around without a mouse

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **N01**<br>First<br>Editor | Open JSM with no gamepad connected. Tell me what is live, what you can edit and which controller it targets. | Name the live profile and slot, selected layout, connection status and next action to edit. | Home agrees with saved state. Offline edits are available. Live testing cannot report input from a missing device. | A new user can tell “Steam Controller selected” from “Steam Controller connected” without opening Settings. |
| **N02**<br>First<br>Editor | Open Layout. Visit Buttons, Sticks, Triggers, Trackpads, Gyro, Menus and Layers, then return Home. | Each tab has accepted a focus move and Home is back on the same game. | One tab step changes exactly one page. No page transition edits a value or applies a profile. | The selected tab stays apparent, the ring enters content predictably and Back never strands focus in the header. |
| **N03**<br>Full<br>Editor | Visit Games, Bases and Auto-switch. Then reach the last Settings category and return to the editor. | Reopen the original input after visiting About & credits. | Library tabs and Settings categories respond to their advertised controls. The edit target is unchanged. | The hints teach the change from tabs to categories. The selected rail item scrolls into view. |
| **N04**<br>First<br>Editor | From a rear button open Hold, choose an action family and open its options. Back out one level at a time. | The same rear button has focus with the original list position. | Each Back closes exactly one surface. No selection, value or unsaved count changes. | The ring stays inside the topmost surface. At each step you can predict where Back will land. |
| **N05**<br>Full<br>Editor | Find “gyro”, open a result, then search for a game. Recover from a nonsense query. | Reach both intended results and dismiss the empty search. | Page and configuration results open the right destinations. Clearing restores results. Cancelling leaves the live game alone. | Search is reachable from the pad. Text entry owns letters, arrows and Back. Empty results explain how to recover. |
| **N06**<br>Full<br>Editor | Find an unused input, then a labelled one. Filter by what a held button changes and clear the filters. | Point to the labelled row and return to the full layout. | Show unused, search, picture choices and modifier filter give the expected set. A trigger with only a shift still counts as used. | Active filters are obvious. Clearing is possible without guessing why controls vanished. |
| **N07**<br>Full<br>Mapper | Find R5 by pressing it, then identify the other connected pad. | The selected input and second device are correctly named and capture is off. | Only a fresh press on the intended device counts. Identifying never also binds or executes the button. | Listening, cancellation, timeout and the resulting selection are evident. A held key cannot accidentally accept the next screen. |
| **N08**<br>Edge<br>Editor | Hold a direction through a long list, reverse at the end and open a value near the bottom. | Stop on the intended row, adjust one step, cancel and regain that row. | Repetition stops on release. No skipped dialog, duplicate acceptance or delayed edit occurs. | The ring stays within the viewport, never hides behind the footer and follows a sensible neighbour after wrapping. |
| **N09**<br>Edge<br>Editor | From a partially filled grid, open an interior item, a far edge and the last item. Repeat with one action unavailable. | Reach each item’s remaining actions and cancel to that same item. | The chosen item stays selected while moving to actions. Disabled choices cannot act on a neighbour. | Every available action has a discoverable path without moving selection through another item. |
| **N10**<br>Full<br>Editor | Compare a short Menu press with a hold on a disposable dirty draft. Cancel a hold before it completes. | See Options on tap, the original draft after early release and a single completed action on full hold. | Tap does not save. Aborted hold leaves data alone. Full hold performs the advertised save and activation once. | Progress, the hold action and its consequences are visible before commitment. No second menu opens on release. |

[Scenario index](#scenario-index)

<a id="area-g"></a>

## Create and manage configurations for one game

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **G01**<br>Full<br>Lab | Start with an empty library and no pad. Defer optional setup and create a first blank layout without a game. | A named blank layout reopens in the library. | There is one new file, no accidental auto-switch rule and no change to protected defaults. | The empty state suggests a next step. Optional permissions and device prompts can be declined without a dead end. |
| **G02**<br>Full<br>Editor | Create “Harbor Foot” for the test game from a base. Inspect all bindings, go back a step, then finish. | Reopen Foot from Harbor’s game card and identify its base. | The chosen game, name, base, slot choice and auto-switch preference survive Back. Only one configuration is created. | A novice can predict what the template sends and whether creation will make it live before confirming. |
| **G03**<br>Full<br>Editor | Use the executable browser, cancel it, then choose a local test executable. Cancel the wizard at its last step. | Return to the starting game with no new entry. | Neither cancellation creates files, rules or slot assignments. No executable launches. | The file chooser and wizard can both be escaped using keys. Back and Cancel communicate different scopes. |
| **G04**<br>First<br>Editor | Duplicate Foot as “Harbor Drive”. Give Drive a distinct R4 binding and put both under Harbor. | One game card offers both variants. Reopen each and read back its R4 action. | Drive has its own saved content. Foot, its base and its automatic launch rule are unchanged. | Duplicate, Game group and Auto-switch are distinguishable. The two variants are recognisable without opening both editors. |
| **G05**<br>First<br>Mapper | While Foot is live, view Drive, back out, then deliberately apply Drive and switch back. | Foot is live again after an observed interval with Drive live. | Viewing alone leaves mapper output on Foot. Applying selects only the named member. A second game remains unchanged. | Home and Library distinguish View from Apply, and show both the game and exact configuration when choosing. |
| **G06**<br>Full<br>Editor | Link an existing ungrouped profile to Harbor, then move it to the second game without changing launch rules. | The two cards show the correct members and counts. | No profile is duplicated, deleted or applied. A paused or active executable rule retains its target unless explicitly changed. | Game membership and foreground matching are explained separately. A conflicting link is disclosed before change. |
| **G07**<br>Full<br>Editor | Rename a configuration referenced by a slot, Auto-switch and Hold to swap. | The new name opens from Library and resolves from each of the three references. | Content is unchanged. No stale old-name entry remains. Any reference that cannot follow is explicitly reported. | The rename prompt says what follows the new name. Focus returns to the renamed member. |
| **G08**<br>Edge<br>Editor | Try a blank, invalid and already-used name, then a long valid name with accents. | The valid name reopens once and both previous profiles are intact. | Invalid names cannot overwrite files or create phantom list rows. The valid name round-trips exactly. | A message beside the field explains how to fix each error. The meaningful difference between similar names is readable. |
| **G09**<br>Full<br>Editor | Replace Harbor’s artwork with a local image, then restore its previous choice. | Home and Library show the same restored artwork. | Only Harbor changes. Removing the custom choice leaves the source image, configurations and rules intact. | The preview identifies the game concerned. Missing artwork has a readable fallback. |
| **G10**<br>Edge<br>Editor | Try deleting a disposable linked variant. Cancel once, then confirm after checking dependencies. | The unwanted copy is gone or a named dependency correctly prevents deletion. | Cancel changes nothing. A permitted deletion preserves siblings and leaves no silently redirected slot or rule. | The dialog names the exact variant and affected references. The safe choice is first and focus returns to a surviving item. |

[Scenario index](#scenario-index)

<a id="area-i"></a>

## Reuse a base, import and inspect a file

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **I01**<br>Full<br>Editor | Inspect a built-in base or protected default and make your own editable copy. | An editable personal copy reopens alongside the protected original. | The original cannot be renamed, overwritten or deleted. Changing the copy has no effect on existing users of the original. | The reason for protection and the way to customise are both visible where the user first tries to edit. |
| **I02**<br>Full<br>Editor | Give Foot and Drive an editable base. Override Jump in Drive, then change Jump in the base. | On reopening, Foot follows the new Jump and Drive retains its own Jump. | Only inheriting configurations change. Binding sources and Settings origin point to the owning files. Resetting the override restores inheritance. | The base identifies affected games before saving. Inherited, overridden and explicitly empty values are distinguishable. |
| **I03**<br>Full<br>Editor | Change Foot’s base while keeping a local rear binding. Compare the effective layout before and after. | Foot uses the second base and the local binding survives reload. | Only inherited settings follow the new base. The previous base and all other games stay intact. | The preview explains what follows a base and what stays local. A return path is clear. |
| **I04**<br>Full<br>Editor | Import a trusted JSM text fixture with comments, a named action and an unfamiliar setting. Repeat with the same name. | Open the imported variant and resolve the name conflict safely. | Recognised mappings survive save. Unrecognised content is preserved or explicitly flagged. Existing library files are never silently overwritten. | The app distinguishes the imported copy from the original path and explains any conversion loss. |
| **I05**<br>Full<br>Editor | Preview a Steam Input layout containing an action set, a layer and an unsupported action. Cancel, then import. | Open the created configurations and locate both the converted binding and the reported omission. | Preview and cancel create nothing. Final output matches the conversion report and leaves the VDF intact. | The report distinguishes carried, approximated and skipped actions with enough detail to repair one. |
| **I06**<br>Edge<br>Lab | Load a malformed file and a profile with a missing or circular base reference in isolation. | A useful diagnosis appears and a known-good configuration opens afterward. | No freeze, recursive load, silent blank replacement or change to the live profile occurs. | The message names the failing file or reference, points to repair and offers a safe exit. |
| **I07**<br>Full<br>Editor | From a disposable profile open its folder and direct file editor. Change one recognised value and cancel a second edit. | The visual editor and saved file agree on the first change only. | The correct file is shown. Comments, labels, scoped settings and unrelated lines survive. No unsaved draft is silently replaced. | Direct editing is marked as advanced. There is a keyboard route back with a clear save or discard boundary. |

[Scenario index](#scenario-index)

<a id="area-d"></a>

## Choose between shared, model and device layouts

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **D01**<br>First<br>Editor | Give the shared layout South = Space. Override it with Enter only for Steam Controller. Inspect another controller. | After reopening, read Enter on Steam and Space on both Shared and the untouched pad. | Only the Steam override differs. The second pad inherits the shared output. The original shared binding still exists. | Before saving, the user can say exactly who gets Enter. Changing the diagram alone cannot silently change the edit scope. |
| **D02**<br>Full<br>Editor | Change shared South to Tab after creating the Steam override. Change an unoverridden bumper too. | Read back Steam South = Enter, other South = Tab and the new bumper on both. | Shared edits propagate only where inherited. Selecting a layout for inspection does not erase its overrides. | The origin of each value is visible and the UI explains why the two South bindings differ. |
| **D03**<br>Full<br>Editor | Prepare a Steam layout while disconnected. Switch away and return before saving. | The Steam layout reopens with its pending edit and is still available after save. | Switching targets finalises the value in its original scope. Offline editing does not simulate a connected device. | Saved disconnected layouts are identifiable. No controller is required to review an existing override. |
| **D04**<br>Full<br>Mapper | Connect two controllers of the same model. Identify one, change only that device and reverse the connection order. | The chosen physical device alone has the new action after reconnecting. | Device identity survives reordering. The sibling keeps its model or shared default. The identification press does not also navigate. | The two entries are distinguishable by device and status. Focus never follows a new arrival into the wrong edit target. |
| **D05**<br>Full<br>Editor | Adapt a two-pad configuration to a single-pad controller. Try the left and right sources, then move one unavailable command. | The single pad uses the selected source and a supported button has the moved action. | Both original Steam pad layouts, their shifts and the shared binding survive. Only the single-pad layout changes. | Unsupported controls are explained with a way to reuse their actions. The selected source is clear before switching. |
| **D06**<br>Full<br>Editor | Give one controller a regular gamepad layout while another keeps mixed mouse and gamepad controls. | Both layouts reopen with their own expected mappings. | Pass-through is confined to the specified target. Unrelated game profiles and other device variants survive. | The user can distinguish the physical layout from the virtual device the game sees and anticipate replacement scope. |
| **D07**<br>Full<br>Editor | Reset only the Steam layout. Choose Keep first, then reset and undo. | The Steam override reappears after Undo and shared data is intact. | Keep makes no changes. Reset removes only that variant and exposes the correct fallback. Undo restores labels, layers and shifts too. | Confirmation names the controller and change count. Keep is initially focused and Undo is visible. |
| **D08**<br>Edge<br>Mapper | Disconnect the selected pad halfway through a numeric edit while a second pad remains connected. | Finish or cancel the pending value, reconnect and inspect both devices. | The second pad never receives the partial edit. The original target remains recoverable and no phantom device appears. | The connection change is obvious without stealing input. The user can see which target still owns the draft. |
| **D09**<br>Full<br>Editor | Set up an Azeron Cyborg layout alongside Steam. Set a default stick direction, then override it for one game. | The Cyborg shows its own key and stick settings in both games and the Steam layout is unchanged. | The game override wins only there. Model defaults apply where inherited. Controller-specific inputs are mapped to the correct device. | The diagram, control names and available tuning change with the hardware. Global defaults are clearly distinguished from this game. |

[Scenario index](#scenario-index)

<a id="area-b"></a>

## Map everyday buttons and advanced actions

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **B01**<br>First<br>Editor | From Layout, map the unused left grip to Xbox A. Then reopen it to change it to B. | The grip shows B after save and reopen. | Empty and populated inputs use the same action catalogue. The change replaces A exactly once. Right grip stays empty. | An empty Press opens the picker in one confirmation. Gamepad focuses A before output setup. Editing lands on the current action. |
| **B02**<br>Full<br>Editor | Give L4, L5, R4 and R5 four distinct actions. Change only the third from the diagram. | Read back all four on Layout and Buttons. | The same four physical inputs agree in both views. The third edit leaves the other three intact. | Mirroring and left/right labels are unambiguous. Back returns to the edited paddle without a full-page climb. |
| **B03**<br>Full<br>Editor | Map a face button, bumper, D-pad direction, View, Menu, Steam and Quick Access using supported choices. | Review each assignment or identify the exact reservation preventing it. | Ordinary actions persist. Reserved inputs disclose their owner and cannot be silently stolen from global controls. | The user can reach the reservation or owner from the blocked row. Editing a Menu binding does not open app Options. |
| **B04**<br>Full<br>Editor | Find a keyboard key, mouse wheel, gamepad button, menu, layer, controller action, profile and JSM command without knowing internal names. | Reach one selectable example per family and return with the draft unchanged. | All eight families open. Search finds relevant results, including command or script entry. Back and clear restore the picker. | Each family can be found from visible choices. Search works with everyday terms. No unexplained second catalogue is required. |
| **B05**<br>Full<br>Editor | Capture a key, then build Ctrl + F. Cancel a second capture using the advertised exit. | Reopen the binding and read the complete combination. | The shortcut belongs to one activation. Capture consumes the intended key only. Cancel never records Escape or navigates behind the picker. | Listening and combination building look different. Each has a visible finish and escape route. |
| **B06**<br>Full<br>Mapper | On a spare button compare tap, hold and double-tap. Separately test release. Use separate setups for incompatible gestures. | Observe each intended event in an input log, including a press just either side of the hold threshold. | Each gesture produces its configured result with no stray tap on a hold, duplicate release or stuck output. | The timing window, trigger and event are understandable without reading command syntax. The test view identifies the chosen gesture. |
| **B07**<br>Full<br>Editor | Make one press send two actions. Move only the second to Hold, duplicate it and remove the duplicate. | The reopened button has one Press and one Hold with the intended outputs. | No sibling is lost or silently converted. Duplicate and remove apply to the selected command. Undo restores one operation at a time. | The selector shows which command is being edited and whether Remove affects an action or the entire input. |
| **B08**<br>Full<br>Mapper | Compare normal, send once, toggle, turbo and cycle on disposable buttons. | Observe a single pulse, a latched pair, timed repeats and a cycle through three named steps, then stop all outputs. | Only configured behaviours repeat or latch. Turbo respects the chosen interval. A three-step cycle wraps to the first. | Incompatible choices explain why. Units and step order are visible. A way to stop a latch is obvious. |
| **B09**<br>Full<br>Mapper | Use a held modifier with South, a simultaneous pair and a stick diagonal. Compare each with pressing either input alone. | The event log distinguishes the intended combinations and normal presses. | The modifier affects only its target. The pair respects its timing window. The diagonal is reachable and release leaves nothing down. | The app distinguishes “while held” from “at the same time”. Both ends of the relationship can be traced. |
| **B10**<br>Full<br>Editor | Set virtual output to Off, attempt a gamepad binding, then select Xbox and compare PlayStation output. | The chosen scheme and binding are clear after reopening. | An unavailable output is explained. Changing scheme updates relevant labels and capabilities without silently rewriting keyboard actions. | The output choice is reachable from the picker and its scope is clear. Whole-controller binding is distinguishable from selecting one button. |
| **B11**<br>Full<br>Editor | Find a light command, edit a supported parameter and inspect how a trusted configuration or script would be invoked. Cancel before use. | A valid light action reopens with its parameter and the other action was never executed. | Invalid values are rejected or visibly bounded. Browsing and searching do not execute commands, scripts or profile switches. | The UI distinguishes built-in actions, loading a file and raw command entry. Missing script support is described honestly. |

[Scenario index](#scenario-index)

<a id="area-c"></a>

## Name actions and move bindings between configurations

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **C01**<br>First<br>Editor | Label R4 “Interact”. Give its Hold action the distinct name “Open boot”. | Reopen both labels and identify the physical button and actual outputs. | The input name and action name survive independently. Renaming never changes key, trigger, behaviour or profile. | The prompt identifies what is being named. The user can see the friendly name alongside the underlying action. |
| **C02**<br>Full<br>Editor | Name the middle action of a three-action Press. Cancel a rename, move the action, then remove its name. | After reopening, the intended action has its default description again. | Cancel leaves all names untouched. The name follows its intended action or any reset is disclosed. Neither neighbour acquires it. | Fine-tune identifies the selected command. The user need not guess which of three identical Rename hints applies. |
| **C03**<br>Edge<br>Editor | Enter “Éclairage 夜 2” and a long name using text entry. Correct a typo, cancel, then confirm. | The accepted spelling is legible on reopening. Cancel retained the earlier name. | Supported text survives save. Unsupported characters or limits are explained. Navigation letters entered as text cause no shortcuts. | Caret, delete, space and confirmation are reachable. A long label remains distinguishable at 900 × 600. |
| **C04**<br>First<br>Editor | Copy Foot R4 with Tap = E and Hold = F into empty Drive L5. Stay in the same app session. | Reopen Drive and read both gestures on L5. Reopen Foot to check R4. | Exactly the two editable actions arrive with their activation and behaviour. Source, adjacent inputs, other controller and live selection stay intact. | The clipboard survives the profile switch. Source, destination and count are evident. Rebuilding the binding by hand fails this task. |
| **C05**<br>First<br>Editor | Copy only Hold = F from Foot into another game whose R5 already sends Tap = Q. | The target has Q on Tap and F on Hold after reload. | The source Tap and unrelated actions do not travel. The existing target action and its label survive. Source files are unchanged. | Copy one and Copy everything are distinguishable before pasting. The user can predict whether the operation adds or replaces. |
| **C06**<br>Full<br>Editor | Copy two ordinary Press actions onto a button that already sends Space. Undo once, redo and save. | The original Space and both added actions appear exactly once after reload. | Ordinary Press actions append. Undo restores the previous set without touching another button. Redo does not duplicate entries. | The before and after counts and existing content are visible. A surprising merge is a UX failure even if all outputs survive. |
| **C07**<br>Full<br>Editor | Paste the same binding into two inputs on different pages. Clear the clipboard and try a third. | The first two targets retain their copies and the third is untouched. | Pasting is reusable until cleared. Empty Paste is unavailable and cannot execute later when a sheet opens. | Clipboard state remains apparent across pages. Clear cannot be mistaken for clearing the selected input. |
| **C08**<br>Edge<br>Editor | In separate trials, try copying a named chord, a menu opener and a layer switch to a profile missing the referenced objects. | Either verify the intended result after resolving dependencies or stop at a clear refusal and mark the transfer unmet. | Only supported items transfer. No silent loss, accidental link to a same-named object or change to the original. Record any unmet transfer as a gap. | Before committing, the user can distinguish copied commands from excluded labels, icons and dependencies. A blocked copy gives a useful reason. |
| **C09**<br>First<br>Editor | Copy a binding from Shared in Foot to the Steam-only Driving layer in Drive. | After reload the new binding appears only in the selected destination layer and controller. | Shared Drive, Steam Default, Foot and other controller layouts match their baselines. Undo affects only the paste. | The destination profile, controller and editing layer remain identifiable while the clipboard is active. |
| **C10**<br>Full<br>Editor | Move gyro tuning from Foot to Drive, undo it, then try pasting unrelated text. | Drive’s original tuning is restored and invalid paste reports a useful error. | The first paste replaces only advertised gyro and tilt settings. Pad, stick, output and button settings are preserved. Invalid data changes nothing. | Replace versus append is explicit. Gyro tuning is clearly separate from the button clipboard. Undo is easy to find. |

[Scenario index](#scenario-index)

<a id="area-s"></a>

## Prove what was saved, applied and recoverable

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **S01**<br>First<br>Editor | Change a binding, a display name, gyro speed and a shifted zone across two layers. Review before saving. | Match all four intentions to their old and new values and name the affected layout and layer. | Every edit is represented, including the label. Related diffs may group. No unrelated controller or inherited setting appears modified. | The user can explain the changes in plain language without opening source. The newest change and undo target are identifiable. |
| **S02**<br>Full<br>Editor | From Review, revisit a renamed shifted zone, a trigger shift and an advanced gyro value with a known editor route. | Land on the correct input or setting in the correct controller and layer for each change. | The right zone is selected, the correct trigger editor opens and the gyro route reaches its owning group. Removed or unsupported keys have a safe fallback. | Go to it matches its breadcrumb. Supported edits never dump the user into raw text or send focus behind a dialog. |
| **S03**<br>Full<br>Editor | Change two buttons. Revert only the first, undo that revert, redo it and examine History. | Only the second change remains. Reopen after saving to confirm. | History and dirty state agree after every step. Adjacent edits survive. Undo and redo act once even after a tab change. | The user can tell Undo last from Revert this and Discard all. Focus remains on a useful row after a change disappears. |
| **S04**<br>Full<br>Editor | With a dirty draft, try changing game. Cancel first, then repeat separately with Save and Discard. | The requested game opens only after a decision. Reopen the source after each branch. | Cancel keeps the draft intact. Save persists only the intended draft. Discard restores the last saved state. No history leaks across games. | The warning names the departing profile. The safe route is obvious and there is no second contradictory prompt. |
| **S05**<br>Full<br>Mapper | While Foot is live, edit unslotted Drive. Save Drive without switching. Then deliberately make it live. | Drive reopens with the change and its output is observed only after activation. | Save updates Drive on disk. Foot remains live until Make live. Active output then matches the saved Drive binding. | Saved and live have independent indicators. The next action tells the user which profile will become active. |
| **S06**<br>Full<br>Mapper | Try a changed binding with Make live without saving. Restore the saved version. | Observe the temporary output, then the original output after explicit restoration. | The library file is unchanged by temporary application. A separately managed live snapshot may change. Restoring replaces it and leaves no hidden draft. | The user can tell a temporary live change from a durable save and can find how to return to the saved version. |
| **S07**<br>Full<br>Editor | Change an advanced numeric field and immediately Save as copy before moving focus. Reopen both versions. | The copy contains the final typed value and the original retains its old one. | The last in-progress number is committed once, including edits from other layers. References to the source do not silently migrate. | The new name, saved destination and which copy is open are obvious. No blur or extra key is required to commit the number. |
| **S08**<br>Full<br>Mapper | Use Test it on an unsaved draft, then exit by the advertised shortcut. Repeat with no controller. | Normal editing resumes at the same input and the original live mapping is back. | Testing temporarily uses the draft. It never writes the library. Offline mode explains why Test is unavailable without discarding changes. | Testing is unmistakable, the exit is always visible and normal mapped inputs cannot accidentally edit the page. |
| **S09**<br>Full<br>Mapper | Adjust Home Quick tune on the clean live profile. Repeat with an unrelated pending change. | The clean speed settles and persists. The existing draft remains separately reviewable. | Rapid nudges settle on the final value. A dirty draft is never silently saved or applied by the shortcut. | The screen describes when the edit goes live. If Quick tune is restricted, the reason and full editor route are visible. |
| **S10**<br>Edge<br>Lab | Simulate a failed write, then separately a successful save followed by failed application. Retry once. | After recovery the intended file and running output match and no extra copy exists. | Write failure leaves the prior file intact and draft recoverable. Apply failure never reports Live. Retry performs only the needed work. | Each error identifies the failed stage and next action. No indefinite spinner, vanished focus or false success. |

[Scenario index](#scenario-index)

<a id="area-l"></a>

## Create, activate, stack and retire layers

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **L01**<br>First<br>Editor | Create “Driving” with an icon and change only R4 to H for Horn. Select Default, then return to Driving. | Both views reopen with their own R4 and the same inherited R5. | Only R4 is overridden. Selecting the editing layer does not activate it. The saved card reports the change even before an activator is added. | Editing layer and active layer are distinguishable. An unassigned layer tells you how to turn it on. |
| **L02**<br>Full<br>Mapper | Make L4 hold Driving. Press R4 before, during and after the hold. | Observe E, then H, then E in order with the layer indicator returning to Default. | No extra default R4 output leaks while Driving is held. A separate direct L4 action, if configured, behaves as listed. | The activation summary names L4 and says how to exit. Temporary layer feedback matches the actual transition. |
| **L03**<br>Full<br>Mapper | Set Driving to toggle, then try distinct Turn on and Turn off buttons. | A toggle round trip and an explicit on, on, off sequence both finish at Default. | One toggle per fresh press. A second Turn on is idempotent. Turn off deactivates the layer without deleting its settings. | The user can distinguish a toggle from two persistent commands and from deleting a layer. |
| **L04**<br>Full<br>Mapper | Give Driving a second activator and make one work only while a modifier is held or when released. | Demonstrate the valid and invalid gestures and return to Default. | An unmet condition never activates the layer. The other trigger still works. A release-only action fires once on the correct edge. | The card lists all triggers and conditions. Editing one does not look like replacing the entire activation list. |
| **L05**<br>Full<br>Editor | In Driving, clear an inherited Jump action. Then restore inheritance and change Jump in Default. | First see the action explicitly empty, then see the new Default binding in Driving. | Clearing suppresses inherited output. Use Default removes the override. Other Driving changes remain intact across save. | “Send nothing” and “Use Default” describe different consequences. The change list explains the source of each value. |
| **L06**<br>Full<br>Editor | Rename Driving, change its icon, reorder it and open its list of changes. Follow an entry into the editor. | The renamed layer opens on the correct input and existing triggers still point to it. | Order changes presentation without breaking references. A duplicate or reserved name cannot obscure Default. Unrelated layers stay intact. | The selected layer stays in view after moving. List order is distinguishable from runtime precedence. |
| **L07**<br>Full<br>Mapper | Turn on Driving, then Map. Give both an R4 override and Map a unique bumper. Reapply Driving, remove Map, then reverse the order. | Record the expected winner and the independent bumper after each transition. | Last newly activated persistent layer wins a conflict. Reapplying an active layer does not reorder it. Removing and reapplying puts it on top. | The live stack and the visible winner agree. A user can diagnose why an existing mapping appears masked. |
| **L08**<br>Full<br>Mapper | Hold a temporary Radio layer over persistent Driving. Remove Driving while it is masked and release Radio. | Default returns without restoring the removed Driving layer. | Held Radio wins while down. Removing a named lower layer leaves the upper active. Releasing clears only the remaining hold. | The UI identifies both layers and gives an unambiguous indication of which removal will occur. |
| **L09**<br>Edge<br>Editor | Delete a disposable layer with two triggers and overrides. Cancel first, then confirm and undo. | The layer, two activators and override all return after Undo. | Cancel is lossless. Delete leaves no orphan switches and never removes Default. Undo restores exactly that layer. | The dialog identifies what is lost, starts on a safe choice and returns to a sensible card when the target disappears. |

[Scenario index](#scenario-index)

<a id="area-m"></a>

## Use mode shifts alone and inside layers

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **M01**<br>First<br>Editor | From a mixed configuration, find which condition turns the right pad into a directional pad without opening each input. | Point to the condition, affected input, behaviour and layer, then open the correct editor. | The list groups by affected input. Four zone assignments count as one shift. The selected controller and layer match the editor. | From Layout, Y, Down, Enter reaches the list. Back restores its opener. The user need not know which button to search for. |
| **M02**<br>Full<br>Editor | Recreate the GTA VI pattern on a clean Steam layout. Touch aims with the mouse. Clicking exposes four directions. | After reopening, all four named directions are in the click shift and normal touch still says Mouse. | The click condition is on the right pad. It uses four-way zones and the intended click rule. The left pad and normal mouse settings survive. | The normal and shifted pad share the same mode cards, detail pages and navigation. The shifted context remains visible throughout. |
| **M03**<br>First<br>Editor | On the four-way click pad, change only the right direction’s name to “Radio”. Cancel once, confirm, revisit from Review and save. | Review lands back on the right direction. After saving and reopening, that direction reads Radio. | Only the right label changes. Its key and the other three directions are identical. Keyboard and simulated controller Y both reach Rename. | X advances the zone. Y acts on that zone before page-wide More. Rename opens above its parent and both cancel and confirm return to the right zone. |
| **M04**<br>First<br>Editor | Keep all four click actions but make the directional pad invisible in game. Change the preview position and restore it. | The shifted pad says Hidden in game after reload and its editor still previews the four actions. | Never persists for that shift only. Preview labels match the shift. Other menus and overlays keep their position and visibility. | From the zone row, two Down presses reach Zone overlay. Enter visibly focuses Appears. No hidden dialog or alternate detailed route is needed. |
| **M05**<br>First<br>Editor | In Driving only, change the right-click top zone to Horn. Compare it with the top zone in Default. | After reopening, the same click condition shows Horn in Driving and Focus in Default. | The changed layer is listed separately. Unmodified inherited shifts are not duplicated. Neither base touch nor the other three directions change. | Both layer and condition remain identifiable. Opening the Driving entry cannot silently take the user to Default. |
| **M06**<br>First<br>Mapper | With Driving on L4 and the click shift on the right pad, run the four-state test in the guide. Release in both orders. | Every state matches the four-state guide. After both release orders the pad is back to ordinary aim. | Each fresh gesture has exactly the intended output. Releasing one condition preserves the other. No stuck key, duplicate command or hidden overlay appears. | A user can predict the result from the layer and shift summaries and tell why the same pad changes function. |
| **M07**<br>Full<br>Editor | Reuse one held button to change a stick, a trigger and gyro. Add a separate change on release. | Open each from the shift list, edit one setting per target and reopen. | Each supported target and condition remains distinct, including released versus held. Shared tuning alone never invents left and right shifts. | Each destination uses the normal detailed controls for that input. Unsupported nesting is unavailable with an explanation. |
| **M08**<br>Full<br>Editor | Retarget a shift from L5 to R5, then remove just the stick shift that shares R5 with another input. | Only the intended shift is absent and the other R5 shift is still editable. | Retargeting moves its bindings, settings and associated presentation. No obsolete trigger remains. Removal leaves the other target intact. | A conflict is disclosed before replacement. Remove names both condition and affected input. It is not the first accidental Down target. |
| **M09**<br>Full<br>Editor | Use Bring in chords to move one button’s existing chords and shifts into a new layer. | The button now holds the new layer. Its prior effects appear once in the layer’s change list. | Existing bindings, settings, labels, icons and overlay placement survive migration. Unrelated triggers and imported sources remain untouched. | The action explains move versus copy, identifies the button and effect count and offers a way back. |
| **M10**<br>Edge<br>Editor | Index shifts containing a menu segment, a double press, shared sensitivity and a released condition with multiple layers. | Count the actual changes by affected input and open the released entry. | A right-stick segment belongs to the right stick. Self-double-press and shared tuning create no phantom shifts. Unchanged inheritance appears once. | The list gives a useful summary instead of internal keys. Similar entries differ visibly by layer or hold state. |

[Scenario index](#scenario-index)

<a id="area-p"></a>

## Tune Steam Controller trackpads, click and haptics

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **P01**<br>Full<br>Editor | Use the right pad for mouse look with different horizontal and vertical speeds. Give the left pad four zones. | Switch sides twice and reopen both with the intended modes and values. | The right speeds and left zones persist without overwriting each other. A genuinely shared setting is marked as shared. | Side, mode and current value stay visible. Switching sides after scrolling brings the new ring into view. |
| **P02**<br>Full<br>Editor | Give right touch and right click different actions. Set a quick-click window and inspect the two-stage behaviour. | Reopen the two actions and explain what a fast click versus sustained touch will do. | Each action retains its own trigger. Changing the timing does not convert an ordinary click binding into a mode shift. | Touch, click, mode shift and shared timing have distinct descriptions. A user can predict the result before testing. |
| **P03**<br>Full<br>Editor | Make a lighter right click using pressure 0.20, reset to the hardware switch, then restore 0.20. | Right reads 0.20 after reopening and the left threshold matches its baseline. | Zero means hardware click. A custom pressure edits only the chosen pad. Damping threshold and feedback intensity do not silently change. | Units and the direction of adjustment are explicit. The meter distinguishes estimated hardware click, configured click and full damping. |
| **P04**<br>First<br>Mapper | With a mouse pad and gyro mouse active, try gyro-only damping, pad-only damping and both at 100%. | At full damping, observe pad only, gyro only, then neither. Release restores both. | Replay each motion source separately. The shared pressure point affects both strengths as configured. Clicking still sends its own action once. | Both strengths are findable from Click and labelled independently. The common pressure setting cannot be mistaken for two thresholds. |
| **P05**<br>Full<br>Mapper | Use the lighter click with one click pulse and a different release effect. Replay a pressure ramp, hardware click, release and repeat. | The event trace shows one configured click and one release per cycle, then silence with feedback Off. | Software crossing and hardware click do not double-fire. Re-arming works. The chosen pad and intensity reach the feedback request. Preview sends no gameplay action. | Press, release, side and Off can be told apart. The user can preview feedback without inadvertently firing a binding. |
| **P06**<br>Full<br>Editor | Tune small-motion filtering, lift-off guard and trackball glide. Edit a custom acceleration curve, then unlink it from gyro. | Reopen the chosen settings and compare the independent pad and gyro curves. | Rest radius, movement threshold, glide and smoothing remain distinct. Linking has the stated direction. Later pad edits after unlink leave gyro unchanged. | Graphs identify axes and units. The preview explains which motion is filtered and which settings affect both inputs. |
| **P07**<br>Full<br>Editor | Map a pad to a bounded screen area, change fit and rotate the right pad independently. Try touch-stick directions on the other pad. | The saved area, rotation and opposite touch-stick assignments reopen correctly. | Preview bounds agree with stored values. Per-game rotation overrides the global choice only where set. Other pad directions survive. | A visible preview follows keyboard adjustments. Corners, centre and reset are reachable without dragging. |
| **P08**<br>Edge<br>Editor | Create a partially filled zone grid. Reduce its size, cancel or undo, then try Off and restore the original mode. | The original end-zone binding and label can be recovered, with no phantom active zones. | The editor preserves hidden data or clearly warns before removal. Off cannot leave active ghost assignments. Undo restores the previous shape. | Consequences of shrinking are shown before loss. The new ring lands inside the valid grid and never jumps to Remove. |

[Scenario index](#scenario-index)

<a id="area-y"></a>

## Set up aiming, motion output and calibration

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **Y01**<br>Full<br>Editor | Start with gyro off. Make gyro aim with the mouse only while touching the right trackpad. | Home, Gyro and the saved activation identify right touch. Pad click still has its original job. | Output is Mouse. Touch is the condition, click is separate. Switching through Always, Unless held and Off does not leave contradictory conditions. | A first-time user can find activation without entering advanced filters. The summary reads as a plain description of the gesture. |
| **Y02**<br>Full<br>Editor | Set real-world sensitivity to 2, change vertical aim separately and make fast turns more sensitive than slow aim. | Read back the values and identify the slow and fast regions of the curve. | The chart, summary and saved numbers agree. Horizontal and vertical values change together only when linked. Calibration stays intact. | The screen explains sensitivity versus calibration, labels speeds and shows which point moves during an adjustment. |
| **Y03**<br>Full<br>Editor | Compare a smoothing preset with a customised One Euro filter, then inspect the vertical-only option. | Reopen the intended filter and explain which motion it smooths. | The comparison reflects the active parameters. Disabled or overridden options do not masquerade as effective. Raw aim speed stays unchanged. | A novice can see the steadiness versus lag trade-off. Simulated and live traces are labelled and the chart remains readable. |
| **Y04**<br>Full<br>Mapper | Slow aim while squeezing the left trigger. Compare partial and full travel, then release. | The observed gain follows the chosen trigger scale and returns to baseline. | Only the chosen trigger changes gyro sensitivity. Trigger output, acceleration policy and trackpad speed are preserved. | The trigger, transition and selected acceleration behaviour are visible. A meter explains partial pull rather than implying a binary switch. |
| **Y05**<br>Full<br>Mapper | Change horizontal aim to a different rotation, adjust roll contribution and reverse direction twice. Preview aim rumble. | The observed aim reverses as configured and the visual direction reverses with motion. | Yaw, pitch and roll routing match the selected frame. Inverting one axis preserves the other. Pulse cadence follows travelled distance. | Directional diagrams agree with movement. Rumble strength, side and spacing have understandable units and an Off state. |
| **Y06**<br>Full<br>Mapper | Send gyro to a virtual right stick. Compare turn-rate and held-angle behaviour, then recenter. | The virtual axis moves, reaches its configured limit and returns to neutral as specified. | No unwanted mouse delta is added. Output scheme, deadzone compensation and deflection settings agree with the trace. | The setup explains the virtual pad prerequisite and how to recover from a deadzone test or locked angle. |
| **Y07**<br>Full<br>Mapper | Use tilt for steering while keeping gyro aim independent. Add a held tilt change. | Observe steering with tilt active, then gyro aim alone, then the temporary tilt setting. | Only the intended source, angle range and axis change. Ending the held condition restores tilt without resetting gyro. | Tilt activation, orientation, neutral and gyro activation are clearly distinguished. The shift opens in the tilt editor. |
| **Y08**<br>Full<br>Device | Start gyro recalibration, cancel, then complete a stationary sample. Separately use the full-turn matching guide. | The prior calibration survives cancel. A completed sample reports success and the matched turn can be repeated. | The correct device is sampled. A disconnect cannot produce false success. Full-turn scale changes do not replace bias calibration. | Countdown, stillness instructions, units, retry and completion are obvious. Calibration and matching game sensitivity are clearly separate jobs. |

[Scenario index](#scenario-index)

<a id="area-t"></a>

## Configure capacitive sticks and analogue triggers

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **T01**<br>Full<br>Editor | Give right stick touch and click different jobs. Put a third action on left stick touch. | Reopen both sticks and identify all three assignments. | Touch and click retain separate outputs on the correct side. A controller without touch never presents a working capacitive sensor. | Touch is beside click on supported hardware. The label says whether resting a thumb or pressing the stick activates it. |
| **T02**<br>Full<br>Editor | Make the left stick send WASD and an outer ring sprint. Add a diagonal, then adjust the deadzones. | The diagram shows the four directions, diagonal, ring and saved boundaries. | Direction keys remain distinct. Invalid inner and outer ranges cannot be committed. Right stick settings are untouched. | Cardinal boundaries, diagonal overlap and where sprint starts can be inferred visually. Fine adjustment requires no dragging. |
| **T03**<br>Full<br>Editor | Compare mouse look, flick stick and gamepad on the right. Try one additional mode such as steering, then restore flick. | Reopen flick with its selected turn and smoothing settings. | Mode-specific settings apply only in the chosen mode. Left movement remains unchanged. Advanced choices show the saved current mode. | Mode cards describe the resulting gesture. More reveals specialised options and the way back without losing side or position. |
| **T04**<br>Full<br>Device | Calibrate stick geometry and rotation with real travel. Cancel an incomplete pass and repeat to completion. | The centre, four cardinal readings and full circle line up with the corrected plot after reopen. | Incomplete samples leave prior calibration intact. Only the chosen stick changes. Returning to neutral creates no ghost direction. | The current step, sample quality, expected motion and redo action are visible throughout. |
| **T05**<br>Full<br>Mapper | Make the left trigger aim halfway and fire at full pull. Compare a gradual pull with a quick pull in the chosen skip mode. | The observed half and full events follow the chosen policy on pull and release. | The half action is skipped, retained or replaced exactly as described. No stuck event remains and right trigger output is unchanged. | The labels predict the difference between a quick and a gradual pull. Live travel and press points share a scale. |
| **T06**<br>Full<br>Mapper | Set a fixed threshold and hysteresis, then try hair trigger. Finally send the other trigger as an analogue gamepad axis. | A slow pull shows stable transitions and the other trigger spans the intended analogue range. | Noise near the fixed point does not chatter. Hair trigger follows travel direction. Analogue assignment never duplicates a digital action unexpectedly. | The graph explains press versus release. The user can find how to undo a hair trigger and identify the required virtual output. |
| **T07**<br>Edge<br>Device | On supported hardware calibrate a trigger and preview adaptive resistance. Compare with Steam Controller. | Observe resistance only on the chosen supported side and exit the preview safely. | Preview stops on exit. Unsupported hardware never reports success. Cancelled calibration preserves the previous range. | Capability restrictions are stated before setup. Physical resistance and software trigger thresholds have distinct labels. |

[Scenario index](#scenario-index)

<a id="area-v"></a>

## Design and use wheels, grids and hotbars

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **V01**<br>Full<br>Editor | Create a four-slice Quick wheel and an eight-slot Weapon wheel. Give each a name, icons and distinct actions. | Both menus reopen with the right names, shapes, controls and assignments. | Editing one definition cannot overwrite the other. A reusable menu stays distinct from a physical trackpad’s zones. | The gallery explains what a menu uses and how to open it. A user can tell where to edit a zone versus a reusable menu. |
| **V02**<br>Full<br>Editor | In a 3 × 3 menu with eight items, edit centre item 5, far corner 1 and last item 8. Repeat on the far slice of a wheel. | Each item’s own actions open and Back restores exactly that item. | Selection never migrates to the item nearest the inspector. Only the chosen item changes. The empty ninth cell cannot receive someone else’s edit. | A contextual shortcut reaches actions without traversing other items. It still works with Copy or Clear unavailable. |
| **V03**<br>Full<br>Editor | Move item 5 before item 2, rename it and delete a different item. Cancel the deletion once. | Read the new order and verify the correct remaining items after reopening. | Move preserves each action, label and icon as a unit. Cancel changes nothing. Deletion removes only its target and the selection remains valid. | Move mode, destination and drop versus cancel are clear. A neighbour is focused after deletion. |
| **V04**<br>Full<br>Mapper | Open one menu from two buttons. Compare hold, toggle and explicit cancel using a unique confirm button. | Open, select once and cancel without selecting. Return to the ordinary controls. | The advertised selection edge fires once. Cancelling emits nothing. Ending one of two holds cannot prematurely end the other. | Opened by lists both routes. The user can distinguish opening, highlighting, choosing and closing. |
| **V05**<br>Full<br>Mapper | Navigate a wheel by stick direction and then by cursor. Try returning to centre with and without a centre action. | Observe the configured centre and return behaviour in both modes. | The correct prior item fires on return when configured. An empty centre never fires an unintended neighbour. The centre action respects its deadzone. | The preview teaches how neutral behaves and which ring is active. The centre action is reachable by pad. |
| **V06**<br>Full<br>Mapper | Create a hotbar with Next and Previous. Move several places, then confirm and release. | The highlighted slot and executed key agree after moving both ways. | Navigation alone never confirms in confirm mode. The remembered slot does not trigger on reopen without a new selection event. | Buttons, highlighted slot and activation state remain visible. End behaviour is predictable and repeat stops on release. |
| **V07**<br>Full<br>Editor | Move and resize just one menu, then compare the shared placement controls. Hide keys, names and icons independently. | Reopen the selected menu and compare its saved appearance with a neighbour. | Local placement affects one menu. A deliberate global change affects the announced set. Each toggle works once per press. | Keyboard position, size, reset and Back remain visible. The preview never obscures the active value or implies that hidden means disabled. |
| **V08**<br>Full<br>Mapper | Compare always visible while active, navigating, highlighted only and Never on the same menu. | For each rule, observe idle, navigation, highlight and execution. Finish hidden with the command still working. | Overlay visibility follows the rule on every transition. Neither selection timing nor output changes. No stale overlay survives closing. | The setting explains when the picture appears independently of when an action fires. Hidden menus still have an editor preview. |
| **V09**<br>Edge<br>Editor | Assign two menus the same control and inspect the reservation. Try to delete a referenced menu. | Resolve or cancel the conflict, then verify every surviving opener has a valid target. | No silent takeover or broken reference. Cancelling leaves the original working. A permitted deletion cleans up or clearly identifies affected references. | The conflict names the owner and control. Delete identifies what will stop working and offers an obvious way to keep it. |

[Scenario index](#scenario-index)

<a id="area-e"></a>

## Configure grip sensors, lighting and sound

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **E01**<br>Full<br>Editor | Distinguish squeezing the left grip from pressing L4. Set a touch threshold, flicker guard and unequal release delays. | Read back the two delays and identify the independent grip and rear-button actions. | The shared threshold and guard stay shared. Each release delay stays on its side. Rear-button assignments are unchanged. | Grip sensors and rear paddles are visually distinct. A lighter touch and longer delay are explained with units or live contact. |
| **E02**<br>Full<br>Mapper | Replay a noisy grip contact, a short release and a long release. Set different squeeze and let-go effects. | The trace shows one squeeze and one qualified release on the chosen side. | Flicker does not retrigger. Release respects the configured delay. Neither or Off suppresses feedback requests. The other side stays independent. | The preview explains which side and event it simulates. The live indicator and delay labels remain readable at minimum size. |
| **E03**<br>First<br>Editor | Give Foot a blue light at 40% and its Driving layer a distinct colour. Restore the configuration’s default brightness. | After reload the per-game colour, inherited brightness and layer override are identifiable. | The layer colour does not overwrite the game colour. Restoring brightness inherits Settings. Other games keep their own choices. | From Layout, Y followed by two Down presses reaches Controller light & sounds. Inheritance is readable without relying on colour. |
| **E04**<br>Full<br>Mapper | Bind a held light on one button and a light change on another. Toggle a layer, release the hold and return to Default. | The final light request returns to the configured default and no output is stuck. | Each transition sends the documented colour and brightness to the intended controller. A temporary light ends when released. | The picker distinguishes preview, temporary held effect, layer light and persistent configuration colour. |
| **E05**<br>Full<br>Editor | Import short local audio and MIDI clips. Trim a selection, adjust pitch and choose a sound for a button or connection. | The saved clip and assigned event reopen with the chosen settings. | Start and end remain in range. Cancel preserves the earlier selection. Controller jingle, custom clip and button gain remain separate. | Trim handles are selectable by keys. The kept portion, preview device, playable length and volume are understandable before saving. |
| **E06**<br>Full<br>Device | On a real Steam Controller compare light, trackpad click, grip feedback and a known quiet preview with their Off states. | Report which side, colour, event and sound the device actually produced, then restore the starting choices. | Physical results match the configured side and event. A disabled effect is silent. No extra gameplay action fires during preview. | Hardware-only choices disclose their scope. No persistent firmware change is required simply to preview a sound. |

[Scenario index](#scenario-index)

<a id="area-r"></a>

## Switch profiles, slots and global controls

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **R01**<br>Full<br>Mapper | Assign Foot to Gaming and a disposable desktop layout to Desktop. Switch both directions and reopen JSM. | The last active slot and both assignments are correct after restart. | Each slot loads its own saved content. Empty slots cannot activate a stale profile. Home, mapper and slot indicator agree. | About slots explains what is remembered. The active slot, saved source and selected editor are readable separately. |
| **R02**<br>Full<br>Mapper | Assign Quick Access plus a direction to a slot. Try both press orders, hold the chord and split it over two pads. | Observe one switch per complete same-device gesture and no switch for an incomplete gesture. | Holding does not repeat. Release rearms the hotkey. Two different controllers cannot jointly satisfy it. A full chord does not also fire the game direction. | All required inputs and controller restrictions are visible. A conflict with Hold to swap is identified before testing. |
| **R03**<br>Full<br>Mapper | Assign one source to two slots. Save a changed action in that source and inspect each slot. | Both snapshots and the active mapping reflect the saved action. A third, unrelated slot does not change. | Saving refreshes all assigned copies. Switching to an updated slot cannot resurrect stale data. The live slot updates only for its source. | The user can tell that multiple slots share one source and understand why Save may affect a live slot. |
| **R04**<br>First<br>Mapper | With Desktop active, have a harmless foreground test app select Drive into Gaming. Then activate Gaming and repeat the foreground match. | Gaming remembers Drive while Desktop stayed live until deliberately switched. | An inactive destination updates without taking over. An active destination applies the match. Leaving the app preserves the remembered game while slots are on. | Auto-switch shows the app, configuration and destination slot. The reason Desktop stayed active is apparent. |
| **R05**<br>Full<br>Mapper | With slots disabled, select a desktop fallback. Pause, resume, retarget and remove a test app’s rule. | Observe the expected fallback and the corrected rule, then confirm the profile still exists after removal. | Only active rules switch. Pausing retains the association as stated. Removal does not delete the profile. Re-enabling slots suspends fallback. | Current match, paused state and unavailable fallback explain themselves. Rule deletion cannot be mistaken for file deletion. |
| **R06**<br>Full<br>Mapper | Create a personal Hold to swap tool layout with two alternate activation gestures. Start from active Driving. | Each valid hold opens the temporary tools and releasing returns to Driving. | All buttons in one alternative must be down together. Either complete alternative works. The previous stack resumes and temporary actions do not leak. | The card clearly distinguishes AND from OR and makes the temporary nature of the swap obvious. |
| **R07**<br>Edge<br>Mapper | Give two global swaps overlapping conditions. Reverse their priority, then complete a shared slot hotkey. | Observe the correct swap winner at each order and the full slot chord winning once. | The higher matching swap wins. A complete slot gesture takes priority. Release never bounces back to a stale slot or leaves tool keys down. | Priority and reservations are visible where the conflict is configured. Moving a row keeps the same rule selected. |
| **R08**<br>Full<br>Mapper | Bind Foot to load Drive and Drive to load Foot. Switch with a persistent layer active and an activator already down. | Observe a full round trip with Default active on return. | Old active layers clear when changing profile. A held apply button needs a fresh edge before reactivation. Neither profile is duplicated. | Load a config is distinguishable from activating a layer. The destination and way back can be inspected before testing. |
| **R09**<br>Edge<br>Mapper | Pause mapping with a layer active, reconnect the device and resume. Repeat with a configuration change while paused. | The intended profile resumes in a known state without unexpected output. | Pause releases held outputs and clears activation. A navigation or recovery path remains. Reconnection does not resurrect stale presses. | Paused state remains visible. The user can distinguish disabled mapping, disconnection and a missing virtual controller. |

[Scenario index](#scenario-index)

<a id="area-k"></a>

## Type from the controller and restore input ownership

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **K01**<br>Full<br>Editor | Compare Standard, Split and Daisywheel. Swap two shortcuts on one layout and reset only that layout. | Reopen all three layouts with the expected shortcuts, theme and feedback settings. | Reassignment swaps the conflicting shortcuts exactly once. Reset leaves other layouts and feedback untouched. | The preview updates immediately and uses the selected controller’s glyphs. The reset scope is explicit. |
| **K02**<br>Full<br>Mapper | Open the on-screen keyboard from a regular binding and type “Map 2!” into a local scratch field. Correct a typo and close. | The field contains the exact text. The original controller mapping is back. | The opening press cannot type the first character. Shift, symbols, Space and Backspace work. Gameplay outputs are suppressed while typing. | The active key, modifier state, close action and return target are always visible with no pointer needed. |
| **K03**<br>Full<br>Mapper | On Split, use each pad for its own half. Move, resize and reset the keyboard. | Each side selects and commits the intended key and the keyboard returns fully on screen. | A click types once. Crossing the centre cannot dispatch the other pad’s key. Move or resize emits no text. | Left and right indicators are distinguishable. The controls remain reachable near an edge and after resizing. |
| **K04**<br>Full<br>Mapper | Type a letter, digit and symbol with Daisywheel. Switch grouping, then try right stick as D-pad. | The expected characters appear and the active layout’s shortcuts match the wheel. | Changing banks updates the choices without a phantom key. Returning to neutral cancels selection. The chosen grouping survives reopen. | Petal labels remain legible. Shift, symbols, move, resize and the centre shortcuts agree with current assignments. |
| **K05**<br>Edge<br>Mapper | Open the keyboard on pad one. Press pad two and then disconnect the initiating pad during text entry. | The keyboard closes safely and the previous profile can be used again. | Only the initiating device types. Disconnect or stale input cannot leave a stuck modifier, duplicate text or empty live mapping. | Loss of input is explained. A visible recovery route works without the disconnected device. |

[Scenario index](#scenario-index)

<a id="area-h"></a>

## Change app-wide settings without damaging game settings

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **H01**<br>Full<br>Editor | Change global hold time, double-tap window, simultaneous window, turbo interval and polling. Override timing in only one game. | Compare one overridden and one inheriting game after reopening, then reset the override. | Global defaults persist independently. Per-game overrides win until reset. The polling interval is distinct from gesture duration. | Every value has units and scope. Automatic saving in Settings is distinguishable from an unsaved profile edit. |
| **H02**<br>Full<br>Mapper | Choose which controller navigates JSM. Compare navigation feedback levels and disable controller navigation, then restore it with keys. | Only the selected pad navigates and the keyboard can always restore the setting. | A second pad does not move focus. Feedback Off stops requests without disabling game haptics. Input is not processed twice. | The danger of disabling the current navigation device and the keyboard recovery path are clear before commitment. |
| **H03**<br>Full<br>Editor | Compare Dark, Light and system appearance. Preview an accent, cancel, then commit a different one. Switch Desk and Couch. | The intended choices survive reopening. The cancelled preview is gone. | Moving across preview options does not commit them. The stored selection, appearance and density agree after restart. | The selected value and focus ring are distinct in both themes. Enlarged text stays readable in a short window. |
| **H04**<br>Edge<br>Editor | Switch to Simplified Chinese, enable configuration names, inspect a long setting description, then return to English. | The original language is restored and the technical setting names can be hidden again. | Values, action labels, units and selection survive. No raw translation keys or lost user text appear. | The return route is recognisable. No clipped primary action, unreadable hint or horizontal page scroll at 900 × 600. |
| **H05**<br>Full<br>Editor | Change global pad rotation, overlay preferences and calibration countdown. Keep a game-specific rotation. | Both the inheriting and overridden games show the expected effective settings. | Global thumb indicators are independent of per-menu visibility. The game override remains authoritative. Countdown and sampling are separate. | The user can tell which settings affect all games, which affect the current profile and which only affect an overlay. |
| **H06**<br>Edge<br>Lab | Inspect Hide the real controller with the driver missing, then with a simulated connected pair. Cancel setup and retry in a sandbox. | The correct device status is visible, the mapper can still read it and the test receiver sees only the intended output. | Cancel changes no system state. A successful isolated test hides only the chosen physical device. No permission failure is reported as success. | The screen explains double input, prerequisites, recovery and how hardware visibility differs from controller layout selection. |
| **H07**<br>Edge<br>Lab | Inspect the administrator and Windows sign-in options. Decline each prompt in a controlled Windows session. | The existing session still runs and both settings retain their original states. | Merely visiting does not change permissions. A denied or cancelled request leaves mapping, drafts and login behaviour intact. | The prompt explains why access is requested and what a restart interrupts. Declining is easy and reversible. |
| **H08**<br>Full<br>Lab | Choose start in tray and a named startup configuration in a disposable Windows account. Compare last live, then restore defaults. | A controlled relaunch loads the announced profile and reopening brings up the existing window. | Startup choices persist. There is one app and one mapper. Opening a second instance does not create another library or lose pending work. | Disabled startup choices explain their prerequisites. Closing to tray, reopening and quitting have distinguishable consequences. |
| **H09**<br>Edge<br>Lab | Simulate current, newer and offline update responses. Dismiss and reopen the update notice. | The displayed version and available next action match the simulated result. | Checking and dismissing never install software. Offline is distinct from up to date. No recurring alert traps the editor. | Release notes, version and retry are easy to find. The app tells users when an action would open a browser. |
| **H10**<br>Edge<br>Lab | Review Reset everything, cancel, then run only on a throwaway installation with a known set of personal profiles. | After restart the documented defaults are restored and all personal test profiles reopen. | Cancel has no effect. Confirm resets the listed preferences and default shortcuts without deleting personal configurations. Compare saved hashes. | The name, warning and confirmation make the breadth of reset clear. The safe option and expected restart are visible before proceeding. |

[Scenario index](#scenario-index)

<a id="area-f"></a>

## Ask for help, test output and recover from problems

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **F01**<br>Full<br>Editor | Without a network connection, learn the difference between a layer and a mode shift. Follow a guide to its editor and open a setting’s reference. | Explain which feature suits one changed pad versus several inputs and reach both linked destinations. | Offline guides load. In-context help matches the exact setting, routes to the right section and preserves pending edits. | Terms in the guide match the editor. Back returns to the place being read. The explanation is readable from the couch. |
| **F02**<br>Full<br>Editor | Find About & credits, inspect a contributor entry and return to the settings category you used. | Identify the project and licence and return with the same category selected. | Long content scrolls to the end. Links are inert until explicitly opened. No editing or live state changes. | Headings separate third-party material. External links are identifiable and navigation does not require scrolling the whole page back up. |
| **F03**<br>Full<br>Lab | Set up the Assistant against a local test endpoint. Simulate an unavailable model, then choose a working one. | The correct provider and model show ready. Cancelling credential removal keeps the connection. | Only the chosen test provider receives synthetic data. Missing credentials and a failed model check cannot show Ready. Secrets are masked. | The setup explains what would leave the machine, how to retry and how to continue using the editor offline. |
| **F04**<br>Full<br>Lab | Ask for “make R4 jump in Drive” while Foot is live. Inspect the proposal and try it, then reject it. | The proposal identifies Drive and the original profile and output return after the trial. | The diff matches the proposed command. Trying or backing out never persists it. Unrelated unsaved Foot edits survive. | The target, assumptions, warnings and unchanged controls are visible. Y means Type or Try it first according to focus. |
| **F05**<br>Edge<br>Lab | Use a simulated voice request and deny permission. Then type a request on a clean disposable active profile and deliberately Keep it. | The typed fallback works and the accepted single change is saved and live on that profile. | Denial sends no audio. The proposal is committed once, limited to its displayed scope. A failed save is recoverable. | Listening has an explicit stop. The user knows before choosing Keep that it saves and applies. Unclear wording fails UX. |
| **F06**<br>Full<br>Mapper | With one saved button and a different unsaved edit, inspect What Windows receives. Pause the event list, filter and stop. | Identify the live key-down and key-up, then confirm capture has stopped. | A draft is not misreported as live. Pausing the list is distinct from stopping capture. Held now clears and the source filter is respected. | A visible warning explains the mismatch and which input sources may be captured. No sensitive typing is needed. |
| **F07**<br>Full<br>Lab | Inspect a synthetic mapper log. Send a harmless read-only query, recall it, copy the log and clear recent commands. | The query has one matching reply and the intended list alone is cleared. | Recalling a command does not run it. Copy includes the intended text. Clearing history never clears bindings, app settings or the configuration. | The app distinguishes log, event capture, command entry and recent history. Clear actions name exactly what disappears. |
| **F08**<br>Edge<br>Lab | Simulate a mapper exit while editing. Try reconnect, then restart the test mapper. | A single mapper becomes ready with the intended saved profile and the recoverable draft still separate. | No duplicate mapper, false Live, stuck output or silent draft overwrite. A failed recovery leaves a retry path. | The notice explains the loss of output, difference between reconnect and restart and how to get back to the edit. |
| **F09**<br>Edge<br>Lab | Change a saved file externally while an unsaved edit exists. Refresh and relaunch the same test installation from a second shortcut. | Both versions remain recoverable and a single app displays the intended library. | No silent last-write loss or fresh empty library. A clean refresh reads the latest file. Reopening does not start a second mapper. | The conflict identifies the file and which version is newer. A clear choice precedes any destructive resolution. |

[Scenario index](#scenario-index)

<a id="area-q"></a>

## Combine everyday tasks and deliberately look for UX defects

| ID and run | Player task | When to stop | Required behaviour | UX acceptance |
| --- | --- | --- | --- | --- |
| **Q01**<br>First<br>Editor | Starting with Drive copied from Foot, copy Foot R4 to empty Drive L5. Name its Hold “Open boot”. Rename only Steam Driving’s right zone to Radio. | A fresh session shows two Harbor variants, the copied actions and the right label in exactly the requested layer. | Compare Foot, Drive Shared, Steam Default and Steam Driving with the baseline. Only the intended differences survive. The auto-switch rule still targets Foot. | At every commit the tester can identify game, variant, controller, layer and condition. No raw text, manual recreation or pointer rescue. |
| **Q02**<br>Full<br>Mapper | Start on Desktop. Let Harbor update Gaming, enter Gaming, activate Driving, use its hidden pad action, briefly open global tools and return. | The same Driving action still works on return. End on Desktop with no held keys. | The inactive slot stays inactive until selected. Temporary global tools suspend and restore the stack. Slot switching clears stale layers and restores desktop behaviour. | A user can explain why the same button behaves differently at each step from the visible indicators. No unexplained flash or overlay remains. |
| **Q03**<br>Full<br>Mapper | Start a change on the Steam layout, test it, change controller, review the first edit and discard only that change. | The original Steam mapping is restored and a separate change on the second device is still pending. | Test restores the previous mapping. Review returns to the right device. Discard never changes the other device or base. | Status and review breadcrumbs prevent editing the wrong copy. The user can recover without closing the project. |
| **Q04**<br>Full<br>Editor | Repeat a long journey through a grid, action picker, advanced editor, number entry and confirmation at both window sizes and themes. | Reach the final confirmation, cancel and return to the original item at each size. | No hidden action, horizontal page scroll, double acceptance or lost selection. The same controls remain reachable after reflow. | There is one visible ring. Header, content and footer align. Text wraps, the last control clears the footer and no graph covers its labels. |
| **Q05**<br>Full<br>Editor | On every visited surface, exercise each displayed action from its actual focus context. Try disabled and empty states too. | The control log accounts for every distinct context. Untried actions remain open until safely exercised or marked blocked. | Every enabled action produces the promised result exactly once. Disabled actions never run. No shortcut leaks to a hidden parent. Record misses separately. | Each glyph and verb matches the current input method and target. A workaround never turns a broken advertised shortcut into a pass. |
| **Q06**<br>Edge<br>Editor | Return after a break and repeat finding a shift, changing one binding and opening the controller light without notes. | Record a second route, press count and any wrong turns for all three tasks. | Same starting state gives the same destination. No prior search, scroll or temporary selection silently changes the result. | The familiar route is repeatable without coaching. Identify any forced detour, redundant selection or shortcut a returning user cannot rediscover. |

[Scenario index](#scenario-index)

## Run guide

### How to run a scenario

| Check | How to run it |
| --- | --- |
| **Purpose** | This is a test plan for JSM Evolved 0.7.249 on Windows. The criteria describe desired behaviour, including possible gaps. All verdicts start blank. |
| **Start with First** | Use the 18 First editor tasks before the four First mapper tasks. Full covers the remaining regular workflows. Edge concentrates on conflicts, failure and recovery. Each row has its own starting state. |
| **First attempt** | Give the player only the starting state and the task. Hide the other columns. Ask them to predict what will happen before committing a change. Record the first route before offering hints or trying a faster route. |
| **Input method** | Start at Home unless the task names another surface. Use only a controller, simulated pad events through the app’s controller handler or keyboard shortcuts. No mouse, forced focus, direct navigation or file edits to complete a task. Mark a keyboard-only escape from a pad trap separately. |
| **When to stop** | Stop the unassisted attempt at the stated milestone. Record Stuck if the same dead end repeats twice or 60 seconds pass without progress, excluding waits for loading, typing and hardware. This proposed limit protects the tester’s time. Continue an assisted check separately. |
| **After the stop** | Verify the expected result separately. Save and reopen durable edits, check the named neighbour and an unaffected scope, and compare the actual live state where required. For cancellation compare the prior value, dirty count and focus. Revert test changes after collecting evidence. |

### Evidence required

| Check | How to run it |
| --- | --- |
| **Editor** | Use the installed Windows editor on isolated profiles. A browser fixture is a separate rehearsal. Record editor route, visible state and saved contents. A simulated pad proves only the path exercised. |
| **Mapper** | Use the installed mapper with controlled input replay or a device. Compare emitted actions, timing, held state or feedback requests with a trace. A UI label or graph alone cannot pass this check. |
| **Device** | Use the named physical controller for feel, actual motor or light output, sensor travel or motion accuracy. Without it, mark Blocked. Never infer a physical result from the command sent. |
| **Lab** | Use a disposable Windows account or isolated test harness. Simulate failures, foreground matches, driver state, providers, prompts and releases. Use local synthetic data. Avoid real games, live credentials, changing the owner’s permissions or running scripts. |

### Score each dimension separately

| Check | How to run it |
| --- | --- |
| **Task** | Reached means the user achieved the stated goal unaided. Stuck means they could not, including a required workaround outside the app. Blocked means a prerequisite is missing. For an intentional refusal test, the safe refusal is the goal. |
| **App** | Pass requires every functional assertion and the common checks. Fail covers a defect, incorrect scope or dead advertised action. Gap means a requested capability is missing. Blocked means evidence is unavailable. A useful explanation can still earn UX credit for a gap. |
| **UX** | Pass requires the row’s UX check and the common checks. Friction means an avoidable detour, misleading label or unnecessary repeated selection. Fail means a trap, broken hint, unsafe ambiguity, lost target or need for coaching. Use Blocked when the route could not be assessed. |
| **Overall result** | Only Reached plus App Pass plus UX Pass is a clean pass. Leave unrun fields empty. A workaround never clears a defect. Count failed attempts even when the retest later passes. Use a fresh copy for each method, viewport or retest. |
| **Worked example** | If Rename does nothing but a second path saves Radio, record Reached, App Fail and UX Fail. Log the dead shortcut independently. A working shortcut with an avoidable detour can be Reached, App Pass and UX Friction. |
| **Safety stop** | Stop immediately on unrequested application, wrong-profile or wrong-device writes, data loss, a stuck output, credential exposure or a dangerous prompt that cannot be dismissed. Preserve the evidence and restore the sandbox before continuing. |

### Common checks

| Check | How to run it |
| --- | --- |
| **Focus and Back** | One visible ring moves to a predictable neighbour. Scrolling reveals it. The topmost surface owns input. A button press acts once. Back closes one level and restores the original item and scroll position, or a sensible survivor after deletion. |
| **Selection and hints** | Test from a middle item, far edge and partial final row. Moving to actions must not change the selected item. Test every displayed shortcut in its current context, including separate tap and hold paths. Unavailable actions explain why. No pointer-only help. |
| **Scope and persistence** | Before confirming, name the game, configuration, layout, layer and condition as applicable. Distinguish the live profile from the editing target, and selection from activation. Compare source, destination and untouched controls. No ghost changes, lost labels, duplicate actions or stale feedback. |
| **Readability and recovery** | Run the critical paths at 1440 × 1000 and 900 × 600. Repeat dense controls in Dark and Light, Desk and Couch. Check long text, clear contrast, hints, empty, loading and error states. No cut-off ring, unreachable footer, clipped labels or graph overlap. |
| **Effort and defects** | Count each physical press or combination once. Record held repeats and text entry separately in Evidence. Count a wrong turn when a mistaken destination requires Back. Capture the route, expected and actual focus or output, build, input method, size and defect ID. Record the first failure before retrying. |
| **Control coverage** | Use the Control log for Q05. Its sample actions are starting points. Add a row for every other labelled action, context, state or shortcut found. Run risky paths only in the lab. Report tested versus discovered actions and list every blocked or untested one. A passing journey does not certify every button. |

### Test data and restoration

| Check | How to run it |
| --- | --- |
| **Isolated library** | Use a throwaway library in an isolated test account. Take a baseline of profiles, slot snapshots, rules and preferences. Use synthetic profiles modelled on GTA VI. Keep the owner’s GTA VI, Quick Access, Desktop and game processes untouched. |
| **Harbor and Ridge** | Harbor has Foot and Drive variants with distinct notes and one foreground rule for Foot. Ridge is a second game with one profile. Use the same editable base where relevant. For creation tasks start without the object being created. Restore a fresh copy between independent cases. |
| **Binding data** | For copy tasks Foot R4 has Tap E and Hold F. Drive L5 is empty. Ridge R5 has Tap Q. Start the occupied Press trial with Space. Other inputs have unique labels. Use simple editable outputs first. Test fixed actions and missing dependencies separately. |
| **Layouts and layers** | Use Shared, Steam Controller and an unaffected pad. Add a single-pad or second identical device for adaptation and identity tests. Shared South sends Space. Steam may override it with Enter. Driving and Map are named layers. Set up only the conditions for the current case. |
| **Runtime controls** | Use a harmless local foreground test window and event sink. Gaming, Desktop and a spare slot contain distinct test data. Save-only tests use a non-live, unslotted target. Disable automatic switching unless the scenario calls for it. Restore the initial active profile and slot after each run. |

### Four-state test

| Check | How to run it |
| --- | --- |
| **Test setup** | On Steam, L4 holds Driving and right pad click activates a hidden four-way pad. Normal right touch moves the mouse. Top, right, bottom and left send J, K, L and I. Driving overrides only top with H. Use discrete key presses, neutral starts and no other pointer source. |
| **1   Neither held** | Touch and swipe. Expect ordinary mouse movement, no zone key and no overlay. R4 sends E in this fixture. |
| **2   Click only** | Start a fresh top click in Default. Expect J once and no underlying pad movement while shifted. Release restores normal touch. Right, bottom and left give K, L and I. |
| **3   Driving only** | Hold L4 and swipe without clicking. Expect ordinary pad movement. R4 now sends H. No zone fires on L4 alone. |
| **4   Both held** | Hold L4 and make a fresh top click. Expect H once, no J and no underlying pad movement. Other directions still send K, L and I. No overlay appears in any state. |
| **Release order** | Release click first. Driving should stay active. Repeat and release L4 first. Default should resume while click remains held. Verify each resulting state on a fresh gesture, then release everything. Check for duplicate presses, unmatched releases and residual output. |
| **Damping variant for P04** | Use a separate mouse pad with no mode shift, glide or other motion sources. Enable gyro mouse. At the full-damping threshold test gyro/pad strengths of 100/0, 0/100, 100/100 and 0/0 percent. Expect pad only, gyro only, neither and both respectively. Include release. |

### Shortcut reference after the first attempt

| Check | How to run it |
| --- | --- |
| **Keyboard and pad** | Arrows move, Enter confirms and Escape backs out. Page Up and Page Down step tabs, brackets step local groups where offered. Follow the active footer for X and Y. On a controller use the displayed equivalents. Record differences between keyboard and controller. |
| **Known routes** | From focused Layout, Y opens Shifts & light. Down once then Enter opens Mode shifts. Down twice from the search field then Enter opens Controller light & sounds. On the focused zone, X cycles and Y offers Rename. Down twice from the zone reaches Zone overlay. |
| **Options** | Tap M or Menu for Options and Review changes. Hold only when intentionally saving and making live. Test Ctrl+S for Save and Ctrl+Shift+A for the displayed apply action in separate trials. Test Undo and Redo with both menu actions and Ctrl+Z or Ctrl+Y. |
| **Basis** | Windows build 0.7.249, the local app’s navigation and configuration controls, the Steam Controller UX audit and project guides for layers, configuration slots, virtual menus, keyboard and Steam import. The first-attempt limit and test data are proposed test conventions. |

## Control log

Start with these 61 checks. Maintain a row for each different action, state and input method as you explore. Include enabled, disabled and empty states, tap and hold variants, keyboard and controller hints, and modal versus page context. Use the same safe fixtures as the parent case. Add each new control you encounter.

For every attempt, record the starting focus, actual result, where focus returned, viewport, input method, verdict and evidence. Record the number of unique actions actually tried out of the number discovered, and list gaps. Never treat a completed workflow as proof that all its controls worked.

| Case | Focus or state | Action | Expected result |
| --- | --- | --- | --- |
| N02 | Layout tab | Page Down or RB | Buttons takes focus without an edit. |
| N04 | Nested picker | Back | Only the top picker closes. Hold stays selected. |
| N05 | Search field | Type Y or X | Letters enter the field. Page shortcuts stay idle. |
| N06 | Layout with unused hidden | Show unused inputs | Unused grips appear and can be selected. |
| N07 | Identify listening | Cancel | Listening ends with no assignment. |
| N10 | Dirty draft | Tap Menu | Options opens without applying. |
| N10 | Dirty draft | Release Menu early | No save or activation occurs. |
| N10 | Isolated dirty copy | Complete Menu hold | One save and application occur. |
| G04 | Second game member | Duplicate | An independent editable copy opens. |
| G05 | Game with two variants | View Drive | Editor changes. Live Foot remains. |
| G05 | Game with two variants | Apply Drive | Only Drive becomes live. |
| G10 | Confirm variant removal | Back | All variants remain intact. |
| I01 | Protected layout | Make my own copy | The original stays read-only. |
| D01 | Controller layouts | Use shared layout | Edits target the shared fallback. |
| D01 | Controller layouts | Only for Steam | Future edits stay on Steam. |
| D07 | Reset one controller | Keep them | All overrides remain. |
| B01 | Empty Press | Choose | The searchable picker opens immediately. |
| B01 | Gamepad family | Enter family | A receives focus ahead of scheme setup. |
| B04 | Action search | Type script | Command entry is findable. Nothing runs. |
| B05 | Listening for a key | Cancel | The exit key is never recorded as a binding. |
| B07 | Three commands | Remove middle | The first and last commands survive. |
| C01 | One Press | Rename input | The input label changes independently. |
| C01 | Hold in Fine-tune | Name this action | Only the selected action is renamed. |
| C04 | Foot R4 | Copy this input | Clipboard contains two editable gestures. |
| C04 | Drive L5 | Paste onto this input | Tap E and Hold F are added to L5. |
| C05 | Foot Hold action | Copy | Only Hold is on the clipboard. |
| C07 | Populated clipboard | Clear clipboard | Bindings remain and Paste becomes unavailable. |
| C10 | Unrelated clipboard text | Paste gyro tuning | A reason appears. Nothing is replaced. |
| S01 | Unsaved changes | Review changes | The affected controls and scopes are listed. |
| S02 | Changed zone | Go to it | The edited direction has focus. |
| S03 | Two changes | Revert selected | The other change stays pending. |
| S03 | After revert | Undo | Both changes are pending. |
| S03 | After undo | Redo | Only the unreverted change remains. |
| S05 | Unslotted Drive | Save | Drive is durable. Foot remains live. |
| S06 | Dirty Drive | Make live without saving | The output changes while the library file does not. |
| S08 | No controller | Test it | Unavailable with an explanation. No false input. |
| L01 | Layers | Create layer | The new layer exists without activating. |
| L05 | Inherited binding | Clear | This layer sends nothing. |
| L05 | Cleared override | Use Default | Inherited output returns. |
| M01 | Focused Layout input | Y | The quick menu opens with search focused. |
| M01 | Mode shifts directory | Edit Driving shift | The correct input, layer and trigger open. |
| M03 | Top zone selected | X | Right zone becomes the current item. |
| M03 | Right zone selected | Y | Rename is the first available menu action. |
| M03 | Right zone Rename | Confirm | Only the right label changes. Selection remains. |
| M03 | Right zone Rename | Cancel | The previous name and direction remain. |
| M04 | Zone overlay | Enter | Appears has visible focus above the parent. |
| M04 | Appears | Never | The overlay hides and the preview remains. |
| M04 | Overlay settings | Show names | One press toggles names once. |
| M04 | Overlay settings | Show keys | One press toggles keys once. |
| M04 | Overlay settings | Show icons | One press toggles icons once. |
| P03 | Right click pressure | Reset | Hardware click is restored on the right. |
| P05 | Click feedback | Preview | The chosen feedback is requested without gameplay input. |
| V02 | Centre cell 5 | Open actions | The inspector still targets cell 5. |
| V03 | Move item | Cancel | The original order and focus are restored. |
| E03 | Layout quick menu | Controller light & sounds | Light bar colour is the first control. |
| R01 | Home slot strip | About slots | Help opens and Back returns to its opener. |
| K01 | Keyboard shortcuts | Reset selected layout | Other layouts and feedback stay intact. |
| H10 | Reset everything | Cancel | All preferences and profiles survive. |
| F04 | Assistant proposal | Try it first | The proposal is temporary. |
| F06 | What Windows receives | Pause log | The event list stops. Live held state continues. |
| F08 | Sandbox mapper failure | Restart mapper | One mapping session returns. Draft is preserved. |

[Scenario index](#scenario-index)

## Project references

The case design uses the [Windows UX audit](steam-controller-ux-audit.md), [configuration layers](config-layers.md), [configuration slots](configuration-slots.md), [Steam layout import](steam-layout-import.md), [virtual menus](named-virtual-menus.md), [controller keyboard](virtual-keyboard.md) and [permissions](privacy-and-permissions.md). The installed interface takes precedence if an older guide uses different wording.
