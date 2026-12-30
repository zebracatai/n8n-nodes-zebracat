'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHmac } = require('node:crypto');

const { Zebracat, timing } = require('../dist/nodes/Zebracat/Zebracat.node.js');
const {
	ZebracatTrigger,
	isSignedBy,
} = require('../dist/nodes/ZebracatTrigger/ZebracatTrigger.node.js');
const {
	checkCredits,
	checkPrice,
	describeError,
} = require('../dist/nodes/Zebracat/GenericFunctions.js');
const { ZebracatApi } = require('../dist/credentials/ZebracatApi.credentials.js');
const { ZebracatOAuth2Api } = require('../dist/credentials/ZebracatOAuth2Api.credentials.js');
const { NodeApiError, NodeHelpers, NodeOperationError } = require('n8n-workflow');

timing.sleep = async () => {};

const API = 'https://api.zebracat.ai/api/v1/public';
const TASK = '6f1c0d2e9b8a4c7d8e9f0a1b2c3d4e5f';

const planReady = (quote) => ({
	task_id: TASK,
	status: 'pending',
	phase: 'plan_ready',
	project_id: 25330,
	plan_summary: { title: 'How bees make honey', seconds: 30, rev: 3 },
	quote: { usd: '1.50', credits: 150, sufficient: true, ...quote },
	links: { editor: 'https://studio.zebracat.ai/storyboard/25330' },
	poll_after_s: null,
});

/** An n8n execute context: parameters per call, and the API answers in order. */
function context(params, answers, { continueOnFail = false } = {}) {
	const calls = [];
	return {
		calls,
		getInputData: () => [{ json: {} }],
		getNodeParameter: (name, _i, fallback) => (name in params ? params[name] : fallback),
		getNode: () => ({
			name: 'Zebracat',
			type: 'n8n-nodes-zebracat.zebracat',
			typeVersion: 1,
			parameters: {},
		}),
		continueOnFail: () => continueOnFail,
		helpers: {
			httpRequestWithAuthentication: async (credential, options) => {
				calls.push({ credential, ...options });
				const answer = answers.shift();
				if (answer instanceof Error) throw answer;
				return answer;
			},
		},
	};
}

const run = (params, answers, opts) => {
	const ctx = context(params, answers, opts);
	return new Zebracat().execute
		.call(ctx)
		.then((out) => ({ out: out[0].map((item) => item.json), calls: ctx.calls }));
};

test('Create plans the video without spending', async () => {
	const { out, calls } = await run(
		{
			operation: 'create',
			brief: 'How bees make honey',
			inputKind: 'idea',
			options: { aspect: 'vertical', seconds: 30, mediaType: 'ai_video' },
		},
		[{ task_id: TASK, status: 'pending', phase: 'planning', poll_after_s: 5, links: {} }],
	);
	assert.equal(calls[0].credential, 'zebracatApi');
	assert.equal(calls[0].method, 'POST');
	assert.equal(calls[0].url, `${API}/videos`);
	assert.deepEqual(calls[0].body, {
		brief: 'How bees make honey',
		input_kind: 'idea',
		options: { aspect: 'vertical', seconds: 30, media_type: 'ai_video' },
		auto_generate: false,
	});
	assert.equal(out[0].id, TASK);
	assert.equal(out[0].phase, 'planning');
});

test('Quote for a brief asks for an estimate and creates nothing', async () => {
	const { calls } = await run(
		{
			operation: 'quote',
			quoteFor: 'brief',
			brief: 'How bees make honey',
			inputKind: 'idea',
			options: {},
		},
		[{ basis: 'estimate', usd: '1.20', credits: 120 }],
	);
	assert.equal(calls[0].body.dry_run, true);
	assert.equal(calls[0].body.auto_generate, false);
});

test('Quote for a planned video reads its exact price', async () => {
	const { out, calls } = await run({ operation: 'quote', quoteFor: 'video', videoId: TASK }, [
		{ basis: 'plan', usd: '1.50' },
	]);
	assert.equal(calls[0].method, 'GET');
	assert.equal(calls[0].url, `${API}/videos/${TASK}/quote`);
	assert.equal(out[0].usd, '1.50');
});

