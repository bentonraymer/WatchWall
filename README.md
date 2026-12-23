![Logo](watchwall.png)

# WatchWall
WatchWall is a desktop application built with Electron that lets you watch and browse up to 16 live web views simultaneously in a clean, non-overlapping grid. Every panel is a full browser — defaulting to YouTube — so you can monitor streams, tabs, dashboards, or anything else on the web without juggling windows.

![Screenshot2](screenshots/example2.png)

## Example Use Cases
I built WatchWall to solve my ongoing search for a solution to viewing many streams for use cases such as:
- Multiple Sporting Events
- Breaking News Coverage
- Severe Weather Live-Streams
- Traffic Cameras

## Features

### Flexible Grid Layouts
WatchWall supports 1 to 16 panels with a full layout system for every box count. Choose from equal grids, sidebar arrangements with a dominant primary panel, or bottom-strip layouts. The app picks a sensible default as you add panels, and you can swap layouts at any time without losing what's loaded in any tab.
For every box count, you can also switch to a Main + Sidebar or Main + Bottom layout where the highlighted panel gets promoted to the large primary slot.

### Smart Audio Routing & Simple Switching
Only one panel plays audio at a time. Highlighting a panel unmutes it and mutes the rest, so you never fight for audio between tabs. Want to have one panel always audible? Per-panel audio overrides let you pin audio on as many panels as you want, independent of which one is highlighted.

### Panel Controls
Move the mouse over any panel to see its name and controls:

- **Back / Reload**
- **Favorite** — star the YouTube channel it is showing
- **Sound** — mute it, or keep its sound on while another panel is selected
- **More** — go to an address, or jump to the channel's current live stream
- **Close** — remove the panel, with Undo

Drag a panel (or its name) onto another to swap them. In Main + Sidebar and Main + Bottom layouts, drag the small grip beside the main panel to change how much space it gets.

### Favorite Channels
Star the YouTube channels you follow. **Add stream** then shows which of them are live, with the stream's title and viewers, and adds one in a single click. You can also search for channels there, or paste any link.

WatchWall checks a channel by reading its public YouTube page, without your account. It only checks when you open Add stream, and at most once every two minutes. If a channel has several live streams, it finds the one YouTube features.

### Saved Walls
Save the open streams and their layout under a name, and bring them back in one click. Walls remember **channels**, not links: each one opens whatever that channel is streaming at the time.

### Moving Between Devices
Export your saved walls and your favorite channels as two small, readable `.json` files, then import them on another computer. Walls are exported from the saved walls menu, channels from **Settings → Channels & sites**. Importing only adds what's missing; it never replaces anything you have.

### Any Website
WatchWall supports any streaming service, video platform, or website that works in a web browser. It is not just limited to videos. For example, pull up a dashboard or radar to monitor alongside your streams. Paste a link into **Add stream**, or use **More → Go to address** on a panel.

### Highlighted Panel & Primary Slot Swapping
Highlighting a panel does more than just switch audio. In layouts with a defined primary slot (Main + Sidebar, Main + Bottom), the highlighted panel swaps positions with whatever was in the primary slot. All page state, scroll position, and playback continue without interruption — only the position changes.

### Session Persistence
WatchWall reopens where you left off: layout, streams, sound, selected panel and window size. A live stream that has since ended is replaced by whatever that channel is streaming now.

### Dock
Move the mouse to the bottom edge of the window for Add stream, layouts, saved walls, full screen and settings. The dock floats over the wall only while you use it. Settings lets you move it to another edge or keep it visible.

### Keyboard Shortcuts
Use `Cmd` on macOS and `Ctrl` on Windows and Linux. These work even while a stream has the keyboard.

| Key | Action |
| --- | --- |
| `Cmd/Ctrl` + `1`–`9`, `0` | Select panel 1–9, or 10 |
| `Cmd/Ctrl` + `T` | Add stream |
| `Cmd/Ctrl` + `W` | Close the selected panel |
| `Cmd/Ctrl` + `Shift` + `T` | Reopen the last closed panel |
| `Cmd/Ctrl` + `L` | Go to an address in the selected panel |
| `Cmd/Ctrl` + `,` | Settings |
| `F11` | Full screen |
| `1`–`9`, `0` | Select a panel, when no stream has the keyboard |
| `Escape` | Close the open menu |

## Installation
```bash
# Clone the repo
git clone https://github.com/bentonraymer/watchwall.git
cd watchwall

# Install dependencies
npm install

# Run in development
npm start

# Build for distribution
npm run build
```

### DRM signing
Netflix, Prime Video and other DRM sites work with `npm start`, but a packaged macOS or Windows app also needs a Widevine (VMP) signature from castLabs' free EVS service. Set it up once, before `npm run build`:

```bash
python3 -m venv ~/.evs-venv
~/.evs-venv/bin/pip install castlabs-evs
~/.evs-venv/bin/python -m castlabs_evs.account signup
export EVS_PYTHON=~/.evs-venv/bin/python
```

Builds then sign automatically. Without it they still succeed, with a warning, but DRM sites won't play. For the release workflow, add `EVS_ACCOUNT_NAME` and `EVS_PASSWD` as repository secrets.

## Additional Screenshots
![Screenshot1](screenshots/example1.png)
![Screenshot3](screenshots/example3.png)

## Development Disclaimer
WatchWall was developed primarily using Claude Code, including Claude Sonnet 4.6 and Claude Opus 4.6.
