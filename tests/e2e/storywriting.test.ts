/**
 * E2E test: Two agents co-writing a story through A-Lock.
 *
 * Demonstrates the workflow from example.md using real HTTP calls against a
 * live A-Lock server and real file I/O.
 *
 * By default the test uses an in-memory repository so it runs with no external
 * dependencies. To run against the real staging PostgreSQL instead:
 *
 *   docker compose -f docker-compose.staging.yml up -d
 *   USE_STAGING_DB=true npm run test:e2e
 *
 * The test:
 *   1. Initialises a working directory with the original story and character profiles.
 *   2. Runs Agent-1 (rewrites warrior profile) and Agent-2 (expands fight scene)
 *      concurrently, both coordinating through A-Lock.
 *   3. Asserts that Agent-2's story output is consistent with Agent-1's profile change,
 *      proving it read the updated profile and not the stale original.
 *   4. Writes the finished story to tests/e2e/artifacts/final-story.md.
 */

import "dotenv/config";
import { expect } from "chai";
import * as fs from "fs/promises";
import * as http from "http";
import * as path from "path";
import { Pool } from "pg";
import { InMemoryLockRepository } from "../../src/infrastructure/database/InMemoryLockRepository";
import { PostgresLockRepository } from "../../src/infrastructure/database/PostgresLockRepository";
import { ILockRepository } from "../../src/domain/repositories/ILockRepository";
import { createApp } from "../../src/interfaces/http/app";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const ORIGINAL_STORY_PATH = path.resolve(__dirname, "../../original-story.md");
const FIXTURES_DIR = path.resolve(__dirname, "fixtures");
const ARTIFACTS_DIR = path.resolve(__dirname, "artifacts");
const WORKDIR = path.resolve(__dirname, "workdir");

/**
 * Warrior profile written by Agent-1. Changes the warrior from a mythic
 * indestructible force to a gaunt underdog powered entirely by killing intent.
 */
const WARRIOR_PROFILE_UPDATED = `\
Gaunt and visibly failing — arms tremble when he raises his sword; knees buckle
on uneven ground. He wins nothing on skill. What he has instead is a killing intent
so absolute, so stripped of fear and hope and survival instinct, that opponents
mistake it for something supernatural. He does not fight to survive. He fights
because something inside him demands blood with the totality of a law of nature,
and that demand has never once gone quiet.
`;

/**
 * Replacement opening paragraph for the story — written by Agent-2 after
 * reading the updated warrior profile ("gaunt … killing intent").
 */
const WARRIOR_PARA_1_UPDATED =
  "No one remembered where the warrior had come from. " +
  "Some said he had been born in a ditch, fevered and malnourished, that his first breath was a rattling, desperate thing. " +
  "Others claimed he had simply wandered out of some forgettable ruin one day — ragged, hollow-cheeked, barely held together by skin and spite. " +
  "What everyone agreed upon was this: he looked like he ought to be dead already. " +
  "He was slight where other fighters were broad, brittle where they were iron, exhausted in a way that seemed to run all the way down to the marrow. " +
  "His arms trembled when he raised his sword. His knees had a habit of buckling on uneven ground. He wheezed after a sprint of twenty yards.";

/**
 * Replacement second paragraph for the story — consistent with the new profile.
 */
const WARRIOR_PARA_2_UPDATED =
  "He had been struck down constantly. " +
  "Blades found the gaps in his guard because his guard was riddled with them. " +
  "He tasted the dirt of a hundred different soils, and it took him longer each time to peel himself back up off of it. " +
  "What gave even the boldest of his opponents pause before delivering the finishing blow was his eyes. " +
  "There was in them a killing intent so pure, so stripped of fear and hope and survival instinct, " +
  "that it had ceased to resemble emotion and become something more like weather — " +
  "a fact about the world that operated regardless of what anyone thought about it. " +
  "He did not fight to survive. He fought because something inside him demanded blood with the totality of a law of nature, " +
  "and that demand had never once gone quiet.";

