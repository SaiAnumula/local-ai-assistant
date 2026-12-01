import { createInterface } from 'node:readline';
import { createAgentSession, DefaultResourceLoader, ModelRuntime, SessionManager, SettingsManager } from '@earendil-works/pi-coding-agent';

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })[Symbol.asyncIterator]();
const send = (message) => process.stdout.write(JSON.stringify(message) + '\n');
async function read() {
    const line = await lines.next();
    return line.done ? null : JSON.parse(line.value);
}
const {baseUrl, model, context, maxTokens, cwd, system, tools, deadline} = await read();
const endpoint = new URL(baseUrl + '/chat/completions');
if (endpoint.protocol !== 'http:' || endpoint.hostname !== '127.0.0.1') throw Error('Loopback required');
let requests = [];
let attempted = [];
let upstreamUsage = [];
let temperature;
const fetchModel = globalThis.fetch;
globalThis.fetch = async (request, opts) => {
    const url = new URL(typeof request === 'string' || request instanceof URL ? request : request.url);
    if (url.href !== endpoint.href || opts?.method !== 'POST') throw Error('Unexpected outbound request');
    const body = JSON.parse(opts.body);
    const names = (body.tools ?? []).map((tool) => tool.function.name).sort();
    if (body.model !== model || JSON.stringify(names) !== JSON.stringify(tools.map((tool) => tool.name).sort())) {
        throw Error('Unexpected model or tool set on wire');
    }
    if (requests.length >= 10) throw Error('Model request limit reached');
    if (temperature !== undefined) body.temperature = temperature;
    body.max_tokens = maxTokens;
    delete body.max_completion_tokens;
    requests.push({model: body.model, tools: names, stream: body.stream, temperature: body.temperature,
        max_tokens: body.max_tokens, system_chars: body.messages[0]?.content?.length});
    return fetchModel(request, { ...opts, body: JSON.stringify(body), redirect: 'error' });
};
const agentDir = cwd + '/pi';
const settingsManager = SettingsManager.inMemory({compaction: {enabled: false}, retry: {enabled: false}});
const loader = new DefaultResourceLoader({cwd, agentDir, settingsManager,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noContextFiles: true,
    appendSystemPrompt: [system]});
await loader.reload();
const modelRuntime = await ModelRuntime.create({authPath: agentDir + '/auth.json', modelsPath: agentDir + '/models.json'});
modelRuntime.registerProvider('local-bench', {
    api: 'openai-completions', baseUrl, apiKey: 'local-bench',
    models: [{id: model, name: model, reasoning: false, input: ['text'],
        cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0}, contextWindow: context, maxTokens,
        compat: {supportsStore: false, supportsDeveloperRole: false, supportsReasoningEffort: false,
            supportsUsageInStreaming: true, maxTokensField: 'max_tokens'}}],
});
const customTools = tools.map(({name, description, parameters}) => ({
    name, label: name, description, parameters, executionMode: 'sequential',
    execute: async (_toolId, args) => {
        send({tool: name, args});
        const reply = await read();
        if (typeof reply?.result !== 'string') throw Error('Missing fixture result');
        return {content: [{type: 'text', text: reply.result}], details: {}};
    }
}));
const {session} = await createAgentSession({cwd, agentDir, modelRuntime, resourceLoader: loader,
    sessionManager: SessionManager.inMemory(), settingsManager, thinkingLevel: 'off',
    model: modelRuntime.getModel('local-bench', model),
    tools: tools.map((tool) => tool.name), customTools});
if (JSON.stringify(session.getActiveToolNames().sort()) !== JSON.stringify(tools.map((t) => t.name).sort())) {
    throw Error('Unexpected Pi tools');
}
session.subscribe((event) => {
    if (event.type === 'message_end' && event.message.role === 'assistant') {
        attempted.push(...event.message.content.filter((part) => part.type === 'toolCall').map((part) => part.name));
        if (event.message.usage) upstreamUsage.push(event.message.usage);
    }
});
send({ready: true, systemPrompt: session.systemPrompt});
try {
    for (let turn; (turn = await read()) !== null;) {
        requests = [];
        attempted = [];
        upstreamUsage = [];
        temperature = turn.temperature;
        const timeout = setTimeout(() => process.exit(124), deadline * 1000);
        try {
            await session.prompt(turn.prompt);
            const last = session.messages.findLast((message) => message.role === 'assistant');
            const text = (last?.content ?? []).filter((part) => part.type === 'text').map((part) => part.text).join('');
            send({text, stop: last?.stopReason, error: last?.errorMessage, attempted, requests, upstreamUsage});
        } finally {
            clearTimeout(timeout);
        }
    }
} finally {
    session.dispose();
}
