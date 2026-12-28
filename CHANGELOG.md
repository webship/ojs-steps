# Changelog

## 2.0.1 (2026-12-28)

- Smart waits from webship-js in place of waitForTimeout and a deadline loop (#4).
- Needs webship-js ^2.0.25.

## 2.0.0 (2026-12-19)

- First release: step definitions for journals made with Open Journal Systems 3.5: the session, roles and access, the
  public journal (current issue, archives, an issue, an article's page, search), registration refusals, the submission
  wizard (start, details, upload, submit), the editorial workflow (lists, stage, decisions, reviewers), the reviewer's
  side (request, review) and the mail catcher. Proven on release 3.5.0-7 with the made-up journal of `site/`, on
  Node.js 24 and 26.
