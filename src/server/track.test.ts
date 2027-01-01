/* eslint-disable testing-library/no-debugging-utils -- Needed for testing */
import type {TrackedEvent, TrackOptions as ResolvedTrackOptions} from '@croct/plug/api';
import {track as publish} from '@croct/plug/api';
import {ApiKey, ApiKey as MockApiKey} from '@croct/sdk/apiKey';
import {FilteredLogger} from '@croct/sdk/logging/filteredLogger';
import type {NextRequest, NextResponse} from 'next/server';
import type {TrackOptions} from './track';
import {track} from './track';
import type {RequestContext} from '@/config/context';
import {MissingClientIdError, resolveRequestContext} from '@/config/context';
import {getDefaultFetchTimeout} from '@/config/timeout';
import {isTestMode} from '@/config/testMode';
import {getApiKey} from '@/config/security';
import type {RouteContext} from '@/headers';

jest.mock(
    'next/headers',
    () => ({
        __esModule: true,
        headers: jest.fn(),
        cookies: jest.fn(),
    }),
);

jest.mock(
    '@croct/plug/api',
    () => ({
        __esModule: true,
        ...jest.requireActual('@croct/plug/api'),
        track: jest.fn(),
    }),
);

jest.mock(
    '@/config/security',
    () => ({
        __esModule: true,
        ...jest.requireActual('@/config/security'),
        getApiKey: jest.fn(() => MockApiKey.of('00000000-0000-0000-0000-000000000000')),
    }),
);

jest.mock(
    '@/config/context',
    () => ({
        __esModule: true,
        ...jest.requireActual('@/config/context'),
        resolveRequestContext: jest.fn(),
    }),
);

jest.mock(
    '@/config/timeout',
    () => ({
        __esModule: true,
        ...jest.requireActual('@/config/timeout'),
        getDefaultFetchTimeout: jest.fn(),
    }),
);

jest.mock(
    '@/config/testMode',
    () => ({
        __esModule: true,
        isTestMode: jest.fn(() => false),
    }),
);

