import type {NextRequest, NextFetchEvent, NextProxy} from 'next/server';
import {NextResponse} from 'next/server';
import cookie from 'cookie';
import {Token} from '@croct/sdk/token';
import {base64UrlDecode} from '@croct/sdk/base64Url';
import {ipAddress} from '@vercel/functions';
import {Header, QueryParameter} from '@/config/http';
import type {CookieOptions} from '@/config/cookie';
import {getClientIdCookieOptions, getPreviewCookieOptions, getUserTokenCookieOptions} from '@/config/cookie';
import {getAuthenticationKey, issueToken, isUserTokenAuthenticationEnabled} from './config/security';
import {getAppId} from '@/config/appId';
import type {RouterCriteria} from '@/matcher';
import {createMatcher} from '@/matcher';
import {runWithProxyContext} from '@/proxyContext';
import {isTimingEnabled, TIMING_PATH, TIMING_SCRIPT} from '@/timingScript';

const matcherRegex = /\/((?!_next\/static|_next\/image|favicon\.ico|sitemap\.xml|robots\.txt).*)/;
const isPageRoute = createMatcher([{source: matcherRegex.source}]);

const CLIENT_ID_PATTERN = /^(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[a-f0-9]{32})$/;

export const proxy = withCroct();

export type UserIdResolver = (request: NextRequest) => Promise<string | null> | string | null;
export type LocaleResolver = (request: NextRequest) => Promise<string | null> | string | null;

type ProxyMatcher = string | string[] | RouterCriteria[];

export type CroctProxyOptions = {
    next?: NextProxy,
    matcher?: ProxyMatcher,
    userIdResolver?: UserIdResolver,
    localeResolver?: LocaleResolver,
};

type CroctProxyParams =
      [NextProxy]
    | [NextProxy, ProxyMatcher]
    | [CroctProxyOptions]
    | [];

export function withCroct(): NextProxy;
export function withCroct(next: NextProxy): NextProxy;

export function withCroct(next: NextProxy, matcher: ProxyMatcher): NextProxy;
export function withCroct(props: CroctProxyOptions): NextProxy;

export function withCroct(...args: CroctProxyParams): NextProxy {
    if (args.length === 0) {
        return withCroct({});
    }

    if (typeof args[0] === 'function') {
        return withCroct({next: args[0], matcher: args[1]});
    }

    const {next, matcher: matchers = [], localeResolver, userIdResolver} = args[0];

    const matchesProxy = createMatcher((Array.isArray(matchers) ? matchers : [matchers]).flatMap(
        definition => (
            typeof definition === 'string'
                ? [{source: definition}]
                : [definition]
        ),
    ));

    return (request, event) => runWithProxyContext(null, async () => {
        const timings = isTimingEnabled();

        if (
            timings && (request.method === 'GET' || request.method === 'HEAD')
            && (request.nextUrl.pathname === TIMING_PATH || request.nextUrl.pathname === `${TIMING_PATH}/`)
        ) {
            return new Response(request.method === 'HEAD' ? null : TIMING_SCRIPT, {
                headers: {
                    'Content-Type': 'text/javascript; charset=utf-8',
                    'Cache-Control': 'public, max-age=31536000, immutable',
                    'X-Content-Type-Options': 'nosniff',
                },
            });
        }

        const handler = matchesProxy(request) ? next : undefined;

        if (!isPageRoute(request)) {
            return handler?.(request, event);
        }

        const clientIdCookie = getClientIdCookieOptions();
        const previewCookie = getPreviewCookieOptions();
        const userCookie = getUserTokenCookieOptions();

        const [userToken, locale] = await Promise.all([
            getUserToken(request, userCookie.name, userIdResolver),
            resolveLocale(request, localeResolver),
        ]);

        const headers = new Headers();
        const clientId = getClientId(request, clientIdCookie.name);

        headers.set(Header.USER_TOKEN, userToken.toString());
        headers.set(Header.REQUEST_URI, getCurrentUrl(request));
        headers.set(Header.CLIENT_ID, clientId);

        if (timings) {
            headers.set(Header.TIMING_BASE_PATH, `${request.nextUrl.basePath ?? ''}/`);
        } else {
            request.headers.delete(Header.TIMING_BASE_PATH);
        }

        if (locale !== '') {
            headers.set(Header.PREFERRED_LOCALE, locale);
        }

        const ip = ipAddress(request)
            ?? request.headers
                .get('x-forwarded-for')
                ?.split(',')[0]
                .trim()
            ?? request.headers.get('x-real-ip')
            ?? null;

        if (ip !== null) {
            headers.set(Header.CLIENT_IP, ip);
        }

        const previewToken = getPreviewToken(request, previewCookie.name);

        if (previewToken !== null && previewToken !== 'exit') {
            headers.set(Header.PREVIEW_TOKEN, previewToken);
        }

        const response = await handleRequest(handler, headers, request, event);

        if (previewToken === 'exit') {
            unsetCookie(response, previewCookie.name);
        } else if (previewToken !== null) {
            setCookie(response, previewToken, previewCookie);
        }

        setCookie(response, userToken.toString(), userCookie);
        setCookie(response, clientId, clientIdCookie);

        return response;
    });
}