// ---------------------------------------------------------------------------
// Repository selection
// ---------------------------------------------------------------------------

/**
 * When USE_STAGING_DB=true, connects to the dockerised staging PostgreSQL.
 * Otherwise falls back to the in-memory repository so the test runs without
 * any external dependencies.
 */
const USE_STAGING_DB = process.env["USE_STAGING_DB"] === "true";

let stagingPool: Pool | null = null;

function buildRepository(): ILockRepository {
  if (USE_STAGING_DB) {
    stagingPool = new Pool({
      host: process.env["DB_HOST"] ?? "localhost",
      port: parseInt(process.env["DB_PORT"] ?? "5433", 10),
      database: process.env["DB_NAME"] ?? "alock_staging",
      user: process.env["DB_USER"] ?? "alock_staging_user",
      password: process.env["DB_PASSWORD"] ?? "staging_password",
    });
    return new PostgresLockRepository(stagingPool);
  }
  return new InMemoryLockRepository();
}

// ---------------------------------------------------------------------------
// HTTP helper
// ---------------------------------------------------------------------------

/**
 * Sends a JSON HTTP request to the given base URL.
 *
 * @param baseUrl - The server root URL.
 * @param method - HTTP method.
 * @param pathname - Request path.
 * @param body - Optional JSON body.
 * @returns Parsed response status and body.
 */
function httpRequest(
  baseUrl: string,
  method: string,
  pathname: string,
  body?: unknown,
): Promise<{ status: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const url = new URL(baseUrl + pathname);

    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method,
        headers: {
          "Content-Type": "application/json",
          ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
        },
      },
      (res) => {
        let data = "";
        res.on("data", (chunk: string) => (data += chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            body: JSON.parse(data) as Record<string, unknown>,
          });
        });
      },
    );

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

/**
 * Pauses execution for the given number of milliseconds.
 *
 * @param ms - Duration to sleep.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Polls the lock status endpoint until the resource is free.
 *
 * @param baseUrl - The server root URL.
 * @param resourceId - The resource to poll.
 * @param intervalMs - How long to wait between polls.
 */
async function pollUntilFree(baseUrl: string, resourceId: string, intervalMs = 20): Promise<void> {
  while (true) {
    const res = await httpRequest(
      baseUrl,
      "GET",
      `/locks/${encodeURIComponent(resourceId)}/status`,
    );
    if (!(res.body as { locked: boolean }).locked) return;
    await sleep(intervalMs);
  }
}

// ---------------------------------------------------------------------------
// Agent simulations
// ---------------------------------------------------------------------------

/**
 * Agent-1 — character writer.
 *
 * Locks `character:warrior`, rewrites the warrior profile file to the new
 * "killing intent" characterization, then releases the lock.
 *
 * A deliberate 80 ms pause between acquire and release ensures that Agent-2
 * will observe the 423 Locked response on its first attempt, visibly
 * demonstrating the lock in action.
 *
 * @param baseUrl - A-Lock server URL.
 * @param workdir - Directory containing the character profile files.
 * @param log - Collector for timeline events.
 */
async function runAgent1(baseUrl: string, workdir: string, log: string[]): Promise<void> {
  log.push(`[Agent-1] Acquiring character:warrior lock…`);
  const res = await httpRequest(baseUrl, "POST", "/locks", {
    resourceId: "character:warrior",
    agentId: "agent-1-character-writer",
  });
  expect(res.status).to.equal(201, "Agent-1 should acquire the warrior lock");
  const lockToken = (res.body as { lockToken: string }).lockToken;
  log.push(`[Agent-1] Lock acquired (token: ${lockToken.slice(0, 8)}…)`);

  try {
    // Simulate LLM processing time — ensures Agent-2 observes the 423.
    await sleep(80);

    log.push(`[Agent-1] Rewriting characters/warrior.md…`);
    await fs.writeFile(path.join(workdir, "characters", "warrior.md"), WARRIOR_PROFILE_UPDATED);
    log.push(`[Agent-1] Warrior profile updated.`);
  } finally {
    await httpRequest(baseUrl, "DELETE", `/locks/${lockToken}`);
    log.push(`[Agent-1] character:warrior lock released.`);
  }
}

