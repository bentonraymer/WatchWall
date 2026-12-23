## Version 1.2
**Added:**
- Back and forward buttons on each box
- A draggable divider to resize the main box in Main + Sidebar and Main + Bottom layouts
- DRM video support (Widevine) for sites such as Prime Video when running from source. The macOS and Windows downloads don't have the signature these sites need yet
- Favorite channels: star a YouTube channel, and Add stream shows when it's live and adds it in one click
- Saved walls: save a set of streams with its layout and open it later. Walls remember channels, so they open whatever each channel is streaming at the time
- Channel search in Add stream, plus recently watched channels
- Drag a box onto another to swap them
- Undo for closed boxes
- Export and import saved walls and favorite channels, as separate small files
- A small grip that shows where to drag to resize the main box
- A shadow behind boxes
- Rounded corners can be a percentage of each box or a pixel size that is the same on every box
- Box labels can be set to None, Number only or Number + name
- Keyboard shortcuts that work while a stream has the keyboard
- Packaged builds can be signed for DRM playback (see "DRM signing" in the README)

**Changed:**
- New look: a floating dock that takes no space from the wall, pictures for layouts, and compact box controls that show each stream's name
- The logo and app icon use the app's lighter red
- A dock that is kept visible moves the wall only if it would cover a box
- Selecting a box in the 3-box equal layout no longer moves it
- Settings opens beside the wall, so you see changes as you make them
- The last session reopens without asking, and live streams fill their boxes again
- The menu bar's "Always Visible" setting is turned off once by this update; "Keep dock visible" brings it back
- YouTube live chat no longer opens beside the video in fullscreen; it comes back when you exit

**Fixed:**
- YouTube videos and live streams failing to load when opened from within YouTube
- YouTube streams stopping after about 45 seconds with "Something went wrong"
- YouTube videos sliding partly out of view in small boxes
- Google sign-in being refused inside boxes
- The session was not saved when closing or quitting the app
- Packaged builds failed because Electron was downloaded from the wrong place
- The packaged macOS app never opened a window because its icon file was missing
- The 3-box equal layout is now an even split
- The main box covering the gap in Main + Sidebar and Main + Bottom layouts
- Boxes overlapping in mixed grids, and gaps smaller than the setting in equal grids
- Extra padding below boxes
- Videos jumping between sizes when boxes swap with Page width on Auto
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