import { lazy } from "react";

/**
 * Settings, loaded on demand.
 *
 * The settings surface (plus ModelsConfig, which is only reachable from inside
 * it) was ~400 kB of the main chunk — measured at first at 589 kB into the
 * 1003 kB bundle and running through to the end. Most of that is the provider
 * and model configuration UI, which an ordinary session never opens.
 *
 * App.tsx already renders this under `{showSettings && ...}`, so lazy loading
 * costs nothing on the hot path: the chunk is requested the first time the
 * user opens settings, and the browser caches it from then on.
 */
const Settings = lazy(() => import("./Settings"));

export default Settings;
