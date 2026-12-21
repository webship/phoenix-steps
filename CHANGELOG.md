# Changelog

All notable changes on the `2.0.x` branch of `@webship-js/phoenix-steps`, newest first.
The format follows [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/), and the project uses
[Semantic Versioning](https://semver.org/).

## [2.0.2] - 2026-12-21

### Changed

- The steps follow the steps standard: webship-js `^2.0.22` and its helpers (`waitBudget`, `eventually`,
  `pollPage`, `clickLocator`, `fillLocator`, `typeLocator`, `ifShown`, `resolveUser`, `readRows`); every wait
  length comes from `worldParameters.timeouts`, no step has a length of its own, and every failure names the page
  ([#9](https://github.com/webship/phoenix-steps/issues/9)).
- "When I send the form with … and an expired security token" changes the token in the request the browser
  sends, not in the page; "When I change the field … to …" types key by key (#9).
- The must-fail check also requires `Page:` and no call log; six more must-fail scenarios (#9).
- The build caps the web and database containers at 1 GB each, and the counts CI compares list the products too
  (#9).

## [2.0.1] - 2026-12-18

### Changed

- The README: a Links block under the title and one Install section (#7).

## [2.0.0] - 2026-12-16

### Added

- feat: [#1](https://github.com/webship/phoenix-steps/issues/1) Add step definitions for apps built with Phoenix ([#2](https://github.com/webship/phoenix-steps/pull/2))

### Fixed

- docs: [#3](https://github.com/webship/phoenix-steps/issues/3) Take the mail catcher's address from the app's address in the README ([#4](https://github.com/webship/phoenix-steps/pull/4))

[2.0.2]: https://github.com/webship/phoenix-steps/releases/tag/v2.0.2
[2.0.1]: https://github.com/webship/phoenix-steps/releases/tag/v2.0.1
[2.0.0]: https://github.com/webship/phoenix-steps/releases/tag/v2.0.0
