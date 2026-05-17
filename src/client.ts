import {
  BoardTokenSchema,
  GreenhouseBoardResponseSchema,
  type GreenhouseJob,
  GreenhouseJobSchema,
  GreenhouseJobsResponseSchema,
  type ConfigResult,
  type GetInput,
  type GetResult,
  type HealthResult,
  type ListInput,
  type ListResult,
  type SearchInput,
  type SearchResult,
  type SourceItem,
} from "./schemas.js";

const DEFAULT_API_BASE_URL = "https://boards-api.greenhouse.io/v1/";

export interface GreenhouseClientConfig {
  apiBaseUrl?: string;
  defaultBoardToken?: string;
  userAgent?: string;
  requestTimeoutMs?: number;
}

interface ResolvedJobId {
  boardToken: string;
  jobId: number;
}

interface NormalizeOptions {
  textMode?: "full" | "snippet";
  query?: string;
}

export class GreenhouseClient {
  readonly source = "greenhouse";
  private readonly config: Required<GreenhouseClientConfig>;

  constructor(config: GreenhouseClientConfig = loadConfigFromEnv()) {
    this.config = {
      apiBaseUrl: ensureTrailingSlash(config.apiBaseUrl ?? DEFAULT_API_BASE_URL),
      defaultBoardToken: config.defaultBoardToken ?? "",
      userAgent: config.userAgent ?? "greenhouse-mcp/0.1.0",
      requestTimeoutMs: config.requestTimeoutMs ?? 15_000,
    };
  }

  async health(): Promise<HealthResult> {
    const checkedAt = new Date().toISOString();
    const defaultBoardToken = this.config.defaultBoardToken || undefined;

    if (!defaultBoardToken) {
      return {
        ok: true,
        source: this.source,
        configured: false,
        apiBaseUrl: this.config.apiBaseUrl,
        hasApiKey: false,
        checkedAt,
        note: "Set GREENHOUSE_BOARD_TOKEN or pass boardToken to search/list/get.",
      };
    }

    const board = GreenhouseBoardResponseSchema.parse(
      await this.requestJson(`boards/${encodePathSegment(defaultBoardToken)}`),
    );
    return {
      ok: true,
      source: this.source,
      configured: true,
      apiBaseUrl: this.config.apiBaseUrl,
      hasApiKey: false,
      defaultBoardToken,
      boardName: board.name,
      checkedAt,
    };
  }

  configStatus(): ConfigResult {
    const defaultBoardToken = this.config.defaultBoardToken || undefined;
    return {
      ok: true,
      source: this.source,
      configured: Boolean(this.config.apiBaseUrl),
      apiBaseUrl: this.config.apiBaseUrl,
      hasApiKey: false,
      defaultBoardToken,
      requestTimeoutMs: this.config.requestTimeoutMs,
      checkedAt: new Date().toISOString(),
    };
  }

  async search(input: SearchInput): Promise<SearchResult> {
    const boardToken = this.resolveBoardToken(input.boardToken);
    const query = input.query.trim();
    const jobs = await this.fetchJobs(boardToken, { content: true });
    const terms = tokenize(query);
    const matches = jobs
      .map((job) => ({ job, score: scoreJob(job, terms) }))
      .filter((match) => match.score > 0)
      .sort((a, b) => b.score - a.score || newestFirst(a.job, b.job));

    return {
      source: this.source,
      query,
      boardToken,
      totalMatches: matches.length,
      items: matches
        .slice(0, input.limit)
        .map(({ job }) => normalizeJob(boardToken, job, { textMode: "snippet", query })),
      fetchedAt: new Date().toISOString(),
    };
  }

  async list(input: ListInput): Promise<ListResult> {
    const boardToken = this.resolveBoardToken(input.boardToken);
    const cursor = parseCursor(input.cursor);
    const jobs = await this.fetchJobs(boardToken, { content: input.content });
    const slice = jobs.slice(cursor, cursor + input.limit);
    const nextOffset = cursor + slice.length;

    return {
      source: this.source,
      boardToken,
      items: slice.map((job) => normalizeJob(boardToken, job)),
      nextCursor: nextOffset < jobs.length ? String(nextOffset) : undefined,
      total: jobs.length,
      fetchedAt: new Date().toISOString(),
    };
  }

