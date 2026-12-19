// ═══════════════════════════════════════════════════════════════════════════
// BookYourShow — AI Controller
// Runs the tool-calling chat agent (services/chat) and streams it as SSE.
// The Python RAG microservice is used by the search tool when it is running.
// Includes persistent conversation history via MongoDB ChatSession.
// ═══════════════════════════════════════════════════════════════════════════

import { Request, Response } from 'express';
import { z } from 'zod';
import { logger } from '../middleware/logger.js';
import { env } from '../config/env.js';
import { ChatSession } from '../models/mongo/ChatSession.js';
import { runChatAgent, isAgentConfigured } from '../services/chat/chat-agent.service.js';

const RAG_SERVICE_URL = env.RAG_SERVICE_URL.replace(/\/$/, '');
const AGENT_TIMEOUT_MS = 45_000; // whole answer, including tool calls

// -- Input validation
const chatSchema = z.object({
  message: z.string().min(1).max(1000),
  sessionId: z.string().optional(),
  city: z.string().trim().min(2).max(60).regex(/^[\p{L} .-]+$/u).optional().default('Ahmedabad'),
  history: z
    .array(z.object({
      role: z.enum(['user', 'assistant']),
      content: z.string().max(2000),
    }))
    .max(20)
    .optional()
    .default([]),
});

async function isPythonRagAvailable(): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 1500);
    const res = await fetch(`${RAG_SERVICE_URL}/health`, { signal: ctrl.signal });
    clearTimeout(timeout);
    const data = await res.json() as any;
    return data?.status === 'ok';
  } catch {
    return false;
  }
}

function generateTitle(message: string): string {
  const truncated = message.slice(0, 60).trim();
  return truncated.length < message.length ? truncated + '...' : truncated;
}

// -- POST /api/v1/ai/chat
async function saveExchange(sessionId: unknown, userMessage: string, reply: string): Promise<void> {
  try {
    await ChatSession.findByIdAndUpdate(sessionId, {
      $push: {
        messages: {
          $each: [
            { role: 'user', content: userMessage, createdAt: new Date() },
            { role: 'assistant', content: reply, createdAt: new Date() },
          ],
        },
      },
      lastMessageAt: new Date(),
    });
  } catch (err: any) {
    logger.warn(`Could not save chat history: ${err.message}`);
  }
}

export async function chat(req: Request, res: Response): Promise<void> {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: { code: 'INVALID_INPUT', message: 'Invalid request body', details: parsed.error.flatten() },
    });
    return;
  }

  const { message, history, sessionId, city } = parsed.data;
  const userId = req.user?.userId;
  logger.info(`AI chat: "${message.slice(0, 60)}" from ${req.ip} (user: ${userId || 'guest'})`);

  // Load or create session for authenticated users
  let session: any = null;
  let contextHistory = history;

  if (userId && sessionId && /^[a-f0-9]{24}$/i.test(sessionId)) {
    session = await ChatSession.findOne({ _id: sessionId, userId }).lean();
    if (session) {
      contextHistory = session.messages.slice(-20).map((m: any) => ({
        role: m.role,
        content: m.content,
      }));
    }
  }
  if (userId && !session) {
    session = await ChatSession.create({
      userId,
      title: generateTitle(message),
      messages: [],
      lastMessageAt: new Date(),
    });
  }

  if (!isAgentConfigured()) {
    res.status(503).json({
      success: false,
      error: { code: 'AI_UNAVAILABLE', message: 'The assistant is not configured on this server.' },
    });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (session) res.setHeader('X-Session-Id', session._id.toString());
  res.flushHeaders();

  const send = (payload: object) => {
    if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  // Stop generating (and paying for tokens) if the user closes the chat
  const abort = new AbortController();
  res.on('close', () => abort.abort());
  const timeout = setTimeout(() => abort.abort(), AGENT_TIMEOUT_MS);

  try {
    const { text, toolsUsed } = await runChatAgent({
      history: contextHistory,
      message,
      ctx: { userId, city },
      signal: abort.signal,
      emit: (event) => send(event.type === 'tool' ? { tool: { name: event.name, label: event.label } } : { content: event.content }),
    });
    if (toolsUsed.length) logger.info(`AI chat used tools: ${toolsUsed.join(', ')}`);
    if (!text.trim()) send({ error: 'I could not come up with an answer. Please rephrase your question.' });
    else if (session) await saveExchange(session._id, message, text);
  } catch (err: any) {
    if (!abort.signal.aborted || !res.writableEnded) {
      logger.error(`AI chat error: ${err?.status ?? ''} ${err?.message}`);
      send({
        error: abort.signal.aborted
          ? 'That took too long. Please try a shorter question.'
          : 'The assistant is unavailable right now. Please try again in a moment.',
      });
    }
  } finally {
    clearTimeout(timeout);
    send({ done: true });
    res.end();
  }
}

// -- GET /api/v1/ai/status
export async function aiStatus(_req: Request, res: Response): Promise<void> {
  const ragAvailable = await isPythonRagAvailable();
  const configured = isAgentConfigured();
  res.json({
    success: true,
    data: {
      available: configured,
      mode: configured ? 'agent (Groq tool calling)' : 'unavailable',
      model: env.GROQ_MODEL,
      // The Python RAG service ranks movie search results when it is running
      semanticSearch: ragAvailable ? 'python-rag (FAISS + BM25)' : 'mongo keyword search',
      ragService: ragAvailable,
      groqConfigured: configured,
    },
  });
}

// -- GET /api/v1/ai/sessions
export async function listSessions(req: Request, res: Response): Promise<void> {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Login required' } });
    return;
  }
  const sessions = await ChatSession.find({ userId })
    .sort({ lastMessageAt: -1 })
    .limit(50)
    .select('title lastMessageAt createdAt messages')
    .lean();
  res.json({
    success: true,
    data: {
      sessions: sessions.map((s: any) => ({
        id: s._id,
        title: s.title,
        lastMessageAt: s.lastMessageAt,
        createdAt: s.createdAt,
        messageCount: s.messages.length,
        preview: s.messages[s.messages.length - 1]?.content?.slice(0, 100) || '',
      })),
    },
  });
}

// -- GET /api/v1/ai/sessions/:id
export async function getSession(req: Request, res: Response): Promise<void> {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Login required' } });
    return;
  }
  const session = await ChatSession.findOne({ _id: req.params.id, userId }).lean();
  if (!session) {
    res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Session not found' } });
    return;
  }
  res.json({ success: true, data: { session } });
}

// -- DELETE /api/v1/ai/sessions/:id
export async function deleteSession(req: Request, res: Response): Promise<void> {
  const userId = req.user?.userId;
  if (!userId) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Login required' } });
    return;
  }
  await ChatSession.deleteOne({ _id: req.params.id, userId });
  res.json({ success: true, data: { message: 'Session deleted' } });
}
