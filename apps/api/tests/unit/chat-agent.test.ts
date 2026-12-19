import { beforeEach, describe, expect, it, vi } from 'vitest';

const runTool = vi.fn();
vi.mock('../../src/services/chat/chat-tools.js', () => ({
  runTool: (...args: unknown[]) => runTool(...args),
  toolDefinitions: () => [{ type: 'function', function: { name: 'get_showtimes', description: '', parameters: {} } }],
  toolLabel: (name: string) => `label:${name}`,
}));

const { runChatAgent, buildSystemPrompt } = await import('../../src/services/chat/chat-agent.service.js');

type Delta = { finish?: 'length'; content?: string; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[] };

/** Fake Groq client: each create() call replays the next scripted list of deltas as a stream. */
function fakeClient(rounds: (Delta[] | Error)[]) {
  const requests: any[] = [];
  const create = vi.fn(async (body: any) => {
    requests.push(structuredClone(body));
    const round = rounds.shift();
    if (!round) throw new Error('unexpected extra round');
    if (round instanceof Error) throw round;
    return (async function* () {
      for (const { finish, ...delta } of round) yield { choices: [{ delta, finish_reason: finish ?? null }] };
    })();
  });
  return { client: { chat: { completions: { create } } } as any, requests, create };
}

const ctx = { city: 'Ahmedabad' };

beforeEach(() => runTool.mockReset());

describe('chat agent loop', () => {
  it('runs a streamed tool call, feeds the result back, then streams the answer', async () => {
    runTool.mockResolvedValue({ shows: [{ time: '07:00 PM', link: '/book/abc' }] });
    const { client, requests } = fakeClient([
      [
        { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'get_showtimes', arguments: '{"movie":' } }] },
        { tool_calls: [{ index: 0, function: { arguments: '"Ghost"}' } }] },
      ],
      [{ content: 'At ' }, { content: '[07:00 PM](/book/abc)' }],
    ]);
    const events: unknown[] = [];

    const result = await runChatAgent({ history: [], message: 'when?', ctx, emit: (e) => events.push(e), client });

    expect(runTool).toHaveBeenCalledWith('get_showtimes', '{"movie":"Ghost"}', ctx);
    expect(result).toEqual({ text: 'At [07:00 PM](/book/abc)', toolsUsed: ['get_showtimes'] });
    expect(events).toEqual([
      { type: 'tool', name: 'get_showtimes', label: 'label:get_showtimes' },
      { type: 'content', content: 'At ' },
      { type: 'content', content: '[07:00 PM](/book/abc)' },
    ]);
    // Round 2 carries the assistant tool call and the tool result
    const msgs = requests[1].messages;
    expect(msgs.at(-2)).toMatchObject({ role: 'assistant', tool_calls: [{ id: 'call_1', function: { name: 'get_showtimes' } }] });
    expect(msgs.at(-1)).toEqual({ role: 'tool', tool_call_id: 'call_1', content: JSON.stringify({ shows: [{ time: '07:00 PM', link: '/book/abc' }] }) });
  });

  it('retries once when Groq rejects a malformed tool call', async () => {
    const bad = Object.assign(new Error('400 tool_use_failed'), { status: 400 });
    const { client, create } = fakeClient([bad, [{ content: 'ok' }]]);
    const result = await runChatAgent({ history: [], message: 'hi', ctx, emit: () => {}, client });
    expect(result.text).toBe('ok');
    expect(create).toHaveBeenCalledTimes(2);
  });

  it('stops offering tools on the last round so a looping model must answer', async () => {
    runTool.mockResolvedValue({});
    const loop: Delta[] = [{ tool_calls: [{ index: 0, id: 'c', function: { name: 'get_showtimes', arguments: '{}' } }] }];
    const { client, requests } = fakeClient([loop, loop, loop, loop, [{ content: 'done' }]]);
    const result = await runChatAgent({ history: [], message: 'x', ctx, emit: () => {}, client });
    expect(result.text).toBe('done');
    expect(requests).toHaveLength(5);
    expect(requests[4].tools).toBeUndefined();
    expect(runTool).toHaveBeenCalledTimes(4);
  });

  it('marks an answer cut off by the token limit instead of ending mid-link', async () => {
    const events: any[] = [];
    const { client } = fakeClient([[{ content: '[10:30 PM](/book/68c7' }, { finish: 'length' }]]);
    const result = await runChatAgent({ history: [], message: 'x', ctx, emit: (e) => events.push(e), client });
    expect(result.text).toMatch(/Answer shortened/);
    expect(events.at(-1).content).toMatch(/Answer shortened/);
  });

  it('puts today, the booking window and the city in the system prompt', () => {
    const prompt = buildSystemPrompt({ city: 'Ahmedabad' });
    expect(prompt).toMatch(/city is Ahmedabad/);
    expect(prompt).toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(prompt).toMatch(/a guest/);
    expect(buildSystemPrompt({ city: 'Ahmedabad', userId: 'u' })).toMatch(/signed in/);
  });
});
