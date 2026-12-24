# firescale for teammates

Your team's repo uses firescale. This page is all you need. You do not have to set anything up in the repo: someone on your team did that.

firescale gives everyone one command that means "my work is done". It runs the linter, the type checker and the tests, and it tells you which failures are yours.

## 1. Install

You need git and [Node.js](https://nodejs.org) 22.18 or newer, also for a Python project. There is nothing else to install: `npx` downloads firescale the first time.

Run every command below in the top folder of the repo.

- **Write `npx firescale`, never `npx fscale`.** `fscale` on npm is another package. When a message says "run `fscale doctor`", type `npx firescale@latest doctor`.
- **Windows:** if PowerShell says "running scripts is disabled on this system", type `npx.cmd` in place of `npx`, or use Command Prompt.

## 2. Is my computer ready?

```
npx firescale@latest doctor
```

Each `PROBLEM` has a line that starts with `next:`. Do what it says, then run doctor again. Stop when there is no `PROBLEM` left. A `warning` can often wait.

- **Python:** make the `.venv` that doctor asks for before you install packages.
- **Database:** if `docker compose up` cannot connect, start Docker Desktop first.

## 3. Is my work done?

Work on a branch, not on `main`. Before you push, run:

```
npx firescale@latest verify --affected
```

`--affected` runs only the parts of the repo that your change can reach. Leave it out to run everything. Read the first line of the output:

| It says        | It means                                     | What to do                                                            |
| -------------- | -------------------------------------------- | --------------------------------------------------------------------- |
| `OK`           | Nothing you changed broke a check.           | Push.                                                                 |
| `PARTIAL`      | Nothing failed, but some steps did not run.  | Look at the `skipped` lines. If the tests are skipped, tell the team. |
| `FAILED`       | A check failed, and it counts against you.   | Fix it. The output names the test and the command to run again.       |
| `SETUP NEEDED` | Your computer is not ready. Your code is OK. | Run doctor. Do not change code for it.                                |

## 4. new, pre-existing, flaky

When something fails, firescale also tries it on the code from before your change. Then it puts a label on the failure:

| Label          | It means                               | Does it stop you?                                              |
| -------------- | -------------------------------------- | -------------------------------------------------------------- |
| `new`          | It worked before your change.          | Yes. Fix it.                                                   |
| `pre-existing` | It was already broken before you came. | No. Tell the team, and fix it in another pull request.         |
| `flaky`        | It failed, then passed on a second go. | No. Tell the team: a test that is right only sometimes is bad. |

A failure with no label stops you too. firescale could not compare it, and a note in the output says why.

## 5. "Tamper guard" findings

A test can pass because the code is right, or because someone made the test easier. The tamper guard points at the second kind. For example:

```
test skipped: backend/tests/test_api.py:13: test_health
```

**It does not say you cheated.** It asks a person to look. Many findings are honest: the feature changed, so the test had to change.

1. Open the file and line it names.
2. If you did not mean to do that, undo it. This happens a lot with code from an AI tool: check what it did to the tests.
3. If you did mean it, say why in the pull request, in one sentence.
4. When you review a teammate's pull request, read the findings before you approve.

A finding does not make `verify` fail, unless your team has turned that on. The guard misses things too, so no finding does not mean the tests are good.

## 6. If you use Claude Code, Codex or Cursor

The repo may have a "stop hook". When the agent wants to stop, firescale runs `verify`. If there is a `new` failure, the agent has to go on working. After three times in a row it may stop anyway, so read its last message.

If the agent says a test is wrong, do not let it edit the test. Read the test yourself first.

## Stuck?

Send your team the full output of these two commands. doctor does not print your passwords, but read through the output of verify first: it shows what your tests print.

```
npx firescale@latest doctor
npx firescale@latest verify --affected
```
