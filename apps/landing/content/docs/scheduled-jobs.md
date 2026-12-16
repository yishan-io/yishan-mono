---
title: Scheduled jobs
description: Run an agent prompt on a schedule, such as a nightly review or a weekly summary, and read every run.
order: 7
---

A scheduled job runs an agent prompt on a schedule: a review every night, a health check every hour, a summary every Friday. Jobs run on your machine, through the Yishan daemon.

## Create a job

Open **Scheduled Jobs** in the left sidebar and choose **New**. A job has:

| Field | Notes |
|---|---|
| Name | Up to 120 characters |
| Project | The job runs in this project. It can't be changed later |
| Runbook | The prompt the agent reads on every run, up to 4,096 characters |
| Agent | **Yishan agent** (the default) or **Claude Code**, if it is installed |
| Model | The default model or a specific one. If the model is not available, the default is used |
| Timeout (minutes) | 5 by default, up to 1,440 |
| Schedule | A preset or a cron expression, and a timezone (UTC by default) |

You can also ask the Yishan agent to set up, change, pause, run or delete jobs. Jobs it creates use the Yishan agent and your machine's timezone.

## Schedules

**Quick schedule** offers **Hourly**, **Daily**, **Weekday**, **Weekly** and **Custom**. Custom takes a five-field cron expression: minute, hour, day of month, month, day of week.

```
0 9 * * MON-FRI     9:00 every weekday
30 18 * * FRI       18:30 every Friday
0 */2 * * *         every two hours
```

If you set both a day of month and a day of week, both must match.

## Where a job runs

A job runs in the project's **primary workspace**, your own checkout, not in a new worktree. Keep that in mind for prompts that change files.

- A **Yishan agent** job runs a normal agent session. It can't ask you questions, because nobody is there to answer.
- A **Claude Code** job runs `claude -p` with **all permission prompts skipped** (`--permission-mode bypassPermissions`). Use it only for prompts you trust.

Scheduled runs are not used for [memory](/docs/memory) extraction.

## When jobs run

Jobs run only while the daemon runs. The daemon keeps running after you close the app, unless you stop it in the quit dialog.

- A run that was missed, for example while your machine was asleep, is **skipped**, not caught up.
- If the previous run of a job is still going, the next one is skipped.
- A run that was cut off because the daemon stopped is marked as failed.

**Run now** runs a job at once, even when it is paused. **Pause** and **Resume** stop and restart its schedule.

## Read the runs

Open a job to see its **Run History**: the latest 20 runs.

- For the Yishan agent, a run opens its full chat transcript. Transcripts are kept in `~/.yishan/agent/sessions/`, apart from your normal chats.
- For Claude Code, a run shows its output, and **Continue in terminal** reopens the session with `claude --resume`.
