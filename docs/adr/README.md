# Architecture Decision Records (ADRs)

Short records of significant technical decisions in DinoDB, their context, and their consequences.

| ADR                                                  | Title                                              | Status   |
| ---------------------------------------------------- | -------------------------------------------------- | -------- |
| [0001](./0001-electron-with-utility-processes.md)    | Electron with separate processes for database work | Accepted |
| [0002](./0002-parse-queries-without-running-them.md) | Parse query bar input without running it           | Accepted |
| [0003](./0003-stay-on-electron-43-for-macos-12.md)   | Stay on Electron 43 to support macOS 12            | Accepted |

## Adding an ADR

1. Copy the template into `NNNN-short-title.md` with the next number.
2. Fill in every section.
3. Add a row to the table above.

```markdown
# NNNN. Short title

- **Status:** Proposed | Accepted | Superseded by XXXX
- **Date:** YYYY-MM-DD

## Context

What problem or constraint prompted this decision?

## Decision

What did we choose to do?

## Consequences

What are the benefits, trade-offs, and follow-up work?
```