  async get(input: GetInput): Promise<GetResult> {
    const { boardToken, jobId } = this.resolveJobId(input);
    const job = GreenhouseJobSchema.parse(
      await this.requestJson(`boards/${encodePathSegment(boardToken)}/jobs/${jobId}`, {
        query: { questions: input.questions },
      }),
    );

    return {
      source: this.source,
      boardToken,
      item: normalizeJob(boardToken, job),
      fetchedAt: new Date().toISOString(),
    };
  }

  protected async requestJson<T>(
    path: string,
    options: RequestInit & { query?: Record<string, string | number | boolean | undefined> } = {},
  ): Promise<T> {
    const { query, ...requestOptions } = options;
    const url = new URL(path.replace(/^\/+/u, ""), this.config.apiBaseUrl);
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }

    const headers = new Headers(options.headers);
    headers.set("accept", "application/json");
    headers.set("user-agent", this.config.userAgent);

    const response = await fetch(url, {
      ...requestOptions,
      headers,
      signal: requestOptions.signal ?? AbortSignal.timeout(this.config.requestTimeoutMs),
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Greenhouse API ${response.status}: ${body.slice(0, 500)}`);
    }

    return (await response.json()) as T;
  }

  private async fetchJobs(boardToken: string, options: { content: boolean }): Promise<GreenhouseJob[]> {
    const response = GreenhouseJobsResponseSchema.parse(
      await this.requestJson(`boards/${encodePathSegment(boardToken)}/jobs`, {
        query: { content: options.content },
      }),
    );
    return response.jobs;
  }

  private resolveBoardToken(inputBoardToken: string | undefined): string {
    const boardToken = inputBoardToken ?? this.config.defaultBoardToken;
    if (!boardToken) {
      throw new Error("Greenhouse board token is required. Pass boardToken or set GREENHOUSE_BOARD_TOKEN.");
    }
    return BoardTokenSchema.parse(boardToken);
  }

  private resolveJobId(input: GetInput): ResolvedJobId {
    const explicitBoardToken = input.boardToken ? BoardTokenSchema.parse(input.boardToken) : undefined;
    const composite = parseCompositeJobId(input.id);
    const boardToken = explicitBoardToken ?? composite.boardToken ?? this.config.defaultBoardToken;
    if (!boardToken) {
      throw new Error("Greenhouse board token is required. Use --board-token or a composite id like stripe:7532733.");
    }
    return {
      boardToken: BoardTokenSchema.parse(boardToken),
      jobId: composite.jobId,
    };
  }
}

export function loadConfigFromEnv(): GreenhouseClientConfig {
  return {
    apiBaseUrl: Bun.env.GREENHOUSE_API_BASE_URL,
    defaultBoardToken: Bun.env.GREENHOUSE_BOARD_TOKEN,
    userAgent: Bun.env.GREENHOUSE_USER_AGENT,
    requestTimeoutMs: parsePositiveInteger(Bun.env.GREENHOUSE_REQUEST_TIMEOUT_MS, 15_000),
  };
}

export function normalizeJob(boardToken: string, job: GreenhouseJob, options: NormalizeOptions = {}): SourceItem {
  const text = job.content ? stripHtml(job.content) : undefined;
  const normalized: SourceItem = {
    id: `${boardToken}:${job.id}`,
    title: job.title,
    url: job.absolute_url ?? undefined,
    metadata: compactRecord({
      boardToken,
      jobId: job.id,
      internalJobId: job.internal_job_id,
      companyName: job.company_name,
      location: job.location?.name,
      departmentNames: names(job.departments),
      officeNames: names(job.offices),
      updatedAt: job.updated_at,
      firstPublished: job.first_published,
      requisitionId: job.requisition_id,
      language: job.language,
      applicationDeadline: job.application_deadline,
      metadata: job.metadata,
      hasQuestions: Boolean(job.questions?.length || job.location_questions?.length || job.compliance?.length),
      questions: job.questions,
      locationQuestions: job.location_questions,
      compliance: job.compliance,
    }),
  };
  if (text) {
    normalized.text = options.textMode === "snippet" ? makeSnippet(text, options.query) : text;
  }
  return normalized;
}

function parseCompositeJobId(id: string): { boardToken?: string; jobId: number } {
  const trimmed = id.trim();
  const match = /^(?<boardToken>[A-Za-z0-9._~-]+)[:/](?<jobId>[0-9]+)$/u.exec(trimmed);
  const rawJobId = match?.groups?.jobId ?? trimmed;
  const jobId = Number(rawJobId);
  if (!Number.isSafeInteger(jobId) || jobId <= 0) {
    throw new Error("Greenhouse job id must be a positive integer or composite boardToken:jobId.");
  }
  return {
    boardToken: match?.groups?.boardToken,
    jobId,
  };
}

function parseCursor(cursor: string | undefined): number {
  if (!cursor) return 0;
  const parsed = Number(cursor);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    throw new Error("Greenhouse cursor must be a non-negative integer offset.");
  }
  return parsed;
}

function scoreJob(job: GreenhouseJob, terms: string[]): number {
  const title = job.title.toLowerCase();
  const fields = [
    job.title,
    job.company_name,
    job.location?.name,
    ...names(job.departments),
    ...names(job.offices),
    job.content ? stripHtml(job.content) : undefined,
    JSON.stringify(job.metadata ?? ""),
  ]
    .filter((value): value is string => Boolean(value))
    .join("\n")
    .toLowerCase();

  if (!terms.every((term) => fields.includes(term))) return 0;

  let score = 1;
  for (const term of terms) {
    if (title.includes(term)) score += 5;
    if ((job.location?.name ?? "").toLowerCase().includes(term)) score += 2;
  }
  return score;
}

function newestFirst(left: GreenhouseJob, right: GreenhouseJob): number {
  const rightTime = safeTime(right.updated_at);
  const leftTime = safeTime(left.updated_at);
  return rightTime - leftTime;
}

function tokenize(query: string): string[] {
  return query
    .toLowerCase()
    .split(/\s+/u)
    .map((term) => term.trim())
    .filter(Boolean);
}

function stripHtml(html: string): string {
  return decodeHtmlEntities(html)
    .replace(/<\s*br\s*\/?>/giu, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/giu, "\n")
    .replace(/<[^>]+>/gu, " ")
    .replace(/[ \t]+/gu, " ")
    .replace(/\n\s+/gu, "\n")
    .replace(/\n{3,}/gu, "\n\n")
    .trim();
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&amp;/gu, "&")
    .replace(/&nbsp;/gu, " ")
    .replace(/&apos;/gu, "'")
    .replace(/&lt;/gu, "<")
    .replace(/&gt;/gu, ">")
    .replace(/&quot;/gu, '"')
    .replace(/&#39;/gu, "'")
    .replace(/&#x([0-9a-f]+);/giu, (_entity, codepoint: string) =>
      decodeCodepoint(Number.parseInt(codepoint, 16), _entity),
    )
    .replace(/&#([0-9]+);/gu, (_entity, codepoint: string) =>
      decodeCodepoint(Number.parseInt(codepoint, 10), _entity),
    );
}

function makeSnippet(text: string, query: string | undefined, maxLength = 900): string {
  if (text.length <= maxLength) return text;
  const terms = tokenize(query ?? "");
  const lowerText = text.toLowerCase();
  const hitIndex = terms.map((term) => lowerText.indexOf(term)).find((index) => index >= 0) ?? 0;
  const start = Math.max(0, hitIndex - 160);
  const end = Math.min(text.length, start + maxLength);
  const prefix = start > 0 ? "... " : "";
  const suffix = end < text.length ? " ..." : "";
  return `${prefix}${text.slice(start, end).trim()}${suffix}`;
}

function names(values: Array<{ name?: string }> | null | undefined): string[] {
  return values?.map((value) => value.name).filter((value): value is string => Boolean(value)) ?? [];
}

function compactRecord(record: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== null && !isEmptyArray(value)),
  );
}

function isEmptyArray(value: unknown): boolean {
  return Array.isArray(value) && value.length === 0;
}

function safeTime(value: string | null | undefined): number {
  const parsed = Date.parse(value ?? "");
  return Number.isFinite(parsed) ? parsed : 0;
}

function decodeCodepoint(codepoint: number, fallback: string): string {
  try {
    return String.fromCodePoint(codepoint);
  } catch {
    return fallback;
  }
}

function ensureTrailingSlash(value: string): string {
  return value.endsWith("/") ? value : `${value}/`;
}

function encodePathSegment(value: string): string {
  return encodeURIComponent(value);
}

function parsePositiveInteger(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}