test('Generate films the priced plan version when the price is within the limit', async () => {
	const { out, calls } = await run({ operation: 'generate', videoId: TASK, maxUsd: 2 }, [
		planReady(),
		{ task_id: TASK, phase: 'generating', status: 'processing' },
	]);
	assert.equal(calls[1].url, `${API}/videos/${TASK}/generate`);
	assert.deepEqual(calls[1].body, { rev: 3 });
	assert.equal(calls[1].headers['Idempotency-Key'], `n8n-generate-${TASK}-3`);
	assert.equal(out[0].phase, 'generating');
});

test('Generate spends nothing when the price is over the limit', async () => {
	await assert.rejects(
		run({ operation: 'generate', videoId: TASK, maxUsd: 1 }, [planReady()]),
		/over your limit of \$1\.00\. Nothing was spent/,
	);
});

test('Generate refuses a video that is still planning', async () => {
	await assert.rejects(
		run({ operation: 'generate', videoId: TASK, maxUsd: 5 }, [
			{ task_id: TASK, phase: 'planning' },
		]),
		/still being written/,
	);
});

test('Wait reads the video until the plan is ready', async () => {
	const { out, calls } = await run(
		{ operation: 'wait', videoId: TASK, waitUntil: 'planReady', timeoutMinutes: 5 },
		[
			{ task_id: TASK, phase: 'planning', poll_after_s: 5 },
			{ task_id: TASK, phase: 'planning', poll_after_s: 5 },
			planReady(),
		],
	);
	assert.equal(calls.length, 3);
	assert.equal(out[0].phase, 'plan_ready');
	assert.equal(out[0].priceUsd, '1.50');
	assert.equal(out[0].planVersion, 3);
});

test('Wait for the finished video returns the MP4 link', async () => {
	const { out } = await run(
		{ operation: 'wait', videoId: TASK, waitUntil: 'finished', timeoutMinutes: 5 },
		[
			{ task_id: TASK, phase: 'generating', poll_after_s: 20 },
			{ task_id: TASK, phase: 'rendering', poll_after_s: 10 },
			{ task_id: TASK, phase: 'completed', video_url: 'https://cdata.zebracat.ai/video.mp4' },
		],
	);
	assert.equal(out[0].videoUrl, 'https://cdata.zebracat.ai/video.mp4');
});

test('Wait fails the step when the video failed', async () => {
	await assert.rejects(
		run({ operation: 'wait', videoId: TASK, waitUntil: 'finished', timeoutMinutes: 5 }, [
			{
				task_id: TASK,
				phase: 'failed',
				error: { code: 'render_failed', message: 'Rendering failed.' },
			},
		]),
		/The video failed: Rendering failed\./,
	);
});

test('A rejected key gives the next step, and continue-on-fail keeps the workflow going', async () => {
	const rejected = Object.assign(new Error('Request failed with status code 401'), {
		response: { status: 401, data: { error: 'Invalid API key.', code: 'authentication_failed' } },
	});
	const { out } = await run({ operation: 'get', videoId: TASK }, [rejected], {
		continueOnFail: true,
	});
	assert.match(out[0].error, /did not accept this API key.*studio\.zebracat\.ai\/developers/);
});

test('A 401 that n8n already wrapped still gets the next step', async () => {
	const node = {
		name: 'Zebracat',
		type: 'n8n-nodes-zebracat.zebracat',
		typeVersion: 1,
		parameters: {},
	};
	const wrapped = new NodeApiError(node, {
		message: 'Request failed with status code 401',
		httpCode: '401',
		response: { status: 401, data: { error: 'Invalid API key.', code: 'authentication_failed' } },
	});
	await assert.rejects(run({ operation: 'get', videoId: TASK }, [wrapped]), (error) => {
		assert.ok(error instanceof NodeApiError);
		assert.match(error.message, /did not accept this API key/);
		assert.equal(String(error.httpCode), '401');
		return true;
	});
});

test('An API error shows its own text and hint', () => {
	const error = {
		response: {
			status: 422,
			data: { error: 'seconds is too long.', hint: 'Your plan allows 120.' },
		},
	};
	assert.deepEqual(describeError(error), {
		status: 422,
		message: 'seconds is too long. Your plan allows 120.',
	});
});

