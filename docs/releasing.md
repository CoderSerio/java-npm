# Publishing a prerelease

Maintainers publish `java-npm-cli` manually. The package installs the `jpm` command. For beta releases, use `--tag beta` and leave the `alpha` tag unchanged. Update `latest` when the release is approved for default installation. Record the registry's actual tags before and after publishing.

## Publish with the Release workflow

After the release changes are merged (see below), a maintainer runs **Actions → Release → Run workflow** on `main`, or `gh workflow run release.yml --ref main -f title="<short title>"`. The workflow publishes the version in `package.json`, and does the following:

1. Stops if `docs/releases/<version>.md` is missing, the `v<version>` tag exists, or the version is already on npm.
2. Runs `npm ci` and `npm run check`, packs the archive, checks its file list, and installs it to run `jpm --version` and `jpm --help`.
3. Builds the Homebrew bundle from the same archive and lockfile.
4. Publishes the archive with `--tag beta` and npm provenance, using the `NPM_TOKEN` secret. With the `latest` input left on, it also moves `latest`.
5. Installs the published version from the registry, and prints its integrity and dist-tags.
6. Creates the `v<version>` GitHub pre-release with both archives, using the release notes. The SHA-256 values are in the run summary.

Afterwards, update `Formula/jpm.rb` in `CoderSerio/homebrew-tap` with the bundle URL and SHA-256, and verify `brew install`. The manual steps below remain the reference, and the fallback if the workflow cannot publish.

## Prepare the release

1. Agree on the exact version and release scope. Update `package.json`, the lockfile, changelog, and release notes together.
2. Review and merge the release changes into `main`. Confirm required checks pass for the commit being released. Work from a clean checkout of that commit.
3. Check version notices in both READMEs, both languages of the CLI and configuration guides, the website and llms.txt against the actual installable package. Prepare the publication text before packing; announce availability only after registry verification.
4. Verify that the public source and license are ready to accompany a public package. Review the files list for private data and unintended files.

```sh
git switch main
git pull --ff-only
git status --short
node --version
npm ci
npm run check
```

Stop if the tree is dirty or checks fail. Use the Node version pinned in the repository. Read [VALIDATION.md](../VALIDATION.md) for the most recent evidence and its limits; do not copy an older smoke result into a new release as a fresh test.

## Inspect and install the actual archive

Use a new temporary directory. After `npm run check` has built the package:

```sh
release_dir=$(mktemp -d)
archive=$(npm pack --ignore-scripts --pack-destination "$release_dir" --silent)
tar -tzf "$release_dir/$archive"
npm install --prefix "$release_dir/install" --omit=dev --ignore-scripts "$release_dir/$archive"
"$release_dir/install/node_modules/.bin/jpm" --version
"$release_dir/install/node_modules/.bin/jpm" --help
shasum -a 256 "$release_dir/$archive"
```

The archive must include compiled `dist/`, executable wrappers, the MIT license, README files, and their documentation/assets. It must exclude tests, TypeScript sources, the compiler, local caches, credentials, and other archives. Users must not need a TypeScript compiler or an install hook.

Use the installed CLI to create a disposable project, resolve dependencies, run `doctor`, build, and exercise the dev/reload/stop loop. Record the actual OS, Node/JDK/Maven/Boot versions, results, and any skipped checks. Cached dependency resolution does not prove a cold or offline installation works.

If anything in the package changes after inspection, rebuild, repack, and verify the new archive. Keep the exact verified artifact for publication.

## Publish through the Homebrew tap

Homebrew can ship independently of the npm registry. Use the verified package archive from the previous step and the lockfile from the same clean release commit. Build a separate tarball with its production dependencies so installing jpm only needs Homebrew and its Node runtime.

```sh
version=$(node -p 'require("./package.json").version')
bundle="$release_dir/jpm-$version"
mkdir "$bundle"
tar -xzf "$release_dir/$archive" --strip-components=1 -C "$bundle"
cp package-lock.json "$bundle/"
npm ci --prefix "$bundle" --omit=dev --ignore-scripts --no-audit --no-fund
tar -czf "$release_dir/jpm-$version-homebrew.tar.gz" -C "$release_dir" "jpm-$version"
shasum -a 256 "$release_dir/jpm-$version-homebrew.tar.gz"
```

Test the bundled CLI and confirm its dependencies are portable to the supported platforms. Attach that exact archive to the GitHub prerelease for the verified commit. Set the URL, version and SHA-256 in `Formula/jpm.rb` in `CoderSerio/homebrew-tap`. Verify `brew install coderserio/tap/jpm` and `brew test coderserio/tap/jpm` against the published archive. Build npm and Homebrew artifacts for the same version from the same source tag.

## Authenticate and publish to npm

The maintainer signs in locally with npm. Do not paste tokens, passwords, or one-time codes into issues, PRs, or chat logs.

```sh
npm login --registry=https://registry.npmjs.org/
npm whoami --registry=https://registry.npmjs.org/
npm view java-npm-cli dist-tags --json --registry=https://registry.npmjs.org/
```

Check the exact candidate version with `npm view java-npm-cli@<version> version`. For a first publication, an explicit registry 404 means the package/version was not found at that moment; authentication, permission, or network errors are not proof that a name is available. Never overwrite or reuse a published version.

Once publication is authorized, publish the exact archive that was inspected above:

```sh
npm publish "$release_dir/$archive" --tag beta --access public --registry=https://registry.npmjs.org/
```

Do not depend on package lifecycle hooks to validate an already-built tarball. Run the checks explicitly before publishing it. Complete any npm authentication prompt in the maintainer's own terminal/browser.

## Verify distribution and document the result

```sh
version=$(node -p 'require("./package.json").version')
npm view "java-npm-cli@$version" version dist.integrity dist.tarball --json --registry=https://registry.npmjs.org/
npm view java-npm-cli dist-tags --json --registry=https://registry.npmjs.org/
verify_dir=$(mktemp -d)
npm install --prefix "$verify_dir" --cache "$verify_dir/cache" --omit=dev --ignore-scripts "java-npm-cli@$version" --registry=https://registry.npmjs.org/
"$verify_dir/node_modules/.bin/jpm" --version
"$verify_dir/node_modules/.bin/jpm" --help
```

Verify that `beta` points to the published version and `alpha` has not moved. Check that `latest` changed only if requested. Record any unexpected tag change alongside the registry integrity and tested source commit. Verify the CLI from the new registry installation.

With maintainer authorization, tag the released source commit as `v<version>` and publish a GitHub release marked **pre-release**, using the reviewed notes. Do not move an existing release tag. Update the changelog/status and then use the [launch kit](launch/README.md).

## If publication fails

Inspect registry state before retrying: an interrupted client can still have published successfully. If the version exists, verify it rather than republishing. A broken published release normally needs a new prerelease version and a clear migration note. Do not silently replace artifacts, rewrite tags, or unpublish as a routine retry.
