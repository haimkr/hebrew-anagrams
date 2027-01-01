// Demo mode: this page, opened with ?demo in its address, keeps nothing and sends nothing. Copied from the software-demo skill.
// It must be the first script of the page, an ordinary one (no type="module", no async): <script src="demo-mode.js"></script>
// The site then works as always, on empty data in memory that is gone when the page closes. What the visitor really has is never read or written.
(() => {
    // Also by the name of the frame: it stays when a link inside the demonstration opens a page without ?demo.
    if (!new URLSearchParams(location.search).has('demo') && window.name !== 'demo-mode') return;
    const blocked = new Set(), no = what => { blocked.add(what); return new DOMException(`${what} is off in demo mode`, 'SecurityError'); };
    const put = (on, name, value) => Object.defineProperty(on, name, { configurable: false, enumerable: true, ...value });

    const memory = () => {
        const all = new Map();
        const api = {
            getItem: key => all.get(String(key)) ?? null, setItem: (key, value) => { all.set(String(key), String(value)); }, removeItem: key => { all.delete(String(key)); },
            clear: () => all.clear(), key: i => [...all.keys()][i] ?? null,
        };
        return new Proxy(api, {
            get: (_, key) => key === 'length' ? all.size : Object.hasOwn(api, key) ? api[key] : typeof key === 'string' ? all.get(key) : undefined,
            set: (_, key, value) => { all.set(String(key), String(value)); return true; },
            has: (_, key) => Object.hasOwn(api, key) || all.has(key),
            deleteProperty: (_, key) => { all.delete(key); return true; },
            ownKeys: () => [...all.keys()], defineProperty: () => false,
            getOwnPropertyDescriptor: (_, key) => all.has(key) ? { value: all.get(key), writable: true, enumerable: true, configurable: true } : undefined,
        });
    };
    const local = memory(), session = memory();
    try {
        put(window, 'localStorage', { get: () => local });
        put(window, 'sessionStorage', { get: () => session });
        put(document, 'cookie', { get: () => '', set: () => { no('a cookie'); } });
        put(navigator, 'serviceWorker', { value: undefined });
        // What can't be kept in memory here is refused, and the check of the tour names it.
        IDBFactory.prototype.open = IDBFactory.prototype.deleteDatabase = () => { throw no('IndexedDB'); };
        if (window.CacheStorage) CacheStorage.prototype.open = CacheStorage.prototype.delete = async () => { throw no('a cache'); };
        if (navigator.storage?.getDirectory) StorageManager.prototype.getDirectory = async () => { throw no('a private file'); };
        if (window.BroadcastChannel) BroadcastChannel.prototype.postMessage = () => { no('a message to other tabs'); };
        navigator.sendBeacon = () => { no('sending to a server'); return false; };
        // A worker has a world of its own, which this file can't close. It is only named, to be checked by a person.
        window.Worker = class extends Worker { constructor(...all) { blocked.add('not closed: a worker, check that it keeps and sends nothing'); super(...all); } };
        window.SharedWorker = class { constructor() { throw no('a shared worker'); } };
        window.WebSocket = class { constructor() { throw no('a socket'); } };
        const reads = method => /^(get|head)$/i.test(method ?? 'get'), realFetch = window.fetch, realOpen = XMLHttpRequest.prototype.open;
        window.fetch = async (what, options) => { if (!reads(options?.method ?? what?.method)) throw no('sending to a server'); return realFetch.call(window, what, options); };
        XMLHttpRequest.prototype.open = function (method, ...rest) { if (!reads(method)) throw no('sending to a server'); return realOpen.call(this, method, ...rest); };
    } catch (e) { console.error('Demo mode could not start', e); return; }
    // Only now, and only when it really worked: without this mark no tour starts.
    if (window.localStorage === local && window.sessionStorage === session && document.cookie === '') put(window, 'demoMode', { value: { blocked } });
})();