/**
 * Agent-2 — scene writer.
 *
 * Attempts to lock `character:warrior` (expects a 423 while Agent-1 holds it),
 * immediately acquires `character:myrmidon` in parallel, reads it, then waits
 * for the warrior lock, reads the updated warrior profile, releases both
 * character locks, acquires `story.md`, rewrites the warrior-describing opening
 * paragraphs to be consistent with the new profile, and releases.
 *
 * @param baseUrl - A-Lock server URL.
 * @param workdir - Directory containing the character and story files.
 * @param log - Collector for timeline events.
 * @returns The text that Agent-2 determined was the warrior's characterization.
 */
async function runAgent2(
  baseUrl: string,
  workdir: string,
  log: string[],
): Promise<{ warriorProfileRead: string; myrmidonProfileRead: string }> {
  log.push(`[Agent-2] Attempting character:warrior lock…`);
  const warriorAttempt = await httpRequest(baseUrl, "POST", "/locks", {
    resourceId: "character:warrior",
    agentId: "agent-2-scene-writer",
  });

  let warriorToken: string | null = null;
  let myrmidonToken: string | null = null;

  try {
    if (warriorAttempt.status === 423) {
      log.push(
        `[Agent-2] character:warrior is locked — acquiring character:myrmidon while waiting…`,
      );

      // Acquire myrmidon immediately — no reason to wait for an uncontested resource.
      const myrmidonRes = await httpRequest(baseUrl, "POST", "/locks", {
        resourceId: "character:myrmidon",
        agentId: "agent-2-scene-writer",
      });
      expect(myrmidonRes.status).to.equal(201, "Agent-2 should acquire the myrmidon lock");
      myrmidonToken = (myrmidonRes.body as { lockToken: string }).lockToken;
      log.push(`[Agent-2] character:myrmidon lock acquired.`);

      // Read myrmidon profile while waiting for warrior.
      const myrmidonProfile = await fs.readFile(
        path.join(workdir, "characters", "myrmidon.md"),
        "utf-8",
      );
      log.push(`[Agent-2] Read myrmidon profile.`);

      log.push(`[Agent-2] Polling for character:warrior…`);
      await pollUntilFree(baseUrl, "character:warrior");

      const warriorRes = await httpRequest(baseUrl, "POST", "/locks", {
        resourceId: "character:warrior",
        agentId: "agent-2-scene-writer",
      });
      expect(warriorRes.status).to.equal(201, "Agent-2 should acquire warrior lock after release");
      warriorToken = (warriorRes.body as { lockToken: string }).lockToken;
      log.push(`[Agent-2] character:warrior lock acquired.`);

      const warriorProfile = await fs.readFile(
        path.join(workdir, "characters", "warrior.md"),
        "utf-8",
      );
      log.push(`[Agent-2] Read warrior profile (post-update).`);

      // Release character locks — no longer needed.
      await httpRequest(baseUrl, "DELETE", `/locks/${warriorToken}`);
      warriorToken = null;
      await httpRequest(baseUrl, "DELETE", `/locks/${myrmidonToken}`);
      myrmidonToken = null;
      log.push(`[Agent-2] Both character locks released.`);

      // Write story based on what was read.
      await rewriteStory(baseUrl, workdir, warriorProfile, log);

      return { warriorProfileRead: warriorProfile, myrmidonProfileRead: myrmidonProfile };
    } else {
      // Agent-1 finished before Agent-2 started — still correct, just not racy.
      expect(warriorAttempt.status).to.equal(201);
      warriorToken = (warriorAttempt.body as { lockToken: string }).lockToken;
      log.push(`[Agent-2] Acquired character:warrior immediately (Agent-1 already done).`);

      const myrmidonRes = await httpRequest(baseUrl, "POST", "/locks", {
        resourceId: "character:myrmidon",
        agentId: "agent-2-scene-writer",
      });
      expect(myrmidonRes.status).to.equal(201);
      myrmidonToken = (myrmidonRes.body as { lockToken: string }).lockToken;

      const [warriorProfile, myrmidonProfile] = await Promise.all([
        fs.readFile(path.join(workdir, "characters", "warrior.md"), "utf-8"),
        fs.readFile(path.join(workdir, "characters", "myrmidon.md"), "utf-8"),
      ]);

      await httpRequest(baseUrl, "DELETE", `/locks/${warriorToken}`);
      warriorToken = null;
      await httpRequest(baseUrl, "DELETE", `/locks/${myrmidonToken}`);
      myrmidonToken = null;

      await rewriteStory(baseUrl, workdir, warriorProfile, log);

      return { warriorProfileRead: warriorProfile, myrmidonProfileRead: myrmidonProfile };
    }
  } finally {
    if (warriorToken) await httpRequest(baseUrl, "DELETE", `/locks/${warriorToken}`);
    if (myrmidonToken) await httpRequest(baseUrl, "DELETE", `/locks/${myrmidonToken}`);
  }
}

