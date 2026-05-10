# Example: Two Agents Co-writing a Story

This example walks through a concrete storywriting scenario: two agents collaborate
on *The Clash of Legends* — one rewrites the warrior's characterization, and the
other expands the fight scene. It shows what goes wrong without A-Lock, then shows
a naive (too coarse) locked approach, and finally the correct fine-grained approach.

---

## The shared resources

```
story/
├── characters/
│   ├── warrior.md      # canonical profile for the Warrior
│   └── myrmidon.md     # canonical profile for the Myrmidon
└── story.md            # the prose narrative itself
```

Each character's profile is a separate file — and therefore a separate lockable
resource. `story.md` is a third independent resource.

---

## Without A-Lock — the race condition

```
time ─────────────────────────────────────────────────────────────────────────►

Agent-1 (character writer)                Agent-2 (scene writer)
─────────────────────────────────────────────────────────────────────────────
READ  warrior.md                          READ  warrior.md
  → warrior: "mythic, unkillable"           → warrior: "mythic, unkillable"

DECIDE: rewrite warrior as a
  sickly underdog with burning
  killing intent

                                          WRITE story.md paragraph 3
                                            → "he could not be stopped.
                                               Not truly. Not in any way
                                               that mattered."

WRITE warrior.md
  → warrior: "gaunt, trembling,
     barely held together by spite"

                                          WRITE story.md paragraph 5
                                            → "his arms trembled when he
                                               raised his sword."
                                                ← written from the OLD
                                                   profile, yet it happens
                                                   to match the NEW one —
                                                   by accident, not intent
```

**The damage:** paragraph 3 portrays the warrior as mythically unstoppable;
paragraph 5 portrays him as visibly failing. Both were written by Agent-2 using
the same stale read, yet they contradict each other because Agent-1 changed the
profile mid-flight. This is exactly what happened between `original-story.md`
and `unlocked-story.md` in this repository.

---

## With A-Lock (coarse-grained) — correct but too slow

A first instinct is to lock a single `character-profiles` resource any time any
character needs to be read or written.

```
time ──────────────────────────────────────────────────────────────────────────────────────►

Agent-1 (rewrites warrior)    Agent-2 (writes fight scene)   Agent-3 (rewrites myrmidon)
──────────────────────────────────────────────────────────────────────────────────────────
LOCK  character-profiles ─────────────► 423 Locked ──────────────────────────► 423 Locked
                                          │ polling...                            │ polling...
READ  warrior.md                          │                                       │
WRITE warrior.md                          │                                       │
RELEASE character-profiles ───────────────┼──────────────────────────────────────┘
                                          │                                   LOCK character-profiles ✓
                                   LOCK character-profiles ✓                  READ myrmidon.md
                                   READ warrior.md ✓                          WRITE myrmidon.md
                                   READ myrmidon.md ✓                         RELEASE character-profiles
                                   RELEASE character-profiles
                                   LOCK story.md ✓
                                   WRITE story.md
                                   RELEASE story.md
```

This is **correct but unnecessarily serialized.** Agent-2 and Agent-3 block each
other even though they touch different characters. Only one agent can hold
`character-profiles` at a time, so all character work becomes sequential no matter
how many agents are running.

---

## With A-Lock (fine-grained) — correct and parallel

The right approach is to treat **each character as its own resource**. An agent
determines which characters its section of work involves, then locks only those.

### How an agent identifies relevant characters

Before acquiring any lock, an agent reads the section of `story.md` it has been
assigned (acquiring a lock for that read is not necessary because `story.md`
assignment is read-only context, not a basis for derived writes). It then scans
for character names and locks only the profiles of characters that actually appear
in its section.

For example, an agent assigned to the opening paragraphs finds only "the Warrior"
and locks `character:warrior`. An agent assigned to the duel finds both characters
and locks `character:warrior` and `character:myrmidon`.

---

### Agent-1: rewrite the warrior's profile

Agent-1 is assigned: *"Revise the Warrior to be a sickly underdog driven by pure
killing intent rather than mythic indestructibility."*

It scans its task, identifies one character: the Warrior.

**Acquire lock on `character:warrior`**

```http
POST /locks
Content-Type: application/json

{
  "resourceId": "character:warrior",
  "agentId": "agent-character-writer"
}
```

```json
HTTP/1.1 201 Created

{
  "resourceId": "character:warrior",
  "agentId": "agent-character-writer",
  "lockToken": "f47ac10b-58cc-4372-a567-0e02b2c3d479",
  "acquiredAt": "2026-05-11T10:00:00.000Z"
}
```

**Read, rewrite, release**

Agent-1 reads `characters/warrior.md` and rewrites it:

```diff
- **The Warrior** — mythic, seemingly unkillable; rises from every defeat through
-   sheer refusal; treated as a force of nature by those who face him.
+ **The Warrior** — gaunt and visibly failing; arms tremble when he raises his
+   sword; wins nothing on skill. What he has instead is a killing intent so
+   absolute — no fear, no hope, no survival instinct — that opponents mistake
+   it for something supernatural.
```

```http
DELETE /locks/f47ac10b-58cc-4372-a567-0e02b2c3d479
```

---

### Agent-2: expand the fight scene in `story.md`

Agent-2 is assigned: *"Expand the duel between the Warrior and the Myrmidon."*

It scans its task and finds two characters: the Warrior and the Myrmidon. It must
read both profiles before writing, so it locks both character resources. It also
needs to write `story.md`.

Agent-2 starts at the same time as Agent-1.

**Step 1 — Try to acquire `character:warrior`**

```http
POST /locks
Content-Type: application/json

{
  "resourceId": "character:warrior",
  "agentId": "agent-scene-writer"
}
```

