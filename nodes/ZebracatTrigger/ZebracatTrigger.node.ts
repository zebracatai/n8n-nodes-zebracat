import { createHmac, timingSafeEqual } from 'crypto';
import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';

import { authenticationProperty, nodeCredentials } from '../Zebracat/Authentication';
import { zebracatApiRequest } from '../Zebracat/GenericFunctions';

/** Zebracat signs each delivery attempt when it sends it, so an older signature is a replay. */
export const MAX_AGE_SECONDS = 300;

/**
 * Whether a delivery carries Zebracat's signature, made in the last five minutes: hex HMAC-SHA256 of
 * "{X-Webhook-Id}.{X-Webhook-Timestamp}.{raw body}" keyed with the webhook's secret.
 */
export function isSignedBy(
	secret: string,
	headers: Record<string, string | string[] | undefined>,
	rawBody: Buffer | string,
	nowSeconds: number = Date.now() / 1000,
): boolean {
	const signature = headers['x-webhook-signature-timestamped'];
	const id = headers['x-webhook-id'];
	const timestamp = headers['x-webhook-timestamp'];
	if (
		!secret ||
		typeof signature !== 'string' ||
		typeof id !== 'string' ||
		typeof timestamp !== 'string'
	) {
		return false;
	}
	const sentAt = Number(timestamp);
	if (!Number.isFinite(sentAt) || Math.abs(nowSeconds - sentAt) > MAX_AGE_SECONDS) return false;
	const expected = createHmac('sha256', secret)
		.update(`${id}.${timestamp}.`)
		.update(rawBody)
		.digest('hex');
	const given = Buffer.from(signature);
	const wanted = Buffer.from(expected);
	return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export class ZebracatTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Zebracat Trigger',
		name: 'zebracatTrigger',
		icon: { light: 'file:zebracat.svg', dark: 'file:zebracat.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["events"].join(", ")}}',
		description: 'Starts the workflow when a Zebracat video is planned, finished or failed',
		defaults: {
			name: 'Zebracat Trigger',
		},
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: nodeCredentials,
		webhooks: [
			{
				name: 'default',
				httpMethod: 'POST',
				responseMode: 'onReceived',
				path: 'webhook',
			},
		],
		properties: [
			authenticationProperty,
			{
				displayName: 'Events',
				name: 'events',
				type: 'multiOptions',
				required: true,
				options: [
					{
						name: 'API Balance Low',
						value: 'credit.low',
						description: 'Your API balance dropped below $5',
					},
					{
						name: 'Video Failed',
						value: 'video.failed',
					},
					{
						name: 'Video Finished',
						value: 'video.completed',
						description: 'The MP4 is ready to download',
					},
					{
						name: 'Video Generating',
						value: 'video.generating',
						description: 'Making the video started',
					},
					{
						name: 'Video Plan Has a Question',
						value: 'video.needs_input',
					},
					{
						name: 'Video Plan Ready',
						value: 'video.plan_ready',
						description: 'A plan is written and priced',
					},
				],
				default: ['video.completed'],
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (staticData.webhookId === undefined) return false;
				const webhookUrl = this.getNodeWebhookUrl('default');
				// GET /webhooks answers a plain array.
				const list = (await zebracatApiRequest.call(
					this,
					'GET',
					'/webhooks',
				)) as unknown as IDataObject[];
				const found = list.find(
					(hook) => hook.id === staticData.webhookId && hook.url === webhookUrl,
				);
				if (!found) {
					delete staticData.webhookId;
					delete staticData.webhookSecret;
					return false;
				}
				return true;
			},
			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default') as string;
				const events = this.getNodeParameter('events') as string[];
				const hook = await zebracatApiRequest.call(this, 'POST', '/webhooks', {
					url: webhookUrl,
					name: 'n8n',
					events,
				});
				// Without its secret no delivery could be checked, so the trigger would accept none.
				if (hook.id === undefined || typeof hook.secret !== 'string' || !hook.secret) return false;
				const staticData = this.getWorkflowStaticData('node');
				staticData.webhookId = hook.id;
				staticData.webhookSecret = hook.secret;
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				const staticData = this.getWorkflowStaticData('node');
				if (staticData.webhookId !== undefined) {
					try {
						await zebracatApiRequest.call(
							this,
							'DELETE',
							`/webhooks/${String(staticData.webhookId)}`,
						);
					} catch (error) {
						// Already removed on the Developers page is the state we want.
						if ((error as { httpCode?: string }).httpCode !== '404') return false;
					}
					delete staticData.webhookId;
					delete staticData.webhookSecret;
				}
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const request = this.getRequestObject();
		const secret = this.getWorkflowStaticData('node').webhookSecret;
		const raw = request.rawBody ?? JSON.stringify(request.body);
		if (typeof secret !== 'string' || !isSignedBy(secret, request.headers, raw)) {
			const response = this.getResponseObject();
			response.status(401).send('Signature does not match').end();
			return { noWebhookResponse: true };
		}
		const body = this.getBodyData();
		return { workflowData: [this.helpers.returnJsonArray(body)] };
	}
}
