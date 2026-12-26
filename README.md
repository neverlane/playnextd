# playnextd

The "up next" queue of web players and Spotify, for Linux bars, widgets and scripts.

MPRIS tells a bar what plays now. What plays *next* is an optional part of it (`TrackList`) that
Chromium browsers do not provide. playnextd reads the queue from the player itself and gives it to
anything that can read JSON. It can also start a track from that queue.

It never touches sound, so it does not matter whether you use PipeWire, PulseAudio or anything else.

| Player | Queue |
|:--|:--|
| SoundCloud | the player's queue; for a single song, its related tracks |
| YouTube Music | the player's queue |
| YouTube | playlists and mixes; a single video has no queue |
| Spotify desktop app | through [Spicetify](https://spicetify.app) |

Spotify's web player is not supported.

## Install

You need Linux, Python 3.9 or newer and a Chromium browser, version 116 or newer. There are no other dependencies.

```sh
git clone https://github.com/neverlane/playnextd
cd playnextd
mkdir -p ~/.local/bin && ln -s "$PWD/playnextd" ~/.local/bin/playnextd
playnextd setup service     # systemd; without it, start `playnextd run` with your session
playnextd setup browser     # prints the folder to load in chrome://extensions
playnextd setup spotify     # only if you use Spicetify
```

Play something, then:

```sh
playnextd list      # what comes next
playnextd play 2    # start the second one
```

After an update, run the same `setup` commands again, `systemctl --user restart playnextd`,
press reload on the extension and reload the tabs with music.

## Use it in a bar

**Waybar**: [examples/waybar/config.jsonc](examples/waybar/config.jsonc). It shows the next track,
the list in the tooltip, and a click skips to the next track.

**Quickshell, AGS, eww, your own script**: run `playnextd watch`. It prints one JSON line per change:

```json
{"source": "web", "playing": true, "now": "Song", "queue": [
  {"uri": "123", "uid": "c42", "title": "Next song", "artist": "Someone", "art": "https://…", "queued": false}
]}
```

(On one line; it is split here to fit.)

- `source` is `web` or `spotify`. Each has its own queue; `playing` says which one to show.
- `queue` has up to 30 tracks. It is `null` when that player is gone.
- `queued` is true for tracks the listener added by hand (Spotify only).

To start a track, write its `source`, `uri` and `uid` to stdin as one JSON line:

```json
{"source": "web", "uri": "123", "uid": "c42"}
```

The same lines go over the Unix socket `$XDG_RUNTIME_DIR/playnextd.sock`, if you would rather not
start a process. There, an empty `{}` line marks the end of the current state.

## How it works

```
page.js ─ bridge.js ─ worker.js ──WebSocket──┐
(reads the player)  (picks the tab)          ├─ playnextd ──Unix socket── bar, script
Spotify + Spicetify ─────────────WebSocket──┘
```

## Privacy and safety

- The queue goes only to `127.0.0.1`. playnextd sends nothing to the internet. For a single
  SoundCloud song the page asks SoundCloud itself for related tracks.
- The daemon accepts only its own extension and Spotify, and only with a random token that
  `setup` creates on your machine. The Unix socket is readable only by you.
- The extension runs only on the three sites above.

## Limits

- These sites have no official access to the queue. playnextd uses the insides of their players,
  so a site update can break it.
- SoundCloud changes its related tracks a little on each request, so after a single song it may play
  something other than the first one shown.
- If several tabs play, the one that started last is used.
- Not done yet: MPRIS `TrackList`, Firefox.

## Development

```sh
python3 -m unittest discover tests
```

[MIT](LICENSE)