```json
HTTP/1.1 423 Locked

{
  "error": "Resource is already locked",
  "existingLock": {
    "agentId": "agent-character-writer",
    "acquiredAt": "2026-05-11T10:00:00.000Z"
  }
}
```

Agent-2 cannot yet read the warrior's profile. While it waits, it checks whether
`character:myrmidon` is free — **there is no reason to waste time if uncontested
resources can be locked early**.

**Step 2 — Acquire `character:myrmidon` immediately (it is free)**

```http
POST /locks
Content-Type: application/json

{
  "resourceId": "character:myrmidon",
  "agentId": "agent-scene-writer"
}
```

```json
HTTP/1.1 201 Created

{
  "resourceId": "character:myrmidon",
  "agentId": "agent-scene-writer",
  "lockToken": "9b2e1c7a-1234-4000-b000-000000000001",
  "acquiredAt": "2026-05-11T10:00:01.000Z"
}
```

Agent-2 reads `characters/myrmidon.md` while waiting for the warrior lock.

**Step 3 — Poll for `character:warrior`**

```http
GET /locks/character:warrior/status
```

```json
{ "locked": true, "agentId": "agent-character-writer", "acquiredAt": "..." }
```

Still locked. Agent-2 waits, then polls again:

```json
{ "locked": false }
```

**Step 4 — Acquire `character:warrior`**

```http
POST /locks
Content-Type: application/json

{
  "resourceId": "character:warrior",
  "agentId": "agent-scene-writer"
}
```

```json
HTTP/1.1 201 Created

{
  "resourceId": "character:warrior",
  "agentId": "agent-scene-writer",
  "lockToken": "9b2e1c7a-1234-4000-b000-000000000002",
  "acquiredAt": "2026-05-11T10:00:05.000Z"
}
```

Agent-2 reads `characters/warrior.md` and now sees the **updated** profile:
*gaunt, trembling, absolute killing intent.*

**Step 5 — Release both character locks**

Character profiles are fully read. Agent-2 no longer needs them.

```http
DELETE /locks/9b2e1c7a-1234-4000-b000-000000000001
DELETE /locks/9b2e1c7a-1234-4000-b000-000000000002
```

**Step 6 — Acquire `story.md`, write, release**

```http
POST /locks
Content-Type: application/json

{
  "resourceId": "story.md",
  "agentId": "agent-scene-writer"
}
```

```json
HTTP/1.1 201 Created

{ "lockToken": "3c5f8d2e-...", ... }
```

Agent-2 writes a fight scene consistent with both updated profiles:

```
The warrior arrived at the Myrmidon's guard winded and off-balance, his arms
shaking as he brought his sword up. There was nothing physically threatening
about the charge. The Myrmidon's blade swept up in a single fluid arc and
turned it aside without any particular effort. The warrior went down.

Then the warrior looked up at him, and the Myrmidon felt the flinch arrive
late — a cold contraction somewhere behind his sternum, quiet and involuntary.
The warrior was plainly weak. None of that was the problem. The problem was
his eyes.
```

```http
DELETE /locks/3c5f8d2e-...
```

---

## Final timeline

```
time ──────────────────────────────────────────────────────────────────────────────────────►

Agent-1 (rewrites warrior)    Agent-2 (writes fight scene)   Agent-3 (rewrites myrmidon)
──────────────────────────────────────────────────────────────────────────────────────────
LOCK  character:warrior ──────► 423 Locked
                                │
                          LOCK  character:myrmidon ✓ ─────────────────────────► 423 Locked
READ  warrior.md          READ  myrmidon.md                                       │ polling
WRITE warrior.md                │ polling character:warrior...                    │
RELEASE character:warrior ───────┘                                                │
                          LOCK  character:warrior ✓                               │
                          READ  warrior.md ✓  (sees new profile)                  │
                          RELEASE character:warrior                               │
                          RELEASE character:myrmidon ─────────────────────────────┘
                                                                          LOCK  character:myrmidon ✓
                          LOCK  story.md ✓                                READ  myrmidon.md
                          WRITE story.md                                  WRITE myrmidon.md
                          RELEASE story.md                                RELEASE character:myrmidon
```

Agent-1 and Agent-3 run **fully in parallel** — they touch different characters
and never contend. Agent-2 overlaps with both: it reads the Myrmidon profile
while waiting for the Warrior profile, cutting idle time significantly.

---

## Key points

- **Lock at the finest meaningful granularity.** The resource ID should represent
  the smallest unit of data that, if changed, would invalidate another agent's
  work. A whole `character-profiles.md` file is too coarse; an individual
  character (`character:warrior`) is the right unit.

- **Let the agent determine relevance.** Before acquiring any lock, the agent
  reads its assigned task and identifies which characters appear in it. It locks
  only those. This keeps unrelated work parallel.

- **Lock before reading, not just before writing.** Agent-2 locks both character
  resources before reading them, because it will write `story.md` based on those
  reads. A stale read is as dangerous as a stale write.

- **Acquire uncontested locks early, while waiting for contested ones.** Agent-2
  locks `character:myrmidon` immediately and reads it while polling for
  `character:warrior`. This turns a blocking wait into useful work.

- **Release as soon as the data is no longer needed.** Agent-2 releases both
  character locks before acquiring the `story.md` lock. Holding all three
  simultaneously would block any other agent that needs only a character profile.

- **Poll status, not acquire.** Use `GET /locks/:resourceId/status` while waiting,
  and only call `POST /locks` once the resource is free. This avoids hammering
  the server with rejected acquisitions.

- **Always release, even on error.** If an agent crashes mid-task the lock is
  never released (a known MVP limitation; see README). Wrap the full workflow in
  a `try/finally` so the release call happens regardless of outcome.
