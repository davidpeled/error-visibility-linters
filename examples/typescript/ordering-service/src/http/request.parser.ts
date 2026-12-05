import type { IncomingMessage } from "node:http";
import { ValidationError } from "../errors/app.error.ts";

/** Reads a JSON body. Malformed JSON is a `ValidationError` that keeps the parser's error as its cause. */
export async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    throw new ValidationError("The request body is not valid JSON", { cause: error });
  }
}
