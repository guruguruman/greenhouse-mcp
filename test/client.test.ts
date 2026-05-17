import { afterEach, describe, expect, test } from "bun:test";
import { GreenhouseClient } from "../src/client.js";
import { createServer } from "../src/mcp/server.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("GreenhouseClient", () => {
  test("reports local config without calling the upstream source", () => {
    const client = new GreenhouseClient({ defaultBoardToken: "stripe", requestTimeoutMs: 1234 });
    expect(client.configStatus()).toMatchObject({
      ok: true,
      source: "greenhouse",
      hasApiKey: false,
      defaultBoardToken: "stripe",
      requestTimeoutMs: 1234,
    });
  });

  test("health skips upstream when no default board token is configured", async () => {
    let calls = 0;
    mockFetch(() => {
      calls += 1;
      return jsonResponse({});
    });

    const client = new GreenhouseClient();
    const health = await client.health();

    expect(calls).toBe(0);
    expect(health).toMatchObject({
      ok: true,
      source: "greenhouse",
      configured: false,
      hasApiKey: false,
    });
  });

  test("health checks the configured default board", async () => {
    const requests: string[] = [];
    mockFetch((url) => {
      requests.push(String(url));
      return jsonResponse({ name: "Stripe" });
    });

    const client = new GreenhouseClient({ defaultBoardToken: "stripe" });
    const health = await client.health();

    expect(requests).toEqual(["https://boards-api.greenhouse.io/v1/boards/stripe"]);
    expect(health).toMatchObject({
      ok: true,
      configured: true,
      defaultBoardToken: "stripe",
      boardName: "Stripe",
    });
  });

  test("lists jobs with offset cursor pagination", async () => {
    const requests: string[] = [];
    mockFetch((url) => {
      requests.push(String(url));
      return jsonResponse({
        jobs: [job({ id: 1, title: "Backend Engineer" }), job({ id: 2, title: "Product Manager" })],
        meta: { total: 2 },
      });
    });

    const client = new GreenhouseClient();
    const result = await client.list({ boardToken: "stripe", limit: 1, content: false });

    expect(requests).toEqual(["https://boards-api.greenhouse.io/v1/boards/stripe/jobs?content=false"]);
    expect(result).toMatchObject({
      source: "greenhouse",
      boardToken: "stripe",
      nextCursor: "1",
      total: 2,
      items: [{ id: "stripe:1", title: "Backend Engineer" }],
    });
  });

  test("searches one board locally after fetching public content", async () => {
    mockFetch(() =>
      jsonResponse({
        jobs: [
          job({
            id: 1,
            title: "Backend Engineer",
            content: "&lt;p&gt;Build payments&amp;nbsp;in Tokyo&#x2e;&#60;/p&#62;",
          }),
          job({
            id: 2,
            title: "Product Manager",
            location: { name: "London" },
            offices: [{ id: 302, name: "London" }],
            content: "<p>Roadmaps in London.</p>",
          }),
        ],
      }),
    );

    const client = new GreenhouseClient();
    const result = await client.search({ boardToken: "stripe", query: "engineer tokyo", limit: 10 });

    expect(result).toMatchObject({
      source: "greenhouse",
      boardToken: "stripe",
      query: "engineer tokyo",
      totalMatches: 1,
      items: [{ id: "stripe:1", title: "Backend Engineer", text: "Build payments in Tokyo." }],
    });
  });

  test("gets a job by composite id and can request question fields", async () => {
    const requests: string[] = [];
    mockFetch((url) => {
      requests.push(String(url));
      return jsonResponse(job({ id: 7532733, title: "Account Executive", questions: [{ name: "First name" }] }));
    });

    const client = new GreenhouseClient();
    const result = await client.get({ id: "stripe:7532733", questions: true });

    expect(requests).toEqual(["https://boards-api.greenhouse.io/v1/boards/stripe/jobs/7532733?questions=true"]);
    expect(result).toMatchObject({
      source: "greenhouse",
      boardToken: "stripe",
      item: {
        id: "stripe:7532733",
        title: "Account Executive",
        metadata: { hasQuestions: true },
      },
    });
  });

  test("requires a board token for non-composite get ids", async () => {
    const client = new GreenhouseClient();
    await expect(client.get({ id: "7532733", questions: false })).rejects.toThrow("board token is required");
  });

  test("rejects invalid board tokens before making requests", async () => {
    const client = new GreenhouseClient();
    await expect(client.list({ boardToken: "../stripe", limit: 1, content: false })).rejects.toThrow(
      "Board token must be a URL-safe Greenhouse token",
    );
  });

  test("creates an MCP server", () => {
    expect(createServer()).toBeDefined();
  });

  test("CLI rejects stray positional args", async () => {
    const proc = Bun.spawn(["bun", "run", "src/cli.ts", "search", "engineer"], {
      cwd: import.meta.dir.replace(/\/test$/u, ""),
      stdout: "pipe",
      stderr: "pipe",
    });

    const [exitCode, stderr] = await Promise.all([proc.exited, new Response(proc.stderr).text()]);
    expect(exitCode).toBe(1);
    expect(stderr).toContain("Unexpected positional argument: engineer");
  });
});

function mockFetch(handler: (url: string | URL | Request) => Response): void {
  globalThis.fetch = ((input: string | URL | Request) => Promise.resolve(handler(input))) as typeof fetch;
}

function jsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function job(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 1,
    title: "Backend Engineer",
    absolute_url: "https://stripe.com/jobs/search?gh_jid=1",
    internal_job_id: 101,
    location: { name: "Tokyo" },
    departments: [{ id: 201, name: "Engineering" }],
    offices: [{ id: 301, name: "Tokyo" }],
    metadata: [{ name: "Workplace Type", value: "Hybrid" }],
    updated_at: "2026-05-15T08:39:32-04:00",
    first_published: "2026-05-01T00:00:00-04:00",
    requisition_id: "REQ-1",
    company_name: "Stripe",
    language: "en",
    application_deadline: null,
    ...overrides,
  };
}
