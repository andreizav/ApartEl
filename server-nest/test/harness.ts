import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { createServer, Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/configure';
import { InboxService } from '../src/modules/inbox/inbox.service';

type Reply = { text?: string; tools?: { name: string; args: unknown }[]; status?: number };
export type Brain = (body: { messages: { role: string; content: unknown }[]; tools?: unknown[]; response_format?: unknown }) => Reply;

/** A stand-in for a model server: each test decides what it answers. */
export class FakeModel {
  brain: Brain = () => ({ text: 'ok' });
  calls: Parameters<Brain>[0][] = [];
  private server!: Server;

  async start(): Promise<string> {
    this.server = createServer((req, res) => {
      let raw = '';
      req.on('data', (c: Buffer) => (raw += c.toString()));
      req.on('end', () => {
        res.setHeader('content-type', 'application/json');
        if (req.url?.endsWith('/models')) return res.end(JSON.stringify({ data: [{ id: 'fake-7b' }] }));
        const body = JSON.parse(raw) as Parameters<Brain>[0];
        this.calls.push(body);
        const r = this.brain(body);
        if (r.status) {
          res.statusCode = r.status;
          return res.end(JSON.stringify({ error: { message: 'fake failure' } }));
        }
        const tool_calls = r.tools?.map((t, i) => ({
          id: `c${i}`,
          type: 'function',
          function: { name: t.name, arguments: JSON.stringify(t.args) },
        }));
        res.end(
          JSON.stringify({
            choices: [{ message: { content: r.text ?? null, tool_calls } }],
            usage: { prompt_tokens: 10, completion_tokens: 5 },
          }),
        );
      });
    });
    await new Promise<void>((r) => this.server.listen(0, '127.0.0.1', r));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/v1`;
  }

  stop() {
    return new Promise((r) => this.server.close(r));
  }
}

export interface Session {
  token: string;
  email: string;
  get: (path: string) => request.Test;
  post: (path: string, body?: object) => request.Test;
  patch: (path: string, body?: object) => request.Test;
  put: (path: string, body?: object) => request.Test;
  del: (path: string) => request.Test;
}

export class World {
  app!: NestExpressApplication;
  url = '';
  model = new FakeModel();

  async start() {
    if (!process.env.DATABASE_URL?.includes('test')) throw new Error('DATABASE_URL must point at a test database');
    InboxService.pauseMs = 80;
    process.env.JWT_SECRET = 'test-secret';
    process.env.LOCAL_AI_URL = await this.model.start();
    jest.spyOn(ThrottlerGuard.prototype, 'canActivate').mockResolvedValue(true);
    const built = await Test.createTestingModule({ imports: [AppModule] }).compile();
    this.app = built.createNestApplication<NestExpressApplication>({ rawBody: true, logger: process.env.LOUD ? undefined : false });
    configureApp(this.app);
    // One fixed address: supertest would otherwise open a new port for every request.
    await this.app.listen(0, '127.0.0.1');
    this.url = `http://127.0.0.1:${(this.app.getHttpServer().address() as AddressInfo).port}`;
    return this;
  }

  async stop() {
    await this.app.close();
    await this.model.stop();
  }

  session(token: string, email = ''): Session {
    const http = () => request(this.url);
    const as = (t: request.Test) => t.set('authorization', `Bearer ${token}`).set('x-lang', 'ru');
    return {
      token,
      email,
      get: (p) => as(http().get(`/api${p}`)),
      post: (p, b) => as(http().post(`/api${p}`)).send(b),
      patch: (p, b) => as(http().patch(`/api${p}`)).send(b),
      put: (p, b) => as(http().put(`/api${p}`)).send(b),
      del: (p) => as(http().delete(`/api${p}`)),
    };
  }

  async owner(): Promise<Session> {
    const email = `o${Math.random().toString(36).slice(2)}@example.com`;
    const res = await request(this.url)
      .post('/api/auth/register')
      .send({ orgName: 'Test', name: 'Owner', email, password: 'password-1' })
      .expect(201);
    return this.session((res.body as { token: string }).token, email);
  }

  async unit(s: Session, name = 'Аркадия 1', extra = {}): Promise<string> {
    return ((await s.post('/units', { name, ...extra }).expect(201)).body as { id: string }).id;
  }
}

export async function until<T>(probe: () => Promise<T | null | undefined | false>, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await probe();
    if (v) return v;
    if (Date.now() > end) throw new Error('timed out');
    await new Promise((r) => setTimeout(r, 60));
  }
}
