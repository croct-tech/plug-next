import {getEnvFlag} from '@/config/env';

/** @internal */
export function isTimingEnabled(): boolean {
    return getEnvFlag(process.env.CROCT_SERVER_TIMING ?? 'true');
}

// The proxy serves identical bytes for every request. Only the URL fragment carries data.
/** @internal */
export const TIMING_SCRIPT = `(() => {
    const script = document.currentScript;

    try {
        const [id, data] = new URL(script.src).hash.slice(1).split(',');
        const timing = JSON.parse(decodeURIComponent(data));

        if (!id || !Number.isFinite(timing.elapsedMs) || timing.elapsedMs < 0) return;

        const entry = {type: timing.type, elapsedMs: timing.elapsedMs};
        if (timing.type === 'fetch' && typeof timing.slot === 'string') {
            entry.slot = timing.slot;
        } else if (timing.type !== 'evaluate') {
            return;
        }

        const seen = window[Symbol.for('@croct/plug-next/timings')] ??= new Set();
        if (!seen.has(id)) {
            (window.croctTimings ??= []).push(entry);
            seen.add(id);
        }
    } catch {
        // Invalid data or a read-only global must not affect the application.
    } finally {
        script?.remove();
    }
})();`;

/** @internal */
export const TIMING_INTEGRITY = 'sha256-LeQBHsFshQiObb1vt2Hfjxi4gviTh2u78KFqumhQ1W8=';

/** @internal */
export const TIMING_PATH = `/_croct/timings/${TIMING_INTEGRITY.slice(7, 19).replace(/\//g, '_')}`;
