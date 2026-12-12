import {createHash} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import * as ReactDOM from 'react-dom';
import {startTiming} from '@/serverTiming';
import type {Timing} from '@/serverTiming';
import {TIMING_INTEGRITY, TIMING_PATH, TIMING_SCRIPT} from '@/timingScript';

jest.mock('react-dom', () => ({__esModule: true, preinit: jest.fn()}));

describe('serverTiming', () => {
    const context = {basePath: '/store', nonce: 'abc'};

    beforeEach(() => {
        jest.useFakeTimers();
        delete process.env.CROCT_SERVER_TIMING;
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.restoreAllMocks();
        jest.mocked(ReactDOM.preinit).mockReset();
        delete process.env.CROCT_SERVER_TIMING;
        delete process.env.NEXT_PHASE;
    });

    function collect(target: {croctTimings?: Timing[]}, src: string): void {
        const script = {src: new URL(src, 'https://example.com').href, remove: jest.fn()};

        runInNewContext(TIMING_SCRIPT, {window: target, document: {currentScript: script}, URL: URL});

        expect(script.remove).toHaveBeenCalledTimes(1);
    }

    it('should report timings by default using a fixed script with integrity protection', () => {
        const slot = 'home-hero@1#</script>,%';
        const stop = startTiming({type: 'fetch', slot: slot}, context);

        jest.advanceTimersByTime(250);
        stop?.();

        const [src, options] = jest.mocked(ReactDOM.preinit).mock.calls[0];
        const target: {croctTimings?: Timing[]} = {};

        expect(src.split('#')[0]).toBe(`/store${TIMING_PATH}`);
        expect(src).not.toContain('<');
        expect(TIMING_INTEGRITY).toBe(`sha256-${createHash('sha256').update(TIMING_SCRIPT).digest('base64')}`);
        expect(options).toEqual({
            as: 'script',
            integrity: TIMING_INTEGRITY,
            crossOrigin: 'anonymous',
            fetchPriority: 'low',
            nonce: 'abc',
        });

        collect(target, src);

        expect(target.croctTimings).toEqual([{type: 'fetch', slot: slot, elapsedMs: 250}]);
    });

    it('should collect equal calls separately and ignore hydration replays', () => {
        startTiming({type: 'evaluate'}, context)?.();
        startTiming({type: 'evaluate'}, context)?.();

        const [[first], [second]] = jest.mocked(ReactDOM.preinit).mock.calls;
        const target: {croctTimings?: Timing[]} = {};

        collect(target, first);
        collect(target, second);
        collect(target, first);

        expect(target.croctTimings).toEqual([
            {type: 'evaluate', elapsedMs: 0},
            {type: 'evaluate', elapsedMs: 0},
        ]);
    });

    it('should ignore malformed data and unavailable globals', () => {
        const target = {};

        collect(target, '/script#id,%');
        collect(target, '/script#id,{}');
        collect(target, '/script#id,{"type":"fetch","elapsedMs":1}');

        expect(target).toEqual({});

        collect(Object.freeze(target), '/script#id,{"type":"evaluate","elapsedMs":1}');
    });

    it('should preserve the original error when reporting fails', async () => {
        const error = new Error('Failure');

        jest.mocked(ReactDOM.preinit).mockImplementation(() => {
            throw new Error('Reporting failed');
        });

        await expect(Promise.reject(error).finally(startTiming({type: 'evaluate'}, context))).rejects.toBe(error);
        expect(ReactDOM.preinit).toHaveBeenCalledTimes(1);
    });

    it('should skip delivery without the proxy', () => {
        expect(startTiming({type: 'evaluate'}, undefined)).toBeUndefined();

        expect(ReactDOM.preinit).not.toHaveBeenCalled();
    });

    it('should skip timing when the runtime has no performance clock', () => {
        const clock = globalThis.performance;

        try {
            Reflect.deleteProperty(globalThis, 'performance');

            expect(startTiming({type: 'evaluate'}, context)).toBeUndefined();
        } finally {
            Reflect.set(globalThis, 'performance', clock);
        }
    });

    it('should skip delivery on versions of React DOM without preinit', () => {
        const original = ReactDOM.preinit;

        try {
            Reflect.deleteProperty(ReactDOM, 'preinit');

            startTiming({type: 'evaluate'}, context)?.();

            expect(original).not.toHaveBeenCalled();
        } finally {
            Reflect.set(ReactDOM, 'preinit', original);
        }
    });

    it('should not time calls when disabled', () => {
        process.env.CROCT_SERVER_TIMING = 'false';

        expect(startTiming({type: 'evaluate'}, context)).toBeUndefined();
        expect(startTiming({type: 'fetch', slot: 'home-hero@1'}, 'static')).toBeUndefined();
    });

    it('should only log static and build-time calls on the server', () => {
        const log = jest.spyOn(console, 'log').mockImplementation();

        startTiming({type: 'fetch', slot: 'home-hero@1'}, 'static')?.();
        process.env.NEXT_PHASE = 'phase-production-build';
        startTiming({type: 'evaluate'}, context)?.();

        expect(log).toHaveBeenCalledWith('Croct timing: {"type":"fetch","slot":"home-hero@1","elapsedMs":0}');
        expect(log).toHaveBeenCalledWith('Croct timing: {"type":"evaluate","elapsedMs":0}');
        expect(ReactDOM.preinit).not.toHaveBeenCalled();
    });
});
