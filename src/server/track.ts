import type {TrackedEvent, TrackOptions as BaseOptions} from '@croct/plug/api';
import {track as publish} from '@croct/plug/api';
import type {EventType} from '@croct/sdk/eventPublisher';
import {FilteredLogger} from '@croct/sdk/logging/filteredLogger';
import {ConsoleLogger} from '@croct/sdk/logging/consoleLogger';
import {formatCause} from '@croct/sdk/error';
import {getApiKey} from '@/config/security';
import {getRequestContext} from '@/config/context';
import {Header} from '@/config/http';
import {getDefaultFetchTimeout} from '@/config/timeout';
import type {CookieReader, HeaderReader, RouteContext} from '@/headers';
import {getCookies, getHeaders} from '@/headers';
import {getEnvEntry, getEnvFlag} from '@/config/env';
import {isDynamicServerError} from '@/errors';

/**
 * The properties of an event, as the tracking API expects them.
 */
export type TrackedEventPayload<T extends EventType = EventType> = TrackedEvent<T>['payload'];

export type TrackOptions = Omit<BaseOptions, 'apiKey' | 'appId'> & {
    route?: RouteContext,

    /**
     * The URL of the page where the event occurred.
     *
     * Defaults to the URL of the current request, which is not the page in API routes.
     */
    url?: string,
};

/**
 * Tracks an event for the user of the current request.
 *
 * The event belongs to the same client, user, and session as the request: it carries the
 * client ID, the user token, and the IP address of the request. As a server has no tab, each
 * event gets a tab of its own.
 */
export async function track<T extends EventType>(
    type: T,
    payload: TrackedEventPayload<T>,
    options: TrackOptions = {},
): Promise<void> {
    const {route, url, logger, ...rest} = options;

    let headers: HeaderReader;
    let cookies: CookieReader;

    try {
        headers = await getHeaders(route);
        cookies = await getCookies(route);
    } catch (error: unknown) {
        if (isDynamicServerError(error) || route !== undefined) {
            return Promise.reject(error);
        }

        return Promise.reject(
            new Error(
                `Error resolving request context: ${formatCause(error)}. `
                + 'This error typically occurs when track() is called outside of app routes '
                + 'without specifying the `route` option. '
                + 'For help, see: https://croct.help/sdk/nextjs/missing-route-context',
            ),
        );
    }

    // The proxy passes the client ID on, so without it the proxy didn't run on this route
    if (headers.get(Header.CLIENT_ID) === null) {
        return Promise.reject(
            new Error(
                'Croct\'s client ID is missing. '
                + 'Croct\'s proxy, or middleware in Next.js 15 and earlier, must run on the routes '
                + 'that track events, including API routes. Check that its matcher includes this route. '
                + 'For help, see: https://croct.help/sdk/nextjs/missing-middleware',
            ),
        );
    }

    const context = getRequestContext(headers, cookies);
    const pageUrl = url ?? context.uri;

    if (pageUrl === undefined) {
        return Promise.reject(
            new Error(
                'The URL of the page where the event occurred is missing. '
                + 'Please specify the `url` option.',
            ),
        );
    }

    const timeout = getDefaultFetchTimeout();

    return publish<T>(
        {
            type: type,
            payload: payload,
            clientId: context.clientId,
            timestamp: Date.now(),
            context: {
                tabId: crypto.randomUUID(),
                url: pageUrl,
            },
            clientIp: context.clientIp ?? '127.0.0.1',
            ...(context.userToken !== undefined && {userToken: context.userToken}),
            ...(context.clientAgent !== undefined && {clientAgent: context.clientAgent}),
        },
        {
            apiKey: getApiKey(),
            ...getEnvEntry('baseEndpointUrl', process.env.NEXT_PUBLIC_CROCT_BASE_ENDPOINT_URL),
            ...(timeout !== undefined && {timeout: timeout}),
            logger: logger ?? (
                getEnvFlag(process.env.NEXT_PUBLIC_CROCT_DEBUG)
                    ? new ConsoleLogger()
                    : FilteredLogger.include(new ConsoleLogger(), ['warn', 'error'])
            ),
            ...rest,
        },
    );
}
