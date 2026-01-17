import { Request, Response, NextFunction } from "express";
import { AsyncLocalStorage } from "async_hooks";
import { randomUUID } from "crypto";

export const X_TRACE_ID = "x-trace-id";

const traceStorage = new AsyncLocalStorage<TraceContext>();
const TRACE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;
const ERROR = {
  error: "Invalid trace ID format",
  message:
    "Trace ID must contain only alphanumeric characters, hyphens, and underscores.",
};

export function traceId() {
  return (req: Request, res: Response, next: NextFunction): void => {
    let traceId = req.header(X_TRACE_ID);

    if (traceId && !TRACE_ID_REGEX.test(traceId)) {
      res.status(400).json(ERROR);
      return;
    }

    traceId = traceId || randomUUID();

    req.headers[X_TRACE_ID] = traceId;
    req.traceId = traceId;

    res.set(X_TRACE_ID, traceId);

    traceStorage.run({ traceId }, () => {
      next();
    });
  };
}

export function getTraceId(): string {
  const store = traceStorage.getStore();
  return store?.traceId || "no-trace-id";
}

export interface TraceContext {
  traceId: string;
}

declare global {
  namespace Express {
    interface Request {
      traceId?: string;
    }
  }
}
