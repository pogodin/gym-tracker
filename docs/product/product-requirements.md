# Gym app: product requirements and ideas

Status: **living document**. Ideas and requirements are collected here as they come up; nothing is final until approved at the Factory approval gate.
Last updated: 2026-12-20.
Related: [decision 0001: pilot product](https://github.com/pogodin/dim-forge/blob/main/docs/decisions/0001-pilot-product-gym-app.md), [project charter](https://github.com/pogodin/dim-forge/blob/main/docs/charter/project-charter.md)

## 1. Vision

A mobile app for people who train in the gym. It records what you did in each workout, and its interface **adapts to each user**: you can tell the built-in AI assistant how you want the app to look and work, and it changes.

Example requests to the assistant:
- "Move this button to the right."
- "Make this button round."
- "Remove this feature, I don't use it."
- "Add a timer here that I can start and stop."

## 2. Target users

People who work out in the gym and want to track their progress. (To refine: beginners vs experienced lifters, personal trainers, etc.)

## 3. Core feature: workout logging

For each workout the user records:

| Data | Notes |
|------|-------|
| Date | When the workout happened |
| Exercise / machine | Which machine or exercise |
| Weight | Weight lifted |
| Repetitions | Reps per set |
| Sets | Number of sets |
| Duration | Minutes (per exercise or per workout, to clarify) |

Expected basics (assumed, to confirm): view workout history by day, see progress for an exercise over time, edit and delete entries.

## 4. Key differentiator: AI-adaptable interface

The user changes the app's interface by talking (or typing) to an AI assistant inside the app.

Kinds of changes mentioned so far:
- **Layout:** move elements (e.g. a button further right).
- **Style:** change the look of elements (e.g. make a button round).
- **Remove features** the user does not need.
- **Add features** from a set of building blocks (e.g. a start/stop timer).

This is the most uncertain part of the product and the main candidate for the **creative experiments** stage. Possible approaches to compare in experiments:
- A **configurable UI** described by a settings file (layout, styles, enabled widgets); the AI edits that config, the app renders it. Safe and testable, but limited to predefined building blocks.
- **AI-generated components** at runtime. Much more flexible, but harder to make safe, stable and testable, and app stores may restrict it.
- A **hybrid**: a library of building blocks (timer, counter, chart, notes) that the AI can add, arrange and style.

## 5. Existing groundwork

The developer's existing app: https://github.com/pogodin/gym-tracker (React + TypeScript + Capacitor, local SQLite). It already covers most of workout logging (templates, sessions, sets, history, JSON export). Full review: [existing-code-review.md](existing-code-review.md).

## 6. Open questions

1. ~~**Existing code.**~~ Reviewed 2026-12-20, see [existing-code-review.md](existing-code-review.md).
2. ~~**Platforms.**~~ Both iOS and Android, one identical app. Stack: React + TypeScript + Capacitor, see [decision 0002](https://github.com/pogodin/dim-forge/blob/main/docs/decisions/0002-mobile-stack-proposed.md).
3. **Scope of personalisation:** does each user get their own layout, or can people share layouts?
4. **Limits:** which changes should the AI *not* be allowed to make (e.g. deleting workout history)? Can users undo a change?
5. **Voice:** should the assistant be voice-first, given people are mid-workout with busy hands?
6. **Accounts and data:** sign-in, cloud sync, or local-only at first?
7. **Exercise library:** predefined list of machines/exercises, user-created, or both?
8. **Business model:** free, subscription, paid features? (Affects AI cost per user.)
9. **MVP:** what is the smallest version worth putting in front of real gym users?

## 7. Idea backlog

Unsorted ideas to consider later. Add freely.

- _(empty)_
