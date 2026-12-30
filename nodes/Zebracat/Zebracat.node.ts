import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	sleepUnlessExecutionCancelled,
} from 'n8n-workflow';

import { authenticationProperty, nodeCredentials } from './Authentication';
import { videoFields, videoOperations } from './VideoDescription';
import type { Quote } from './GenericFunctions';
import {
	checkCredits,
	checkPrice,
	toVideo,
	usesAccount,
	zebracatApiRequest,
} from './GenericFunctions';

// Phases where the video changes on its own; every other phase waits for the user or has ended.
const MOVING = ['planning', 'generating', 'rendering'];
const ENDED_BADLY = ['failed', 'cancelled'];

/** Test seam: the wait loop sleeps through this, so the tests can skip real waiting. */
export const timing = {
	sleep: async (context: IExecuteFunctions, ms: number) =>
		sleepUnlessExecutionCancelled(context, ms),
};

function createBody(context: IExecuteFunctions, i: number, dryRun: boolean): IDataObject {
	const options = context.getNodeParameter('options', i, {}) as IDataObject;
	const videoOptions: IDataObject = {};
	for (const key of ['aspect', 'mediaType', 'language', 'quality'] as const) {
		if (options[key]) videoOptions[key === 'mediaType' ? 'media_type' : key] = options[key];
	}
	if (options.seconds) videoOptions.seconds = options.seconds;
	const body: IDataObject = {
		brief: context.getNodeParameter('brief', i) as string,
		input_kind: context.getNodeParameter('inputKind', i) as string,
		options: videoOptions,
		auto_generate: false,
	};
	if (options.voiceId) body.voice_id = options.voiceId;
	if (dryRun) body.dry_run = true;
	return body;
}

