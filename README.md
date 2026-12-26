# Machine Shop
Browser games and a pair of 3D engines: **https://osomoore.github.io/machine-shop/**

This repository holds the start page, the controller support and the Android TV app. The games live in repositories of their own; only their finished builds are published here.

| Folder | What it is |
|---|---|
| `site/` | Start page. `pad.js` runs in every game: it gives mouse games a pointer for controllers and the TV remote, and makes a held View button lead back to the start page |
| `publish/` | The action that puts a finished build on the site |
| `android/` | The app for Android TV, phones and tablets: one full-screen window with the site |

## How a game gets here
Each game has its own workflow. It builds the game and ends with:

```yaml
- uses: osomoore/machine-shop/publish@main
  with:
    game: folder-name        # becomes games/folder-name/
    from: dist               # a folder with an index.html, or one HTML file
    key: ${{ secrets.MACHINE_SHOP_KEY }}
```

- `MACHINE_SHOP_KEY` is the private half of a deploy key of this repository with write access. Every game has its own.
- Each card shows the commit and the time of the build that is online (`games/<name>/build.json`).
- The build is refused if it contains source maps, keys, mail addresses or paths from a PC.
- The site is the branch `gh-pages`. It is always a single commit, so old builds do not pile up.
- A new game also needs a card in `site/index.html`, a 640 by 360 picture in `site/img/`, and an entry in `GAMES` in `site/pad.js` if it is made for a mouse.

## The app
`.\android\build.ps1` makes `android\out\MachineShop.apk`; add `-Install -Device <address>:5555` to put it on a TV box. It needs a JDK 17 and the Android SDK, looked for in `AndroidDev` in your user folder.

New games and new versions appear by themselves. The app only has to be built again when `android/` changes.

- **Back** on the remote goes from a game to the start page, and from there out of the app. A controller's B button never ends a game.
- **Remote without a controller:** the arrows move the pointer, OK clicks.
- `chrome://inspect` on a PC connected with adb shows the running page, which is the way to measure frame rates on the box.
