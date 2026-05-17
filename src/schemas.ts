import { z } from "zod/v4";

export const LimitSchema = z.coerce.number().int().min(1).max(50).default(10);

export const BoardTokenSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9._~-]+$/u, "Board token must be a URL-safe Greenhouse token.");

export const BooleanInputSchema = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toLowerCase();
  if (["true", "1", "yes", "y"].includes(normalized)) return true;
  if (["false", "0", "no", "n"].includes(normalized)) return false;
  return value;
}, z.boolean());

export const SearchInputSchema = z.object({
  boardToken: BoardTokenSchema.optional().describe("Greenhouse board token, for example 'stripe'."),
  query: z.string().trim().min(1).describe("Text to match against job title, location, team, and content."),
  limit: LimitSchema.describe("Maximum number of results to return."),
});

export const ListInputSchema = z.object({
  boardToken: BoardTokenSchema.optional().describe("Greenhouse board token, for example 'stripe'."),
  cursor: z.string().trim().optional().describe("Numeric offset cursor from a prior response."),
  limit: LimitSchema.describe("Maximum number of results to return."),
  content: BooleanInputSchema.default(false).describe("Include full job content in each listed item."),
});

export const GetInputSchema = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .describe("Greenhouse job post id. Composite ids like 'stripe:7532733' are accepted."),
  boardToken: BoardTokenSchema.optional().describe("Greenhouse board token when id is not composite."),
  questions: BooleanInputSchema.default(false).describe("Include Greenhouse application question fields."),
});

export const HealthInputSchema = z.object({});
export const ConfigInputSchema = z.object({});

export const SourceItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string().url().optional(),
  text: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const HealthResultSchema = z.object({
  ok: z.boolean(),
  source: z.string(),
  configured: z.boolean(),
  apiBaseUrl: z.string().optional(),
  hasApiKey: z.boolean(),
  defaultBoardToken: z.string().optional(),
  boardName: z.string().optional(),
  checkedAt: z.string(),
  note: z.string().optional(),
});

export const ConfigResultSchema = z.object({
  ok: z.boolean(),
  source: z.string(),
  configured: z.boolean(),
  apiBaseUrl: z.string().optional(),
  hasApiKey: z.boolean(),
  defaultBoardToken: z.string().optional(),
  requestTimeoutMs: z.number().int().positive(),
  checkedAt: z.string(),
});

export const SearchResultSchema = z.object({
  source: z.string(),
  query: z.string(),
  boardToken: z.string(),
  totalMatches: z.number().int().nonnegative(),
  items: z.array(SourceItemSchema),
  fetchedAt: z.string(),
  note: z.string().optional(),
});

export const ListResultSchema = z.object({
  source: z.string(),
  boardToken: z.string(),
  items: z.array(SourceItemSchema),
  nextCursor: z.string().optional(),
  total: z.number().int().nonnegative().optional(),
  warnings: z.array(z.string()).optional(),
  fetchedAt: z.string(),
  note: z.string().optional(),
});

export const GetResultSchema = z.object({
  source: z.string(),
  boardToken: z.string().optional(),
  item: SourceItemSchema.nullable(),
  fetchedAt: z.string(),
  note: z.string().optional(),
});

const GreenhouseLocationSchema = z
  .object({
    name: z.string().nullable().optional(),
  })
  .passthrough();

const GreenhouseNamedEntitySchema = z
  .object({
    id: z.number().int().optional(),
    name: z.string().optional(),
    location: z.string().nullable().optional(),
    parent_id: z.number().int().nullable().optional(),
    child_ids: z.array(z.number().int()).optional(),
  })
  .passthrough();

export const GreenhouseJobSchema = z
  .object({
    id: z.number().int().positive(),
    title: z.string(),
    absolute_url: z.string().url().nullable().optional(),
    content: z.string().nullable().optional(),
    location: GreenhouseLocationSchema.nullable().optional(),
    departments: z.array(GreenhouseNamedEntitySchema).nullable().optional(),
    offices: z.array(GreenhouseNamedEntitySchema).nullable().optional(),
    metadata: z.unknown().optional(),
    internal_job_id: z.number().int().nullable().optional(),
    updated_at: z.string().nullable().optional(),
    first_published: z.string().nullable().optional(),
    requisition_id: z.union([z.string(), z.number()]).nullable().optional(),
    company_name: z.string().nullable().optional(),
    language: z.string().nullable().optional(),
    application_deadline: z.string().nullable().optional(),
    questions: z.array(z.unknown()).optional(),
    location_questions: z.array(z.unknown()).optional(),
    compliance: z.array(z.unknown()).optional(),
  })
  .passthrough();

export const GreenhouseJobsResponseSchema = z
  .object({
    jobs: z.array(GreenhouseJobSchema),
    meta: z
      .object({
        total: z.number().int().nonnegative().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export const GreenhouseBoardResponseSchema = z
  .object({
    name: z.string().optional(),
    content: z.string().nullable().optional(),
  })
  .passthrough();

export type SearchInput = z.infer<typeof SearchInputSchema>;
export type ListInput = z.infer<typeof ListInputSchema>;
export type GetInput = z.infer<typeof GetInputSchema>;
export type SourceItem = z.infer<typeof SourceItemSchema>;
export type HealthResult = z.infer<typeof HealthResultSchema>;
export type ConfigResult = z.infer<typeof ConfigResultSchema>;
export type SearchResult = z.infer<typeof SearchResultSchema>;
export type ListResult = z.infer<typeof ListResultSchema>;
export type GetResult = z.infer<typeof GetResultSchema>;
export type GreenhouseJob = z.infer<typeof GreenhouseJobSchema>;