export class Zebracat implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Zebracat',
		name: 'zebracat',
		icon: { light: 'file:zebracat.svg', dark: 'file:zebracat.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Make AI videos with Zebracat: plan a video from an idea, a script or a link, read its price, then make it',
		defaults: {
			name: 'Zebracat',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: nodeCredentials,
		properties: [
			authenticationProperty,
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [{ name: 'Video', value: 'video' }],
				default: 'video',
			},
			...videoOperations,
			...videoFields,
		],
	};

	methods = {
		loadOptions: {
			async getMediaTypes(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const answer = await zebracatApiRequest.call(this, 'GET', '/video/types');
				const types = (answer.types ?? []) as IDataObject[];
				return types
					.filter((type) => type.available)
					.map((type) => ({
						name: type.paid_only ? `${type.label as string} (paid plans)` : (type.label as string),
						value: type.media_type as string,
					}));
			},
			async getLanguages(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const answer = await zebracatApiRequest.call(this, 'GET', '/video/languages');
				// The answer is keyed by voice row, so one language can appear more than once.
				const names = new Set<string>();
				for (const row of Object.values(answer) as IDataObject[]) {
					if (typeof row.language === 'string' && row.language) names.add(row.language);
				}
				return [...names]
					.sort()
					.map((name) => ({ name: name.charAt(0).toUpperCase() + name.slice(1), value: name }));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const operation = this.getNodeParameter('operation', i) as string;
				let result: IDataObject;

				if (operation === 'create') {
					const view = await zebracatApiRequest.call(
						this,
						'POST',
						'/videos',
						createBody(this, i, false),
					);
					result = toVideo(view);
				} else if (operation === 'quote') {
					const quoteFor = this.getNodeParameter('quoteFor', i) as string;
					if (quoteFor === 'brief') {
						result = await zebracatApiRequest.call(
							this,
							'POST',
							'/videos',
							createBody(this, i, true),
						);
					} else {
						const videoId = this.getNodeParameter('videoId', i) as string;
						result = await zebracatApiRequest.call(
							this,
							'GET',
							`/videos/${encodeURIComponent(videoId)}/quote`,
						);
					}
				} else if (operation === 'get') {
					const videoId = this.getNodeParameter('videoId', i) as string;
					result = toVideo(
						await zebracatApiRequest.call(this, 'GET', `/videos/${encodeURIComponent(videoId)}`),
					);
				} else if (operation === 'generate') {
					result = await generate(this, i);
				} else if (operation === 'wait') {
					result = await waitForVideo(this, i);
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`The operation "${operation}" is not known`,
						{
							itemIndex: i,
						},
					);
				}

				returnData.push({ json: result, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeApiError) {
					throw new NodeApiError(this.getNode(), error as unknown as JsonObject, { itemIndex: i });
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnData];
	}
}

async function generate(context: IExecuteFunctions, i: number): Promise<IDataObject> {
	const videoId = context.getNodeParameter('videoId', i) as string;
	const path = `/videos/${encodeURIComponent(videoId)}`;
	const view = await zebracatApiRequest.call(context, 'GET', path);

	if (view.phase !== 'plan_ready') {
		const why: Record<string, string> = {
			planning: 'Its plan is still being written. Add a Wait for Video step before this one.',
			needs_input: 'Its plan has a question for you. Answer it in Zebracat first.',
			generating: 'It is already being made.',
			rendering: 'It is already being made.',
			completed: 'It is already made.',
			failed: 'It failed.',
			cancelled: 'It was cancelled.',
		};
		throw new NodeOperationError(
			context.getNode(),
			`This video cannot be made now. ${why[view.phase as string] ?? `It is at the "${view.phase as string}" stage.`}`,
			{ itemIndex: i },
		);
	}

	const quote = view.quote as Quote | undefined;
	const price = usesAccount(context)
		? checkCredits(quote, context.getNodeParameter('maxCredits', i) as number)
		: checkPrice(quote, context.getNodeParameter('maxUsd', i) as number);
	if (!price.ok) {
		throw new NodeOperationError(context.getNode(), `${price.reason} Nothing was spent.`, {
			itemIndex: i,
		});
	}

	const rev = (view.plan_summary as IDataObject | undefined)?.rev;
	// rev films exactly the plan that was priced (409 if it changed); the key makes a retry of this step safe.
	const started = await zebracatApiRequest.call(
		context,
		'POST',
		`${path}/generate`,
		rev === undefined ? {} : { rev },
		undefined,
		{ 'Idempotency-Key': `n8n-generate-${videoId}-${String(rev)}` },
	);
	return toVideo({ ...view, ...started });
}

async function waitForVideo(context: IExecuteFunctions, i: number): Promise<IDataObject> {
	const videoId = context.getNodeParameter('videoId', i) as string;
	const until = context.getNodeParameter('waitUntil', i) as string;
	const timeoutMinutes = context.getNodeParameter('timeoutMinutes', i) as number;
	const deadline = Date.now() + timeoutMinutes * 60_000;
	const path = `/videos/${encodeURIComponent(videoId)}`;

	for (;;) {
		const view = await zebracatApiRequest.call(context, 'GET', path);
		const phase = view.phase as string;
		const settled = until === 'planReady' ? phase !== 'planning' : !MOVING.includes(phase);
		if (settled) {
			if (ENDED_BADLY.includes(phase)) {
				const video = toVideo(view);
				throw new NodeOperationError(
					context.getNode(),
					`The video ${phase === 'failed' ? 'failed' : 'was cancelled'}: ${String(video.error ?? phase)}`,
					{
						itemIndex: i,
						description: `Open it in Zebracat to see why: ${String(video.editorUrl ?? 'https://studio.zebracat.ai')}`,
					},
				);
			}
			return toVideo(view);
		}
		const remaining = deadline - Date.now();
		if (remaining <= 0) {
			throw new NodeOperationError(
				context.getNode(),
				`The video is still at the "${phase}" stage after ${timeoutMinutes} minutes. It keeps going; wait for it again in a later step.`,
				{ itemIndex: i },
			);
		}
		const pollSeconds = Number(view.poll_after_s) || 15;
		await timing.sleep(context, Math.min(Math.max(pollSeconds, 2) * 1000, remaining));
	}
}