/**
 * Rewrites the warrior-describing opening paragraphs of story.md based on the
 * warrior profile Agent-2 read. The rewrite is conditional: if the profile
 * contains the "killing intent" characterization introduced by Agent-1, the
 * paragraphs are replaced with prose consistent with that new version.
 *
 * This conditional is what makes the test meaningful — if the lock had not
 * worked and Agent-2 had read the old profile, the story would not change.
 *
 * @param baseUrl - A-Lock server URL.
 * @param workdir - Directory containing story.md.
 * @param warriorProfile - The warrior profile text Agent-2 read.
 * @param log - Collector for timeline events.
 */
async function rewriteStory(
  baseUrl: string,
  workdir: string,
  warriorProfile: string,
  log: string[],
): Promise<void> {
  const storyRes = await httpRequest(baseUrl, "POST", "/locks", {
    resourceId: "story.md",
    agentId: "agent-2-scene-writer",
  });
  expect(storyRes.status).to.equal(201, "Agent-2 should acquire the story lock");
  const storyToken = (storyRes.body as { lockToken: string }).lockToken;
  log.push(`[Agent-2] story.md lock acquired.`);

  try {
    const original = await fs.readFile(path.join(workdir, "story.md"), "utf-8");

    // Locate and replace paragraph 1 (warrior intro) and paragraph 2 (warrior history).
    // The boundary is the blank line before "The Myrmidon was something else entirely."
    const MYRMIDON_SECTION_MARKER = "The Myrmidon was something else entirely.";
    const splitIdx = original.indexOf(MYRMIDON_SECTION_MARKER);
    const myrmidonOnward = original.slice(splitIdx);

    let updatedStory: string;

    if (warriorProfile.includes("killing intent")) {
      // Agent-2 read Agent-1's updated profile → rewrite opening paragraphs.
      log.push(
        `[Agent-2] Warrior profile reflects new characterization — rewriting opening paragraphs.`,
      );
      updatedStory =
        `# The Clash of Legends\n\n` +
        `${WARRIOR_PARA_1_UPDATED}\n\n` +
        `${WARRIOR_PARA_2_UPDATED}\n\n` +
        myrmidonOnward;
    } else {
      // Agent-2 read the stale profile — this branch should not be reached
      // when locks are working correctly.
      log.push(`[Agent-2] Warrior profile unchanged — leaving story as-is (STALE READ DETECTED).`);
      updatedStory = original;
    }

    await fs.writeFile(path.join(workdir, "story.md"), updatedStory);
    log.push(`[Agent-2] story.md written.`);
  } finally {
    await httpRequest(baseUrl, "DELETE", `/locks/${storyToken}`);
    log.push(`[Agent-2] story.md lock released.`);
  }
}