test('checkPrice rounds the limit down, never up', () => {
	assert.equal(checkPrice({ usd: '3.00', credits: 300, sufficient: true }, 2.999).ok, false);
	assert.equal(checkPrice({ usd: '2.30', credits: 230, sufficient: true }, 2.3).ok, true);
});

test('checkPrice never treats an unknown price as free', () => {
	assert.equal(checkPrice({ usd: '0', credits: 100, sufficient: true }, 5).ok, false);
	assert.equal(checkPrice({ usd: null, credits: 100, sufficient: true }, 5).ok, false);
	assert.equal(checkPrice({ usd: '2.00', credits: 200, sufficient: false }, 5).ok, false);
	assert.equal(checkPrice({ usd: '2.00', credits: 200, sufficient: true }, 2).ok, true);
});

test('The trigger checks the timestamped signature', () => {
	const secret = 'whsec-test';
	const body = JSON.stringify({ event: 'video.completed', data: { task_id: TASK } });
	const headers = { 'x-webhook-id': 'abc', 'x-webhook-timestamp': '1765900000' };
	headers['x-webhook-signature-timestamped'] = createHmac('sha256', secret)
		.update(`abc.1765900000.${body}`)
		.digest('hex');
	const now = 1765900060;
	assert.equal(isSignedBy(secret, headers, Buffer.from(body), now), true);
	assert.equal(isSignedBy(secret, headers, Buffer.from(body.replace(TASK, 'other')), now), false);
	assert.equal(isSignedBy('whsec-other', headers, Buffer.from(body), now), false);
	assert.equal(isSignedBy('', headers, Buffer.from(body), now), false);
	assert.equal(isSignedBy(secret, { 'x-webhook-id': 'abc' }, Buffer.from(body), now), false);
	// A correct signature replayed ten minutes later is refused.
	assert.equal(isSignedBy(secret, headers, Buffer.from(body), now + 600), false);
});

test('The trigger refuses deliveries when it holds no secret', async () => {
	let status;
	const hook = {
		getRequestObject: () => ({
			headers: {},
			body: { event: 'video.completed' },
			rawBody: Buffer.from('{}'),
		}),
		getWorkflowStaticData: () => ({}),
		getResponseObject: () => ({
			status(code) {
				status = code;
				return this;
			},
			send() {
				return this;
			},
			end() {},
		}),
		getBodyData: () => ({ event: 'video.completed' }),
		helpers: { returnJsonArray: (x) => [{ json: x }] },
	};
	const result = await new ZebracatTrigger().webhook.call(hook);
	assert.equal(status, 401);
	assert.deepEqual(result, { noWebhookResponse: true });
});

test('The trigger registers its URL for the chosen events and keeps the secret', async () => {
	const staticData = {};
	const calls = [];
	const hooks = {
		getNodeWebhookUrl: () => 'https://n8n.example.com/webhook/zc',
		getNodeParameter: () => ['video.completed', 'video.failed'],
		getWorkflowStaticData: () => staticData,
		getNode: () => ({ name: 'Zebracat Trigger' }),
		helpers: {
			httpRequestWithAuthentication: async (_c, options) => {
				calls.push(options);
				return options.method === 'POST'
					? { id: 7, secret: 'whsec-abc', url: options.body.url }
					: {};
			},
		},
	};
	const methods = new ZebracatTrigger().webhookMethods.default;
	assert.equal(await methods.create.call(hooks), true);
	assert.deepEqual(calls[0].body, {
		url: 'https://n8n.example.com/webhook/zc',
		name: 'n8n',
		events: ['video.completed', 'video.failed'],
	});
	assert.equal(staticData.webhookSecret, 'whsec-abc');
	assert.equal(await methods.delete.call(hooks), true);
	assert.equal(calls[1].method, 'DELETE');
	assert.equal(calls[1].url, `${API}/webhooks/7`);
	assert.equal(staticData.webhookId, undefined);
});

const ACCOUNT = { authentication: 'oAuth2' };
const accountPlan = (quote) =>
	planReady({ pool: 'account', usd: null, plan: { media_type: 'ai_video' }, ...quote });
const refused = (status, data) =>
	Object.assign(new Error(`Request failed with status code ${status}`), {
		response: { status, data },
	});

