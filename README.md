<p align="center">
  <a href="https://croct.com" target="_blank">
    <picture>
        <source media="(min-width: 769px) and (prefers-color-scheme: light)" srcset="https://github.com/croct-tech/plug-js/blob/master/.github/assets/header-light.svg">
        <source media="(min-width: 769px) and (prefers-color-scheme: dark)" srcset="https://github.com/croct-tech/plug-js/blob/master/.github/assets/header-dark.svg">
        <source media="(max-width: 768px) and (prefers-color-scheme: dark)" srcset="https://github.com/croct-tech/plug-js/blob/master/.github/assets/header-dark-mobile.svg">
        <source media="(max-width: 768px) and (prefers-color-scheme: light)" srcset="https://github.com/croct-tech/plug-js/blob/master/.github/assets/header-light-mobile.svg">
        <img src="https://github.com/croct-tech/plug-js/blob/master/.github/assets/header-light-mobile.svg" alt="Croct Next.js SDK" title="Croct Next.js SDK" width="100%">
    </picture>
  </a>
  <br/>
  <strong>Croct Next.js SDK</strong><br/>
  Bring dynamic, personalized content natively into your applications.
</p>
<div align="center">
    <strong>📘 <a href="https://docs.croct.com/reference/sdk/nextjs/installation">Quick start &rarr;</a></strong>
</div>
<br/>
<p align="center">
    <a href="https://www.npmjs.com/package/@croct/plug-next"><img alt="Version" src="https://img.shields.io/npm/v/@croct/plug-next"/></a>
</p>

## Introduction

Croct is a headless CMS that helps you manage content, run AB tests, and personalize experiences without the hassle of complex integrations.

## Installation

Run this command to install the SDK:

```sh
npm install @croct/plug-next
```
See our [quick start guide](https://docs.croct.com/reference/sdk/nextjs/installation) for more details.

## Server timings

With the App Router and React 19, Croct reports request-time `evaluate` and `fetchContent` calls from Server Components by default. Set `CROCT_SERVER_TIMING=false` on the server to disable timing, including build logs.

The browser appends entries to `window.croctTimings` during streaming and client-side navigations. When Next.js prefetches a page, its timings can arrive before the visitor clicks the link. The array starts with the first entry and lasts for the document's lifetime.

```json
[
  {"type": "fetch", "slot": "home-banner@2", "elapsedMs": 123.4},
  {"type": "evaluate", "elapsedMs": 42.1}
]
```

Slot IDs and durations are visible to scripts on the page. Queries, results and visitor identifiers are excluded.

Croct's proxy serves a small, cacheable script at `/_croct/timings/:hash` under the application's base path. Each call uses [React's `preinit`](https://react.dev/reference/react-dom/preinit) to run that script with the timing in the URL fragment. The fragment stays in the browser. The script checks for duplicates and removes its own tag.

If you restrict your Next.js proxy or middleware matcher, include `/_croct/timings/:hash`. Your Content Security Policy must allow the script. Croct forwards the [Next.js `x-nonce` request header](https://nextjs.org/docs/app/guides/content-security-policy) when present.

Build-time calls and `fetchContent` with `static: true` log timings on the server, including static fetches on dynamic pages. Pages Router and Route Handlers don't send timings to the browser.

## Documentation

Visit our [official documentation](https://docs.croct.com/reference/sdk/nextjs/installation).

## Support

Join our official [Slack channel](https://croct.link/community) to get help from the Croct team and other developers.

## Contribution

Contributions are always welcome!

- Report any bugs or issues on the [issue tracker](https://github.com/croct-tech/plug-next/issues).
- For major changes, please [open an issue](https://github.com/croct-tech/plug-next/issues) first to discuss what you would like to change.
- Please make sure to update tests as appropriate. Run tests with `npm test`.

## License

This library is licensed under the [MIT license](LICENSE).
