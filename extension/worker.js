// picks the tab that plays and passes its queue to playnextd; config.js is written by `playnextd setup browser`
importScripts("config.js");
const tabs = new Map();   // port: its last state
let active = null, socket = null, last = "";

function send() {
    if (socket?.readyState !== WebSocket.OPEN) return;
    const s = tabs.get(active);
    const line = JSON.stringify(s ? { playing: s.playing, now: s.now, queue: s.queue } : { playing: false, now: "", queue: [] });
    if (line !== last) socket.send(last = line);
}
function connect() {
    if (socket && socket.readyState <= WebSocket.OPEN) return;
    const s = socket = new WebSocket(`ws://127.0.0.1:${PORT}/${TOKEN}`);
    s.onopen = () => { last = ""; send(); };
    s.onmessage = e => {
        const t = JSON.parse(e.data);
        if (t.uri) active?.postMessage({ uri: t.uri, uid: t.uid });
    };
    s.onclose = () => { if (tabs.size) setTimeout(connect, 5000); };
}
// messages keep the worker awake while there is a tab to listen to
setInterval(() => { if (tabs.size && socket?.readyState === WebSocket.OPEN) socket.send("{}"); }, 20000);

chrome.runtime.onConnect.addListener(port => {
    port.onMessage.addListener(state => {
        const was = tabs.get(port);
        tabs.set(port, state);
        if (!tabs.has(active) || state.playing && (!was?.playing || !tabs.get(active).playing)) active = port;
        connect();
        send();
    });
    port.onDisconnect.addListener(() => {
        tabs.delete(port);
        if (port === active) active = [...tabs.keys()].find(p => tabs.get(p).playing) ?? null;
        send();
        if (!tabs.size) socket?.close();
    });
});
