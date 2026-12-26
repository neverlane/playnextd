# playnextd

the "up next" queue of web players and spotify, for linux bars, widgets and scripts.

mpris tells a bar what plays now. what plays *next* is an optional part of it (`TrackList`) that
chromium browsers do not provide. playnextd reads the queue from the player itself and gives it to
anything that can read json. it can also start a track from that queue.

it never touches sound, so it does not matter whether you use pipewire, pulseaudio or anything else.

| player | queue |
|:--|:--|
| soundcloud | the player's queue; for a single song, its related tracks |
| youtube music | the player's queue |
| youtube | playlists and mixes; a single video has no queue |
| spotify desktop app | through [spicetify](https://spicetify.app) |

spotify's web player is not supported.

## install

you need linux, python 3.9 or newer and a chromium browser, version 116 or newer. there are no other dependencies.

```sh
git clone https://github.com/neverlane/playnextd
cd playnextd
mkdir -p ~/.local/bin && ln -s "$PWD/playnextd" ~/.local/bin/playnextd
playnextd setup service     # systemd; without it, start `playnextd run` with your session
playnextd setup browser     # prints the folder to load in chrome://extensions
playnextd setup spotify     # only if you use Spicetify
```

play something, then:

```sh
playnextd list      # what comes next
playnextd play 2    # start the second one
```

after an update, run the same `setup` commands again, `systemctl --user restart playnextd`,
press reload on the extension and reload the tabs with music.

## use it in a bar

**waybar**: [examples/waybar/config.jsonc](examples/waybar/config.jsonc). it shows the next track,
the list in the tooltip, and a click skips to the next track.

**quickshell, ags, eww, your own script**: run `playnextd watch`. it prints one json line per change:

```json
{"source": "web", "playing": true, "now": "Song", "queue": [
  {"uri": "123", "uid": "c42", "title": "Next song", "artist": "Someone", "art": "https://…", "queued": false}
]}
```

(on one line; it is split here to fit.)

- `source` is `web` or `spotify`. each has its own queue; `playing` says which one to show.
- `queue` has up to 30 tracks. it is `null` when that player is gone.
- `queued` is true for tracks the listener added by hand (spotify only).

to start a track, write its `source`, `uri` and `uid` to stdin as one json line:

```json
{"source": "web", "uri": "123", "uid": "c42"}
```

the same lines go over the unix socket `$XDG_RUNTIME_DIR/playnextd.sock`, if you would rather not
start a process. there, an empty `{}` line marks the end of the current state.

## how it works

```
page.js ─ bridge.js ─ worker.js ──websocket──┐
(reads the player)  (picks the tab)          ├─ playnextd ──unix socket── bar, script
spotify + spicetify ─────────────websocket──┘
```

## privacy and safety

- the queue goes only to `127.0.0.1`. playnextd sends nothing to the internet. for a single
  soundcloud song the page asks soundcloud itself for related tracks.
- the daemon accepts only its own extension and spotify, and only with a random token that
  `setup` creates on your machine. the unix socket is readable only by you.
- the extension runs only on the three sites above.

## limits

- these sites have no official access to the queue. playnextd uses the insides of their players,
  so a site update can break it.
- soundcloud changes its related tracks a little on each request, so after a single song it may play
  something other than the first one shown.
- if several tabs play, the one that started last is used.
- not done yet: mpris `TrackList`, firefox.

## development

```sh
python3 -m unittest discover tests
```

[mit](LICENSE)
