# 0003. Stay on Electron 43 to support macOS 12

- **Status:** Accepted
- **Date:** 2026-12-26

## Context

DinoDB supports macOS 12 and later. Electron 43 is the last major version that runs on macOS 12: the app bundles for Electron 44 and 45 declare macOS 13 as their minimum.

## Decision

Stay on Electron 43 and take its patch and minor updates. Don't merge updates to Electron 44 or later while macOS 12 is supported.

The macOS builds also bundle Mongosh 2.5.10 instead of the newer version used on Windows, for the same reason.

## Consequences

- People on macOS 12 can keep using DinoDB.
- Electron supports only its latest major versions, so 43 will stop getting security fixes. Before that happens, choose between dropping macOS 12 and shipping without those fixes, and record the choice in a new ADR.
