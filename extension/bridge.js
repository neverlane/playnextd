// between the page and the worker
let port;
function open() {
    port = chrome.runtime.connect();
    port.onMessage.addListener(t => document.dispatchEvent(new CustomEvent("playnextd-play", { detail: JSON.stringify(t) })));
    port.onDisconnect.addListener(() => { port = null; });
}
document.addEventListener("playnextd-state", e => {
    try {
        if (!port) open();
        port.postMessage(JSON.parse(e.detail));
    } catch {}   // the extension was updated: this tab works again after a reload
});
