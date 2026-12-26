// runs inside the page: reads the site's own queue, and starts a track from it
(() => {
    const text = t => t?.simpleText ?? t?.runs?.map(r => r.text).join("") ?? "";
    const panel = x => x?.playlistPanelVideoRenderer ?? x?.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
    // a youtube row; the index comes along, one video can be there twice
    const video = (x, i) => {
        const v = panel(x);
        return v && { uri: v.videoId, uid: String(i), title: text(v.title), artist: text(v.shortBylineText), art: v.thumbnail?.thumbnails?.at(-1)?.url ?? "", current: !!v.selected };
    };
    const after = list => {
        const at = list.findIndex(t => t?.current);
        return at < 0 ? [] : list.slice(at + 1).filter(t => t?.title);
    };

    const sound = (s, uid) => ({ uri: String(s.id), uid, title: s.title ?? "", artist: s.user?.username ?? "", art: s.artwork_url || s.user?.avatar_url || "" });
    let manager, asked = 0;
    // a single song has no queue: soundcloud looks for related ones when it ends. the same list, earlier
    const related = { id: null, tracks: [] };
    async function relate(id) {
        related.id = id; related.tracks = [];
        const client = window.__sc_hydration?.find(h => h.hydratable === "apiClient")?.data?.id;
        const answer = await fetch(`https://api-v2.soundcloud.com/tracks/${id}/related?limit=20&client_id=${client}`);
        if (!answer.ok) throw new Error(answer.status);
        const got = await answer.json();
        if (related.id === id) related.tracks = got.collection ?? [];
    }
    const soundcloud = {
        manager() {
            if (manager || !window.webpackJsonp) return manager;
            const id = "playnextd-" + Date.now();
            let load;
            window.webpackJsonp.push([[id], { [id]: (m, e, r) => { load = r; } }, [[id]]]);
            for (const key in load?.c ?? {}) {
                const x = load.c[key].exports;
                try { if (x?.getQueue && x.setCurrentItem && x.getQueueState) return manager = x; } catch {}
            }
        },
        list() {
            const m = this.manager();
            if (!m) return [];
            const next = m.getQueue().models.slice(m.getQueueState().currentIndex + 1);
            if (m.hasMoreAhead()) {
                if (next.length < 10 && Date.now() - asked > 5000) { asked = Date.now(); m.pullNext(10 - next.length); }
            } else if (!next.length && m.hasFallback() && m.getState("fallbackEnabled")) {
                const id = m.getCurrentSound()?.id;
                if (id && related.id !== id) relate(id).catch(() => setTimeout(() => { if (related.id === id) related.id = null; }, 5000));   // try again
                return related.tracks.map(t => sound(t, "related")).filter(t => t.title);
            }
            return next.map(i => sound({ id: i.id, ...i.sound?.attributes }, String(i.cid ?? ""))).filter(t => t.title);
        },
        now() { return this.manager()?.getCurrentSound()?.attributes?.title; },
        playing() { return !!this.manager()?.isPlaying(); },
        play(t) {
            const m = this.manager(), all = m?.getQueue().models ?? [];
            const item = all.find(i => i.cid === t.uid) ?? all.find(i => String(i.sound?.attributes?.id) === t.uri);
            if (item) return m.setCurrentItem(item, { userInitiated: true });
            const track = related.tracks.find(x => String(x.id) === t.uri), now = m.getCurrentQueueItem();
            if (!track || !now) return;
            const model = new now.sound.constructor(track);
            m.injectExplicitQueueItem(now.clone({ sound: model, originalModel: model, explicit: true }));
            m.playNext({ userInitiated: true });
        },
    };
    const sounding = () => [...document.querySelectorAll("video")].some(v => !v.paused && !v.ended);
    const music = {
        queue: () => document.querySelector("ytmusic-player-queue")?.queue,
        items() {
            const s = this.queue()?.store;
            return (s?.store ?? s)?.getState?.().queue?.items ?? [];
        },
        list() { return after(this.items().map(video)); },
        playing: sounding,
        play(t) {
            const items = this.items(), same = i => panel(items[i])?.videoId === t.uri;
            const i = same(+t.uid) ? +t.uid : items.findIndex((_, n) => same(n));
            if (i >= 0) document.querySelectorAll("ytmusic-player-queue-item")[i]?.querySelector("ytmusic-play-button-renderer")?.click();
        },
    };
    const youtube = {
        panel: () => location.pathname === "/watch" && new URLSearchParams(location.search).has("list") ? document.querySelector("ytd-watch-flexy ytd-playlist-panel-renderer") : null,
        list() { return after((this.panel()?.data?.contents ?? []).map(video)); },
        playing: sounding,
        play(t) {
            const rows = [...this.panel()?.querySelectorAll("ytd-playlist-panel-video-renderer") ?? []];
            const row = rows.find(r => r.data?.videoId === t.uri);
            row?.querySelector("a#wc-endpoint")?.click();
        },
    };
    const site = { "soundcloud.com": soundcloud, "music.youtube.com": music, "www.youtube.com": youtube }[location.hostname];
    if (!site) return;

    let last = "", sent = 0;
    function look() {
        let state;
        try {
            const queue = site.list().slice(0, 30).map(({ uri, uid, title, artist, art }) => ({ uri, uid, title, artist, art, queued: false }));
            state = { playing: site.playing(), now: navigator.mediaSession?.metadata?.title || site.now?.() || document.title, queue };
        } catch { return; }
        const line = JSON.stringify(state);
        // again from time to time: the worker may have been asleep
        if (line === last && Date.now() - sent < 20000) return;
        last = line; sent = Date.now();
        document.dispatchEvent(new CustomEvent("playnextd-state", { detail: line }));
    }
    document.addEventListener("playnextd-play", e => {
        try { site.play(JSON.parse(e.detail)); } catch {}
        setTimeout(look, 400);
    });
    setInterval(look, 1000);
})();
