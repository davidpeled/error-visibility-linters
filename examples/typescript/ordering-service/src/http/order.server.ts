import { createServer, type Server, type ServerResponse } from "node:http";
import { AppError, ValidationError } from "../errors/app.error.ts";
import type { OrderService } from "../domain/order.service.ts";
import type { Logger } from "../infrastructure/logger.ts";
import { readJson } from "./request.parser.ts";

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

/**
 * The only place that turns errors into responses. Expected errors (`AppError`) become their status;
 * anything else is a bug: it is logged with its stack and answered with 500.
 */
export function createOrderServer(orders: OrderService, logger: Logger): Server {
  return createServer((request, response) => {
    const handle = async (): Promise<void> => {
      const match = /^\/orders\/([\w-]+)(\/pay)?$/.exec(request.url ?? "");
      if (!match?.[1]) return send(response, 404, { code: "ROUTE_NOT_FOUND" });
      if (match[2]) return send(response, 200, await orders.pay(match[1]));
      const body = (await readJson(request)) as { amountCents?: unknown };
      if (typeof body.amountCents !== "number")
        throw new ValidationError("amountCents is required");
      send(response, 201, orders.place(match[1], body.amountCents));
    };

    handle().catch((error: unknown) => {
      if (error instanceof AppError) {
        send(response, error.status, { code: error.code, message: error.message });
        return;
      }
      logger.error("request failed", error, { method: request.method, url: request.url });
      send(response, 500, { code: "INTERNAL" });
    });
  });
}