test('A workflow saved before the choice existed keeps its API key', () => {
	for (const node of [new Zebracat(), new ZebracatTrigger()]) {
		const { properties, credentials } = node.description;
		const saved = { resource: 'video', operation: 'generate', videoId: TASK, maxUsd: 5 };
		const filled = NodeHelpers.getNodeParameters(
			properties,
			saved,
			true,
			false,
			null,
			node.description,
		);
		assert.equal(filled.authentication, 'apiKey');
		assert.deepEqual(
			credentials
				.filter((c) => c.displayOptions.show.authentication.includes(filled.authentication))
				.map((c) => c.name),
			['zebracatApi'],
		);
		if (node instanceof Zebracat) {
			assert.equal(filled.maxUsd, 5);
			assert.equal(filled.maxCredits, undefined);
		}
	}
});

test('The API key credential still sends X-API-KEY', () => {
	const credential = new ZebracatApi();
	assert.equal(credential.name, 'zebracatApi');
	assert.deepEqual(credential.authenticate.properties.headers, {
		'X-API-KEY': '={{$credentials.apiKey}}',
	});
});

test('The account credential lets n8n register itself and asks for no posting right', () => {
	const credential = new ZebracatOAuth2Api();
	const value = Object.fromEntries(credential.properties.map((p) => [p.name, p.default]));
	assert.deepEqual(credential.extends, ['oAuth2Api']);
	assert.equal(credential.dynamicClientRegistration, true);
	assert.equal(value.serverUrl, 'https://api.zebracat.ai');
	assert.equal(value.grantType, 'pkce');
	assert.equal(value.scope, 'video:read video:write account:read');
	// Nothing to fill in: n8n shows Connect and what the sign-in spends.
	assert.ok(credential.properties.every((p) => ['hidden', 'notice'].includes(p.type)));
});

test('Every operation uses the account sign-in when it is chosen', async () => {
	const brief = { brief: 'Bees', inputKind: 'idea', options: {} };
	const cases = [
		[{ operation: 'create', ...brief }, [{ task_id: TASK, phase: 'planning' }]],
		[{ operation: 'quote', quoteFor: 'brief', ...brief }, [{ credits: 120 }]],
		[{ operation: 'quote', quoteFor: 'video', videoId: TASK }, [{ credits: 150 }]],
		[{ operation: 'get', videoId: TASK }, [accountPlan()]],
		[
			{ operation: 'wait', videoId: TASK, waitUntil: 'planReady', timeoutMinutes: 5 },
			[accountPlan()],
		],
		[
			{ operation: 'generate', videoId: TASK, maxCredits: 150 },
			[accountPlan(), { task_id: TASK, phase: 'generating' }],
		],
	];
	for (const [params, answers] of cases) {
		const expected = answers.length;
		const { calls } = await run({ ...ACCOUNT, ...params }, answers);
		assert.equal(calls.length, expected);
		assert.ok(calls.every((call) => call.credential === 'zebracatOAuth2Api'));
	}
});

test('Generate with an account holds the price to the limit in credits', async () => {
	await assert.rejects(
		run({ ...ACCOUNT, operation: 'generate', videoId: TASK, maxCredits: 149 }, [accountPlan()]),
		/The price, 150 credits, is over your limit of 149\. Nothing was spent/,
	);
});

test('checkCredits never treats an unknown price or balance as fine', () => {
	const quote = { usd: null, credits: 100, sufficient: true, plan: { media_type: 'ai_video' } };
	assert.equal(checkCredits(quote, 100).ok, true);
	assert.equal(checkCredits(undefined, 100).ok, false);
	assert.equal(checkCredits(quote, NaN).ok, false);
	assert.equal(checkCredits({ ...quote, credits: null }, 100).ok, false);
	assert.equal(checkCredits({ ...quote, credits: 0 }, 100).ok, false);
	assert.equal(checkCredits({ ...quote, sufficient: null }, 100).ok, false);
	assert.match(checkCredits({ ...quote, sufficient: false }, 100).reason, /studio.*\/upgrade/);
	const stock = { ...quote, credits: 0, plan: { media_type: 'stock_video' } };
	assert.equal(checkCredits(stock, 0).ok, true);
});

