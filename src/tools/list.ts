import { GreenhouseClient } from "../client.js";
import { ListInputSchema, ListResultSchema } from "../schemas.js";

export async function listTool(input: unknown, client = new GreenhouseClient()) {
  return ListResultSchema.parse(await client.list(ListInputSchema.parse(input ?? {})));
}
