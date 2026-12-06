# Third-party notices

[Histae's source-access terms](LICENSE.md) apply to original Histae materials. The dashboard's dependencies and
container images retain their own licenses and notices.

[THIRD_PARTY_LICENSES.json](THIRD_PARTY_LICENSES.json) records declared npm licenses reviewed on 23 October
2026. It is a historical snapshot that includes build, test and optional platform dependencies. Use
[pnpm-lock.yaml](pnpm-lock.yaml) to identify the versions resolved for the current checkout. The snapshot does
not inventory the contents of the browser bundle or the runtime image.

The lockfile resolves `caniuse-lite` under CC-BY-4.0, as recorded for the resolved version in the snapshot.
Preserve applicable attribution if its data is redistributed. When preparing artifacts for distribution, check
the JavaScript output and the Caddy runtime image separately and retain the notices required by the components
actually included.
