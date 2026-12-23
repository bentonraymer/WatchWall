## Unreleased
**Added:**
- Back and forward buttons on each box
- A draggable divider to resize the main box in Main + Sidebar and Main + Bottom layouts
- DRM video support (Widevine) for sites such as Prime Video
- Packaged builds can be signed for DRM playback (see "DRM signing" in the README)

**Changed:**
- YouTube live chat no longer opens beside the video in fullscreen; it comes back when you exit

**Fixed:**
- YouTube videos and live streams failing to load when opened from within YouTube
- YouTube streams stopping after about 45 seconds with "Something went wrong"
- YouTube videos sliding partly out of view in small boxes
- Google sign-in being refused inside boxes
- Pressing a number key at the "Restore session?" prompt overwrote the saved session
- Pressing Escape at the "Restore session?" prompt left an empty window
- The session was not saved when closing or quitting the app
- Packaged builds failed because Electron was downloaded from the wrong place
- The packaged macOS app never opened a window because its icon file was missing
- The 3-box equal layout is now an even split
- The main box covering the gap in Main + Sidebar and Main + Bottom layouts
- Boxes overlapping in mixed grids, and gaps smaller than the setting in equal grids
- Extra padding below boxes
- Adding a box no longer changes the kind of layout in use

## Version 1.1
**Added:**
- The application menu bar can now be moved to any side of the screen
- You can now set a gap between boxes. The size is customizable.
- You can now round the corners of boxes. The corner radius is customizable. It can also be toggled for whether it applies to the outside edge of the application or not.
- Added a refresh button to boxes to refresh the web browser
- Added an "Advanced" Dropdown in the settings menu for deeper customization options
- Added the ability to change the background color of the app

**Fixed:**
- The logo was not rendering properly in the executables both in the menu bar and settings menu.
- Fixed an issue where two-box setups were always the same size
- Fixed an issue where boxes were not remaining 16:9 and padding was being added

**Removed:**
- The ability to toggle between sending a search query to Google or YouTube in the URL/Search Bar

## Version 1.0
- Initial release!