// ---------------------------------------------------------------------------
// Test suite
// ---------------------------------------------------------------------------

let server: http.Server;
let baseUrl: string;

before(async function () {
  this.timeout(20_000);

  const repo = buildRepository();
  const app = createApp(repo);

  await new Promise<void>((resolve) => {
    server = app.listen(0, () => resolve());
  });

  const address = server.address() as { port: number };
  baseUrl = `http://localhost:${address.port}`;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  if (stagingPool) await stagingPool.end();
});

beforeEach(async () => {
  if (stagingPool) await stagingPool.query("DELETE FROM locks");

  // Rebuild workdir from scratch on each run.
  await fs.rm(WORKDIR, { recursive: true, force: true });
  await fs.mkdir(path.join(WORKDIR, "characters"), { recursive: true });
  await fs.mkdir(ARTIFACTS_DIR, { recursive: true });

  await Promise.all([
    fs.copyFile(ORIGINAL_STORY_PATH, path.join(WORKDIR, "story.md")),
    fs.copyFile(
      path.join(FIXTURES_DIR, "warrior.md"),
      path.join(WORKDIR, "characters", "warrior.md"),
    ),
    fs.copyFile(
      path.join(FIXTURES_DIR, "myrmidon.md"),
      path.join(WORKDIR, "characters", "myrmidon.md"),
    ),
  ]);
});

afterEach(async () => {
  await fs.rm(WORKDIR, { recursive: true, force: true });
});

describe("E2E: two agents co-writing a story", () => {
  it("produces a final story whose warrior portrayal matches Agent-1's profile update", async function () {
    this.timeout(15_000);

    const log: string[] = [];

    // Run both agents concurrently — this is the core of the E2E scenario.
    const [, agent2Result] = await Promise.all([
      runAgent1(baseUrl, WORKDIR, log),
      runAgent2(baseUrl, WORKDIR, log),
    ]);

    // Print timeline so the interleaving is visible in test output.
    console.log("\n── Agent timeline ──────────────────────────────────");
    log.forEach((entry) => console.log(entry));
    console.log("────────────────────────────────────────────────────\n");

    // ── Assert: Agent-2 read Agent-1's UPDATED warrior profile ──────────────
    expect(agent2Result.warriorProfileRead).to.include(
      "killing intent",
      "Agent-2 must have read the updated warrior profile (written by Agent-1), " +
        "not the stale original — proving it waited for the lock to be released.",
    );

    // ── Assert: final story is consistent with the updated warrior profile ───
    const finalStory = await fs.readFile(path.join(WORKDIR, "story.md"), "utf-8");

    expect(finalStory).to.include(
      "ditch",
      "Opening paragraph should describe the warrior's humble, sickly origin (not a mythic battlefield birth).",
    );
    expect(finalStory).to.include(
      "killing intent",
      "Story should mention the warrior's killing intent, consistent with Agent-1's profile.",
    );
    expect(finalStory).not.to.include(
      "he could not be stopped. Not truly.",
      "The mythic-warrior opening line from the original story should have been replaced.",
    );

    // ── Assert: Myrmidon section is preserved unchanged ─────────────────────
    expect(finalStory).to.include(
      "The Myrmidon was something else entirely.",
      "The Myrmidon section must be present and unchanged.",
    );
    expect(finalStory).to.include(
      "He wore his confidence the way other men wore armor.",
      "Myrmidon characterization must be preserved as-is.",
    );

    // ── Assert: epilogue is preserved unchanged ──────────────────────────────
    expect(finalStory).to.include(
      "The clash of the legendary warrior and the legendary Myrmidon goes on.",
      "The epilogue must be preserved.",
    );

    // ── Write artifact ───────────────────────────────────────────────────────
    const artifactPath = path.join(ARTIFACTS_DIR, "final-story.md");
    await fs.writeFile(artifactPath, finalStory);
    console.log(`Artifact written → ${path.relative(process.cwd(), artifactPath)}`);
  });
});
