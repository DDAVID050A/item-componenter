# Changelog

## 0.0.9

- When a line has several items, the links above it now name the item they edit.
- Ctrl+Alt+C on a line with several items now asks which one to edit, instead of opening the first one, unless the cursor is on one of them.
- Tabs of the same item twice on one line now also show the column.

## 0.0.8

- Required values are now marked with a red asterisk in the editor. Optional values are no longer marked.

## 0.0.7

- Restored the completion of components in function files. The setting `itemComponenter.completion.enable` turns it off in functions and JSON files alike.

## 0.0.6

- Removed the completion of components in function files, as it overlapped with Spyglass. Suggestions in the editor and completion in JSON files stay.

## 0.0.5

- Each item now opens in its own tab of the editor, instead of replacing the one before.
- Added a + button that opens another item of the open files, or a new item.
- The tab shows the file and line of the item.
- If the line of an item is deleted, its tab no longer switches to another item.

## 0.0.4

- Added a demonstration and a link to the full video to the description.

## 0.0.3

- Ctrl+S in the editor now saves the document. Unsaved changes are marked in the editor.
- The language now follows the display language of VS Code: Korean if it is Korean, English otherwise. Removed the setting `itemComponenter.language`.

## 0.0.2

- Fixed the editor being blank when it opens in a new window.
- The new window is now maximized as soon as it appears instead of about a second later (Windows only). On other systems it opens at its normal size.
- The editor, messages and descriptions of components are now in English by default. Added the setting `itemComponenter.language` to switch to Korean.
- Commands and settings are now in English.
- Changed the icon.
- Added acknowledgements to the description.

## 0.0.1

- First release.
