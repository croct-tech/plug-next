import type {TrackedEvent, TrackOptions as BaseOptions} from '@croct/plug/api';
import {track as publish} from '@croct/plug/api';
import type {EventType} from '@croct/sdk/eventPublisher';
import {FilteredLogger} from '@croct/sdk/logging/filteredLogger';
import {ConsoleLogger} from '@croct/sdk/logging/consoleLogger';
import {formatCause} from '@croct/sdk/error';
import {getApiKey} from '@/config/security';
import type {RequestContext} from '@/config/context';
import {MissingClientIdError, resolveRequestContext} from '@/config/context';
import {getDefaultFetchTimeout} from '@/config/timeout';
import {isTestMode} from '@/config/testMode';
import type {RouteContext} from '@/headers';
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
 *
 * In test mode, the event is not sent.
 */
export async function track<T extends EventType>(
    type: T,
    payload: TrackedEventPayload<T>,
    options: TrackOptions = {},
): Promise<void> {
    const {route, url, logger: customLogger, ...rest} = options;

    let context: RequestContext;

    try {
        context = await resolveRequestContext(route);
    } catch (error: unknown) {
        if (isDynamicServerError(error) || error instanceof MissingClientIdError || route !== undefined) {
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

    const pageUrl = url ?? context.uri;

    if (pageUrl === undefined) {
        return Promise.reject(
            new Error(
                'The URL of the page where the event occurred is missing. '
                + 'Please specify the `url` option.',
            ),
        );
    }

    const logger = customLogger ?? (
        getEnvFlag(process.env.NEXT_PUBLIC_CROCT_DEBUG)
            ? new ConsoleLogger()
            : FilteredLogger.include(new ConsoleLogger(), ['warn', 'error'])
    );

    if (isTestMode()) {
        // eslint-disable-next-line testing-library/no-debugging-utils -- A logger call, not a testing utility
        logger.debug('Test mode is enabled, so the event was not sent.');

        return;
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
            logger: logger,
            ...rest,
        },
    );
}
