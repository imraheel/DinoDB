# 0002. Parse query bar input without running it

- **Status:** Accepted
- **Date:** 2026-12-26 (records the design in place since 0.2.0-beta.1)

## Context

The query bar accepts shell-style queries such as `db.getCollection('users').find({ _id: ObjectId('…') })`. These look like JavaScript, and running them as JavaScript means that pasted text can execute code inside the app. It also needs `'unsafe-eval'` in the Content Security Policy.

## Decision

Parse queries with DinoDB's own parser (`shell-query.ts` and `shell-literal.ts` in `src/renderer/src/lib/`). It understands a fixed list of methods, literals, and MongoDB types, and rejects everything else. Scripts that need real JavaScript run in a separate Mongosh tab.

## Consequences

- Text in the query bar can't run code, and the Content Security Policy doesn't allow `eval`.
- Variables, functions, and loops don't work in the query bar.
- Each new method or type has to be added to the parser, with tests.
