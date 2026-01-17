import express, { Express } from 'express';
import request from 'supertest';
import { traceId, getTraceId, X_TRACE_ID } from '../index';

describe('express-trace-id middleware', () => {
  let app: Express;

  beforeEach(() => {
    app = express();
    app.use(traceId());
  });

  describe('Auto-generated trace IDs', () => {
    it('should generate a UUID when no trace ID is provided', async () => {
      app.get('/test', (req, res) => {
        res.json({ traceId: req.traceId });
      });

      const response = await request(app).get('/test');

      expect(response.status).toBe(200);
      expect(response.body.traceId).toMatch(
        /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i
      );
      expect(response.headers[X_TRACE_ID]).toBe(response.body.traceId);
    });

    it('should set trace ID on req.traceId', async () => {
      let capturedTraceId: string | undefined;

      app.get('/test', (req, res) => {
        capturedTraceId = req.traceId;
        res.sendStatus(200);
      });

      await request(app).get('/test');

      expect(capturedTraceId).toBeDefined();
      expect(capturedTraceId).toMatch(/^[a-f0-9-]+$/);
    });

    it('should return trace ID in response header', async () => {
      app.get('/test', (req, res) => {
        res.sendStatus(200);
      });

      const response = await request(app).get('/test');

      expect(response.headers[X_TRACE_ID]).toBeDefined();
      expect(response.headers[X_TRACE_ID]).toMatch(/^[a-f0-9-]+$/);
    });
  });

  describe('Custom trace IDs', () => {
    it('should accept valid custom trace ID', async () => {
      const customId = 'my-custom-trace-123';

      app.get('/test', (req, res) => {
        res.json({ traceId: req.traceId });
      });

      const response = await request(app)
        .get('/test')
        .set(X_TRACE_ID, customId);

      expect(response.status).toBe(200);
      expect(response.body.traceId).toBe(customId);
      expect(response.headers[X_TRACE_ID]).toBe(customId);
    });

    it('should accept trace ID with underscores', async () => {
      const customId = 'trace_id_123';

      app.get('/test', (req, res) => {
        res.json({ traceId: req.traceId });
      });

      const response = await request(app)
        .get('/test')
        .set(X_TRACE_ID, customId);

      expect(response.status).toBe(200);
      expect(response.body.traceId).toBe(customId);
    });

    it('should accept alphanumeric trace ID with hyphens', async () => {
      const customId = 'abc-123-XYZ';

      app.get('/test', (req, res) => {
        res.json({ traceId: req.traceId });
      });

      const response = await request(app)
        .get('/test')
        .set(X_TRACE_ID, customId);

      expect(response.status).toBe(200);
      expect(response.body.traceId).toBe(customId);
    });
  });

  describe('Invalid trace ID validation', () => {
    it('should reject trace ID with special characters', async () => {
      const invalidId = 'invalid@trace#id';

      app.get('/test', (req, res) => {
        res.sendStatus(200);
      });

      const response = await request(app)
        .get('/test')
        .set(X_TRACE_ID, invalidId);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid trace ID format');
      expect(response.body.message).toContain('alphanumeric');
    });

    it('should reject trace ID with spaces', async () => {
      const invalidId = 'trace id 123';

      app.get('/test', (req, res) => {
        res.sendStatus(200);
      });

      const response = await request(app)
        .get('/test')
        .set(X_TRACE_ID, invalidId);

      expect(response.status).toBe(400);
      expect(response.body.error).toBe('Invalid trace ID format');
    });

    it('should reject trace ID with dots', async () => {
      const invalidId = 'trace.id.123';

      app.get('/test', (req, res) => {
        res.sendStatus(200);
      });

      const response = await request(app)
        .get('/test')
        .set(X_TRACE_ID, invalidId);

      expect(response.status).toBe(400);
    });
  });

  describe('getTraceId() function', () => {
    it('should return trace ID from AsyncLocalStorage', async () => {
      let capturedFromGetTraceId: string;

      app.get('/test', (req, res) => {
        capturedFromGetTraceId = getTraceId();
        res.json({ traceId: capturedFromGetTraceId });
      });

      const response = await request(app).get('/test');

      expect(response.status).toBe(200);
      expect(response.body.traceId).toBe(capturedFromGetTraceId!);
      expect(capturedFromGetTraceId!).toMatch(/^[a-f0-9-]+$/);
    });

    it('should work in async operations', async () => {
      app.get('/test', async (req, res) => {
        const traceIdBefore = getTraceId();

        // Simulate async operation
        await new Promise((resolve) => setTimeout(resolve, 10));

        const traceIdAfter = getTraceId();

        res.json({
          before: traceIdBefore,
          after: traceIdAfter,
          match: traceIdBefore === traceIdAfter,
        });
      });

      const response = await request(app).get('/test');

      expect(response.status).toBe(200);
      expect(response.body.match).toBe(true);
      expect(response.body.before).toBe(response.body.after);
    });

    it('should return "no-trace-id" when called outside request context', () => {
      const result = getTraceId();
      expect(result).toBe('no-trace-id');
    });
  });

  describe('Request isolation', () => {
    it('should maintain separate trace IDs for concurrent requests', async () => {
      const traceIds: string[] = [];

      app.get('/test', async (req, res) => {
        const id = getTraceId();
        await new Promise((resolve) => setTimeout(resolve, 50));
        traceIds.push(id);
        res.json({ traceId: id });
      });

      // Make 3 concurrent requests
      const [res1, res2, res3] = await Promise.all([
        request(app).get('/test'),
        request(app).get('/test'),
        request(app).get('/test'),
      ]);

      // All should succeed
      expect(res1.status).toBe(200);
      expect(res2.status).toBe(200);
      expect(res3.status).toBe(200);

      // All trace IDs should be different
      expect(res1.body.traceId).not.toBe(res2.body.traceId);
      expect(res2.body.traceId).not.toBe(res3.body.traceId);
      expect(res1.body.traceId).not.toBe(res3.body.traceId);

      // All should be valid UUIDs
      expect(res1.body.traceId).toMatch(/^[a-f0-9-]+$/);
      expect(res2.body.traceId).toMatch(/^[a-f0-9-]+$/);
      expect(res3.body.traceId).toMatch(/^[a-f0-9-]+$/);
    });
  });

  describe('X_TRACE_ID constant', () => {
    it('should export the header name constant', () => {
      expect(X_TRACE_ID).toBe('x-trace-id');
    });
  });
});