function getCurrentUrl(request: NextRequest): string {
    const url = new URL(request.nextUrl.toString());

    url.searchParams.delete(QueryParameter.PREVIEW_TOKEN);

    return url.toString();
}

function getClientId(request: NextRequest, cookieName: string): string {
    const clientId = request.cookies.get(cookieName)?.value ?? null;

    if (clientId === null || !CLIENT_ID_PATTERN.test(clientId)) {
        return crypto.randomUUID();
    }

    return clientId;
}

async function getUserToken(
    request: NextRequest,
    cookieName: string,
    userIdResolver?: UserIdResolver,
): Promise<Token> {
    const userCookie = request.cookies.get(cookieName);
    let token: Token | null = null;

    if (userCookie !== undefined) {
        try {
            token = Token.parse(userCookie.value);
        } catch {
            // Ignore invalid tokens
        }
    }

    const userId = userIdResolver !== undefined ? await userIdResolver(request) : undefined;

    if (
        token === null
        || (isUserTokenAuthenticationEnabled() && !token.isSigned())
        || !token.isValidNow()
        || (userId !== undefined && (userId === null ? !token.isAnonymous() : !token.isSubject(userId)))
    ) {
        return issueToken(userId);
    }

    const tokenAppId = token.getApplicationId();

    if (tokenAppId !== null && tokenAppId !== getAppId()) {
        // Foreign-app cookie pollution: fresh everything.
        return issueToken(userId);
    }

    if (token.isSigned() && !await token.matchesKeyId(getAuthenticationKey())) {
        // Same app, signed using a different API key. Re-sign with the local key but inherit
        // jti and sub so the session continuity is preserved
        return issueToken(userId ?? token.getSubject(), token.getTokenId() ?? undefined);
    }

    return token;
}

function getPreviewToken(request: NextRequest, cookieName: string): string | null {
    const {searchParams} = request.nextUrl;
    const previewToken = searchParams.get(QueryParameter.PREVIEW_TOKEN)
        ?? request.cookies.get(cookieName)?.value;

    if (previewToken === undefined) {
        return null;
    }

    if (isPreviewTokenValid(previewToken)) {
        return previewToken;
    }

    return 'exit';
}

function isPreviewTokenValid(token: unknown): token is string {
    if (typeof token !== 'string' || token === 'exit') {
        return false;
    }

    const now = Math.floor(Date.now() / 1000);

    try {
        const payload = JSON.parse(base64UrlDecode(token.split('.')[1]).toString());

        return Number.isInteger(payload.exp) && payload.exp > now;
    } catch {
        return false;
    }
}

function unsetCookie(response: Response, name: string): void {
    response.headers.append('Set-Cookie', cookie.serialize(name, '', {
        maxAge: 0,
        httpOnly: true,
        secure: true,
    }));
}

function setCookie(response: Response, value: string, options: CookieOptions): void {
    const {name, ...rest} = options;

    response.headers.append('Set-Cookie', cookie.serialize(name, value, rest));
}

async function resolveLocale(request: NextRequest, resolver?: LocaleResolver): Promise<string> {
    const locale = resolver !== undefined ? ((await resolver(request)) ?? '') : '';

    if (locale !== '') {
        return locale;
    }

    return request.nextUrl.locale;
}

async function handleRequest(
    next: NextProxy | undefined,
    headers: Headers,
    request: NextRequest,
    event: NextFetchEvent,
): Promise<Response> {
    headers.forEach((value, name) => {
        request.headers.set(name, value);
    });

    if (next === undefined) {
        return NextResponse.next({
            request: {
                headers: new Headers(request.headers),
            },
        });
    }

    return runWithProxyContext(
        request.headers,
        async () => (
            await next(request, event) ?? NextResponse.next({
                request: {
                    headers: new Headers(request.headers),
                },
            })
        ),
    );
}