describe('track', () => {
    const apiKey = getApiKey().getIdentifier();
    const now = Date.parse('2026-01-01T00:00:00Z');
    const request = {
        clientId: '12345678-1234-1234-1234-123456789012',
        uri: 'http://example.com/checkout',
        referrer: 'http://referrer.com',
        clientIp: '192.0.0.1',
        clientAgent: 'user-agent',
        userToken: 'ct.user',
    } satisfies RequestContext;

    beforeEach(() => {
        delete process.env.NEXT_PUBLIC_CROCT_DEBUG;
        delete process.env.NEXT_PUBLIC_CROCT_BASE_ENDPOINT_URL;

        jest.useFakeTimers({now: now});
        jest.mocked(publish).mockResolvedValue(undefined);
    });

    afterEach(() => {
        jest.useRealTimers();
        jest.mocked(resolveRequestContext).mockReset();
        jest.mocked(publish).mockReset();
        jest.mocked(getDefaultFetchTimeout).mockReset();
        jest.mocked(isTestMode).mockReturnValue(false);
    });

    type TrackScenario = {
        request: RequestContext,
        options: TrackOptions,
        event: TrackedEvent,
        resolvedOptions: ResolvedTrackOptions,
    };

    it.each<[string, TrackScenario]>(Object.entries({
        'with partial context': {
            request: {
                clientId: request.clientId,
                uri: request.uri,
            },
            options: {},
            event: {
                type: 'goalCompleted',
                payload: {
                    goalId: 'signup',
                },
                clientId: request.clientId,
                timestamp: now,
                context: {
                    tabId: expect.toBeString(),
                    url: request.uri,
                },
                clientIp: '127.0.0.1',
            },
            resolvedOptions: {
                apiKey: ApiKey.from(apiKey),
                logger: expect.any(FilteredLogger),
            },
        },
        'with full context': {
            request: request,
            options: {},
            event: {
                type: 'goalCompleted',
                payload: {
                    goalId: 'signup',
                },
                clientId: request.clientId,
                timestamp: now,
                context: {
                    tabId: expect.toBeString(),
                    url: request.uri,
                },
                clientIp: request.clientIp,
                clientAgent: request.clientAgent,
                userToken: request.userToken,
            },
            resolvedOptions: {
                apiKey: ApiKey.from(apiKey),
                logger: expect.any(FilteredLogger),
            },
        },
        'with the URL of the page': {
            request: request,
            options: {
                url: 'http://example.com/signup',
            },
            event: {
                type: 'goalCompleted',
                payload: {
                    goalId: 'signup',
                },
                clientId: request.clientId,
                timestamp: now,
                context: {
                    tabId: expect.toBeString(),
                    url: 'http://example.com/signup',
                },
                clientIp: request.clientIp,
                clientAgent: request.clientAgent,
                userToken: request.userToken,
            },
            resolvedOptions: {
                apiKey: ApiKey.from(apiKey),
                logger: expect.any(FilteredLogger),
            },
        },
        'with override options': {
            request: {
                clientId: request.clientId,
                uri: request.uri,
            },
            options: {
                extra: {
                    cache: 'no-store',
                },
            },
            event: {
                type: 'goalCompleted',
                payload: {
                    goalId: 'signup',
                },
                clientId: request.clientId,
                timestamp: now,
                context: {
                    tabId: expect.toBeString(),
                    url: request.uri,
                },
                clientIp: '127.0.0.1',
            },
            resolvedOptions: {
                apiKey: ApiKey.from(apiKey),
                extra: {
                    cache: 'no-store',
                },
                logger: expect.any(FilteredLogger),
            },
        },
    }))('should track the event %s', async (_, scenario) => {
        jest.mocked(resolveRequestContext).mockResolvedValue(scenario.request);

        await expect(track('goalCompleted', {goalId: 'signup'}, scenario.options)).resolves.toBeUndefined();

        expect(publish).toHaveBeenCalledWith(scenario.event, scenario.resolvedOptions);
    });

    it('should track the user ID of user events', async () => {
        jest.mocked(resolveRequestContext).mockResolvedValue(request);

        await track('userSignedUp', {userId: 'c4r0l'});

        expect(publish).toHaveBeenCalledWith(
            expect.objectContaining({
                type: 'userSignedUp',
                payload: {
                    userId: 'c4r0l',
                },
            }),
            expect.anything(),
        );
    });

    it('should give each event a tab of its own', async () => {
        jest.mocked(resolveRequestContext).mockResolvedValue(request);

        await track('goalCompleted', {goalId: 'signup'});
        await track('goalCompleted', {goalId: 'signup'});

        const [[firstEvent], [secondEvent]] = jest.mocked(publish).mock.calls;

        expect(firstEvent.context.tabId).toMatch(
            /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
        );
        expect(secondEvent.context.tabId).not.toBe(firstEvent.context.tabId);
    });

    it('should report a missing page URL', async () => {
        jest.mocked(resolveRequestContext).mockResolvedValue({
            clientId: request.clientId,
        });

        await expect(track('goalCompleted', {goalId: 'signup'})).rejects.toThrow(
            'The URL of the page where the event occurred is missing. Please specify the `url` option.',
        );

        expect(publish).not.toHaveBeenCalled();
    });

    it('should forward the route context', async () => {
        const route: RouteContext = {
            req: {} as NextRequest,
            res: {} as NextResponse,
        };

        jest.mocked(resolveRequestContext).mockResolvedValue(request);

        await track('goalCompleted', {goalId: 'signup'}, {route: route});

        expect(resolveRequestContext).toHaveBeenCalledWith(route);

        expect(publish).toHaveBeenCalledWith(
            expect.not.objectContaining({route: route}),
            expect.not.objectContaining({route: route}),
        );
    });

    it('should rethrow dynamic server errors', async () => {
        const error = new class DynamicServerError extends Error {
            public readonly digest = 'DYNAMIC_SERVER_USAGE';

            public constructor() {
                super('cause');

                Object.setPrototypeOf(this, new.target.prototype);
            }
        }();

        jest.mocked(resolveRequestContext).mockImplementation(() => {
            throw error;
        });

        await expect(track('goalCompleted', {goalId: 'signup'})).rejects.toBe(error);
    });

    it('should report a missing client ID as is', async () => {
        const error = new MissingClientIdError();

        jest.mocked(resolveRequestContext).mockImplementation(() => {
            throw error;
        });

        await expect(track('goalCompleted', {goalId: 'signup'})).rejects.toBe(error);
    });

    it('should report an error if the route context is missing', async () => {
        jest.mocked(resolveRequestContext).mockImplementation(() => {
            throw new Error('next/headers requires app router');
        });

        await expect(track('goalCompleted', {goalId: 'signup'})).rejects.toThrow(
            'Error resolving request context: next/headers requires app router. '
            + 'This error typically occurs when track() is called outside of app routes '
            + 'without specifying the `route` option. '
            + 'For help, see: https://croct.help/sdk/nextjs/missing-route-context',
        );
    });

    it('should report unexpected errors resolving the context', async () => {
        const error = new Error('unexpected error');

        jest.mocked(resolveRequestContext).mockImplementation(() => {
            throw error;
        });

        const route: RouteContext = {
            req: {} as NextRequest,
            res: {} as NextResponse,
        };

        await expect(track('goalCompleted', {goalId: 'signup'}, {route: route})).rejects.toBe(error);
    });

    it('should report errors tracking the event', async () => {
        const error = new Error('Tracking failed.');

        jest.mocked(resolveRequestContext).mockResolvedValue(request);
        jest.mocked(publish).mockRejectedValue(error);

        await expect(track('goalCompleted', {goalId: 'signup'})).rejects.toBe(error);
    });

    it('should not send the event in test mode', async () => {
        jest.mocked(isTestMode).mockReturnValue(true);
        jest.mocked(resolveRequestContext).mockResolvedValue(request);

        const logger = {
            debug: jest.fn(),
            info: jest.fn(),
            warn: jest.fn(),
            error: jest.fn(),
        };

        await track('goalCompleted', {goalId: 'signup'}, {logger: logger});

        expect(publish).not.toHaveBeenCalled();
        expect(logger.debug).toHaveBeenCalledWith('Test mode is enabled, so the event was not sent.');
    });

    it('should report a missing client ID in test mode', async () => {
        jest.mocked(isTestMode).mockReturnValue(true);

        const error = new MissingClientIdError();

        jest.mocked(resolveRequestContext).mockRejectedValue(error);

        await expect(track('goalCompleted', {goalId: 'signup'})).rejects.toBe(error);
    });

    it('should log warnings and errors', async () => {
        jest.spyOn(console, 'log').mockImplementation();
        jest.spyOn(console, 'debug').mockImplementation();
        jest.spyOn(console, 'warn').mockImplementation();
        jest.spyOn(console, 'error').mockImplementation();
        jest.spyOn(console, 'info').mockImplementation();

        jest.mocked(resolveRequestContext).mockResolvedValue(request);

        await track('goalCompleted', {goalId: 'signup'});

        const {logger} = jest.mocked(publish).mock.calls[0][1];

        expect(logger).not.toBeUndefined();

        logger?.info('info');
        logger?.debug('debug');
        logger?.warn('warning');
        logger?.error('error');

        expect(console.info).not.toHaveBeenCalled();
        expect(console.debug).not.toHaveBeenCalled();
        expect(console.warn).toHaveBeenCalledWith('warning');
        expect(console.error).toHaveBeenCalledWith('error');

        expect(console.log).not.toHaveBeenCalled();
    });

    it('should log all messages if the debug mode is enabled', async () => {
        process.env.NEXT_PUBLIC_CROCT_DEBUG = 'true';

        jest.spyOn(console, 'log').mockImplementation();
        jest.spyOn(console, 'debug').mockImplementation();
        jest.spyOn(console, 'warn').mockImplementation();
        jest.spyOn(console, 'error').mockImplementation();
        jest.spyOn(console, 'info').mockImplementation();

        jest.mocked(resolveRequestContext).mockResolvedValue(request);

        await track('goalCompleted', {goalId: 'signup'});

        const {logger} = jest.mocked(publish).mock.calls[0][1];

        expect(logger).not.toBeUndefined();

        logger?.info('info');
        logger?.debug('debug');
        logger?.warn('warning');
        logger?.error('error');

        expect(console.info).toHaveBeenCalledWith('info');
        expect(console.debug).toHaveBeenCalledWith('debug');
        expect(console.warn).toHaveBeenCalledWith('warning');
        expect(console.error).toHaveBeenCalledWith('error');

        expect(console.log).not.toHaveBeenCalled();
    });

    it('should use the base endpoint URL from the environment', async () => {
        process.env.NEXT_PUBLIC_CROCT_BASE_ENDPOINT_URL = 'https://example.com';

        jest.mocked(resolveRequestContext).mockResolvedValue(request);

        await track('goalCompleted', {goalId: 'signup'});

        expect(publish).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                baseEndpointUrl: process.env.NEXT_PUBLIC_CROCT_BASE_ENDPOINT_URL,
            }),
        );
    });

    it('should use the default fetch timeout', async () => {
        jest.mocked(resolveRequestContext).mockResolvedValue(request);
        jest.mocked(getDefaultFetchTimeout).mockReturnValue(1000);

        await track('goalCompleted', {goalId: 'signup'});

        expect(publish).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                timeout: 1000,
            }),
        );
    });

    it('should override the default fetch timeout', async () => {
        jest.mocked(resolveRequestContext).mockResolvedValue(request);
        jest.mocked(getDefaultFetchTimeout).mockReturnValue(1000);

        await track('goalCompleted', {goalId: 'signup'}, {timeout: 2000});

        expect(publish).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                timeout: 2000,
            }),
        );
    });

    it('should only accept the payload of the event type', async () => {
        jest.mocked(resolveRequestContext).mockResolvedValue(request);

        // @ts-expect-error -- A goal requires a goal ID, not an order
        await track('goalCompleted', {order: {}});

        expect(publish).toHaveBeenCalled();
    });
});
