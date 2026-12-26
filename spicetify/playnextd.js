// sends spotify's queue to playnextd and plays the track that is asked for there
// PORT and TOKEN are filled in by `playnextd setup spotify`
(async function playnextd() {
    while (!window.Spicetify?.Platform?.PlayerAPI?.getQueue || !Spicetify.Player) await new Promise(r => setTimeout(r, 300));
    const player = Spicetify.Platform.PlayerAPI;
    let socket, last = "";
    const image = t => {
        const url = t.images?.[0]?.url ?? t.album?.images?.[0]?.url ?? t.metadata?.image_url ?? "";
        return url.replace("spotify:image:", "https://i.scdn.co/image/");
    };
    const item = (t, queued) => ({
        uri: t.uri, uid: t.uid ?? "", queued, art: image(t),
        title: t.name ?? t.metadata?.title ?? "",
        artist: t.artists?.map(a => a.name).join(", ") ?? t.metadata?.artist_name ?? "",
    });
    function send(force) {
        if (socket?.readyState !== 1) return;
        const q = player.getQueue() ?? {}, now = Spicetify.Player.data?.item;
        const queue = [...(q.queued ?? []).map(t => item(t, true)), ...(q.nextUp ?? []).map(t => item(t, false))]
            .filter(t => t.title).slice(0, 30);
        const text = JSON.stringify({ playing: !!Spicetify.Player.isPlaying?.(), now: now?.name ?? now?.metadata?.title ?? "", queue });
        if (!force && text === last) return;
        socket.send(last = text);
    }
    function connect() {
        socket = new WebSocket("ws://127.0.0.1:@PORT@/@TOKEN@");
        socket.onopen = () => send(true);
        socket.onmessage = e => {
            const t = JSON.parse(e.data);
            if (t.uri) player.skipTo({ uri: t.uri, uid: t.uid || undefined });
        };
        socket.onclose = () => setTimeout(connect, 4000);
    }
    player._events?.addListener?.("queue_update", () => setTimeout(send, 50));
    Spicetify.Player.addEventListener("songchange", () => setTimeout(send, 300));
    Spicetify.Player.addEventListener("onplaypause", () => setTimeout(send, 100));
    connect();
})();
