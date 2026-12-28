// The demonstration at /kabinet/demo/: the same cabinet over a network that does not exist. Nobody signs in and nothing is asked
// from the server (main.tsx puts demo/server.ts in place of the network), so no real figure can get here.

export const DEMO = /^\/kabinet\/demo(\/|$)/.test(window.location.pathname)
