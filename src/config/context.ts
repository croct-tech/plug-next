import {Token} from '@croct/sdk/token';
import {Header} from '@/config/http';
import {getUserTokenCookieOptions} from '@/config/cookie';
import type {CookieReader, HeaderReader, RouteContext} from '@/headers';
import {getCookies, getHeaders} from '@/headers';
import {getEnvValue} from '@/config/env';

/**
 * The error thrown when the request has no client ID, as Croct's proxy didn't run on its route.
 *
 * @internal
 */
export class MissingClientIdError extends Error {
    public constructor() {
        super(
            'Croct\'s Client ID is missing. '
            + 'Croct\'s proxy, or middleware in Next.js 15 and earlier, must run on every route '
            + 'that uses Croct on the server, including API routes. '
            + 'Check that it is configured and that its matcher includes this route. '
            + 'For help, see: https://croct.help/sdk/nextjs/missing-middleware',
        );

        Object.setPrototypeOf(this, MissingClientIdError.prototype);
    }
}

/**
 * @internal
 */
export type RequestContext = {
    clientId: string,
    uri?: string,
    clientAgent?: string,
    referrer?: string,
    clientIp?: string,
    userToken?: string,
    previewToken?: string,
    preferredLocale?: string,
};

export async function getRequestUri(route?: RouteContext): Promise<string | null> {
    return (await getHeaders(route)).get(Header.REQUEST_URI);
}

/**
 * @internal
 */
export async function resolveRequestContext(route?: RouteContext): Promise<RequestContext> {
    return getRequestContext(await getHeaders(route), await getCookies(route));
}

/**
 * @internal
 */
export function getRequestContext(headers: HeaderReader, cookies: CookieReader): RequestContext {
    const clientId = headers.get(Header.CLIENT_ID);

    if (clientId === null) {
        throw new MissingClientIdError();
    }

    const context: RequestContext = {
        clientId: clientId,
    };

    const locale = getPreferredLocale(headers);

    if (locale !== null) {
        context.preferredLocale = locale;
    }

    const uri = headers.get(Header.REQUEST_URI);

    if (uri !== null) {
        context.uri = uri;
    }

    const userAgent = headers.get(Header.USER_AGENT);

    if (userAgent !== null) {
        context.clientAgent = userAgent;
    }

    const referrer = headers.get(Header.REFERRER);

    if (referrer !== null) {
        context.referrer = referrer;
    }

    const clientIp = headers.get(Header.CLIENT_IP);

    if (clientIp !== null) {
        context.clientIp = clientIp;
    }

    const userToken = getUserToken(headers, cookies);

    if (userToken !== null) {
        context.userToken = userToken;
    }

    const previewToken = headers.get(Header.PREVIEW_TOKEN);

    if (previewToken !== null) {
        context.previewToken = previewToken;
    }

    return context;
}

export async function resolvePreferredLocale(route?: RouteContext): Promise<string | null> {
    return getPreferredLocale(await getHeaders(route));
}

function getPreferredLocale(headers: HeaderReader): string | null {
    return headers.get(Header.PREFERRED_LOCALE)
        ?? getEnvValue(process.env.NEXT_PUBLIC_CROCT_DEFAULT_PREFERRED_LOCALE)
        ?? null;
}

/**
 * Get the user token from the headers or cookies.
 *
 * The cookie takes precedence over the header because it can be set in
 * an action or API route that happens after the middleware execution.
 *
 * @param headers The request headers.
 * @param cookies The request cookies.
 */
function getUserToken(headers: HeaderReader, cookies: CookieReader): string | null {
    const {name: cookieName} = getUserTokenCookieOptions();
    const cookie = cookies.get(cookieName);
    const cookieValue = cookie === undefined || cookie.value === '' ? null : cookie.value;
    const header = headers.get(Header.USER_TOKEN);
    const headerValue = header === null || header === '' ? null : header;

    if (cookieValue === null || headerValue === null) {
        return cookieValue ?? headerValue;
    }

    let cookieToken: Token;

    try {
        cookieToken = Token.parse(cookieValue);
    } catch {
        return headerValue;
    }

    let headerToken: Token;

    try {
        headerToken = Token.parse(headerValue);
    } catch {
        return cookieValue;
    }

    return headerToken.isNewerThan(cookieToken) ? headerValue : cookieValue;
}