// What the API answers for a plan with no length: 0 credits, which any balance covers.
const noLength = (media_type, pool) => ({
	pool,
	credits: 0,
	usd: pool === 'account' ? null : '0.00',
	basis: 'estimate',
	available: 500,
	sufficient: true,
	plan: { rev: 3, media_type, seconds: null, provisional: true },
});

for (const type of ['ai_video', 'motion_graphics', 'animation_3d']) {
	test(`Generate refuses ${type} quoted at 0 because its length is unknown`, async () => {
		const started = { task_id: TASK, phase: 'generating' };
		const generate = { operation: 'generate', videoId: TASK };
		await assert.rejects(
			run({ ...generate, maxUsd: 5 }, [planReady(noLength(type, 'api_dollar')), started]),
			/no price yet.*Length \(Seconds\).*Nothing was spent/,
		);
		await assert.rejects(
			run({ ...ACCOUNT, ...generate, maxCredits: 500 }, [
				planReady(noLength(type, 'account')),
				started,
			]),
			/no price yet.*Length \(Seconds\).*Nothing was spent/,
		);
	});
}

test('A price of 0 passes when the video really is free', () => {
	const free = (pool, plan) => ({ ...noLength('stock', pool), plan });
	for (const plan of [
		{ media_type: 'stock', seconds: null },
		{ media_type: 'motion_graphics', seconds: 15 },
	]) {
		assert.equal(checkPrice(free('api_dollar', plan), 0).ok, true);
		assert.equal(checkCredits(free('account', plan), 0).ok, true);
	}
});

test('Account errors name the credential, the plan and the missing right, never the API key', () => {
	const text = (status, data) => describeError(refused(status, data), true).message;
	assert.match(text(401, { error: 'Invalid token.' }), /sign-in has ended.*connect it again/);
	assert.equal(
		text(402, { error: 'This costs 180 credits.', hint: 'Upgrade at https://example.com.' }),
		'This costs 180 credits. Upgrade at https://example.com.',
	);
	assert.match(text(402, {}), /credits do not cover this\. Get more at .*\/upgrade\.$/);
	assert.match(text(403, { error: 'insufficient_scope' }), /may not create videos.*allow it/);
	assert.equal(text(422, { error: 'seconds is too long.' }), 'seconds is too long.');
});

test('An API key error keeps its own text', () => {
	assert.match(describeError(refused(402, {})).message, /API balance does not cover this/);
	assert.match(describeError(refused(401, {})).message, /did not accept this API key/);
});

test('A sign-in n8n cannot renew keeps the text n8n gives it', async () => {
	const ended = new NodeOperationError(
		{ name: 'Zebracat' },
		'The credential "Mine" needs to be reconnected.',
		{ description: 'Open the credential and reconnect it to continue.' },
	);
	await assert.rejects(
		run({ ...ACCOUNT, operation: 'get', videoId: TASK }, [ended]),
		(error) =>
			error.message === 'The credential "Mine" needs to be reconnected.' &&
			error.description === 'Open the credential and reconnect it to continue.',
	);
});

test('The trigger registers and removes its webhook with the chosen sign-in', async () => {
	for (const [authentication, credential] of [
		['apiKey', 'zebracatApi'],
		['oAuth2', 'zebracatOAuth2Api'],
	]) {
		const used = [];
		const staticData = {};
		const params = { authentication, events: ['video.completed'] };
		const url = 'https://n8n.example.com/webhook/zc';
		const hooks = {
			getNodeWebhookUrl: () => url,
			getNodeParameter: (name) => params[name],
			getWorkflowStaticData: () => staticData,
			getNode: () => ({ name: 'Zebracat Trigger' }),
			helpers: {
				httpRequestWithAuthentication: async (name, options) => {
					used.push(name);
					if (options.method === 'GET') return [{ id: 7, url }];
					return options.method === 'POST' ? { id: 7, secret: 'whsec-abc' } : {};
				},
			},
		};
		const methods = new ZebracatTrigger().webhookMethods.default;
		assert.equal(await methods.create.call(hooks), true);
		assert.equal(await methods.checkExists.call(hooks), true);
		assert.equal(await methods.delete.call(hooks), true);
		assert.deepEqual(used, [credential, credential, credential]);
	}
});
