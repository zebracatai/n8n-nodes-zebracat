import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	IWebhookFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeOperationError } from 'n8n-workflow';

export const API_BASE = 'https://api.zebracat.ai/api/v1/public';
export const KEY_PAGE = 'https://studio.zebracat.ai/developers';
export const UPGRADE_PAGE = 'https://studio.zebracat.ai/upgrade';

type Context = IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions | IWebhookFunctions;

/** Whether the node uses the account sign-in instead of an API key. */
export function usesAccount(context: Context): boolean {
	return context.getNodeParameter('authentication', 0) === 'oAuth2';
}

export async function zebracatApiRequest(
	this: Context,
	method: IHttpRequestMethods,
	path: string,
	body?: IDataObject,
	qs?: IDataObject,
	headers?: Record<string, string>,
): Promise<IDataObject> {
	const options: IHttpRequestOptions = {
		method,
		url: `${API_BASE}${path}`,
		json: true,
	};
	if (body !== undefined) options.body = body;
	if (qs !== undefined) options.qs = qs;
	if (headers !== undefined) options.headers = headers;
	const account = usesAccount(this);
	try {
		return (await this.helpers.httpRequestWithAuthentication.call(
			this,
			account ? 'zebracatOAuth2Api' : 'zebracatApi',
			options,
		)) as IDataObject;
	} catch (error) {
		// n8n could not renew the sign-in, and its own text already names the credential to reconnect.
		if (account && error instanceof NodeOperationError) {
			throw new NodeOperationError(this.getNode(), error);
		}
		const { status, message } = describeError(error as JsonObject, account);
		if (error instanceof NodeApiError) {
			// n8n's request helper already wrapped it, and wrapping again hands back that same error: put our text on it.
			if (message !== undefined) error.message = message;
			throw new NodeApiError(this.getNode(), error as unknown as JsonObject);
		}
		throw new NodeApiError(this.getNode(), error as JsonObject, {
			message,
			httpCode: status === undefined ? undefined : String(status),
		});
	}
}

/**
 * The HTTP status and a message for the user. Zebracat's error body carries `error` and often a `hint` with the next
 * step. n8n hands the response on the error itself, on its `cause`, or on an error it already wrapped (`httpCode` and `context.data`).
 */
export function describeError(
	error: JsonObject,
	account = false,
): { status?: number; message?: string } {
	const cause = (error.cause ?? {}) as JsonObject;
	const response = (error.response ?? cause.response ?? {}) as JsonObject;
	const rawStatus = response.status ?? response.statusCode ?? error.httpCode;
	const status = rawStatus === undefined || rawStatus === null ? undefined : Number(rawStatus);
	const context = (error.context ?? {}) as JsonObject;
	const body = (response.data ?? response.body ?? context.data ?? {}) as JsonObject;
	if (account) {
		const message = describeAccountError(status, body);
		if (message !== undefined) return { status, message };
	} else if (status === 401) {
		return {
			status,
			message: `Zebracat did not accept this API key. Make a new key at ${KEY_PAGE} and update the credential.`,
		};
	} else if (status === 402) {
		const topUp = typeof body.topup_url === 'string' ? body.topup_url : KEY_PAGE;
		return {
			status,
			message: `Your Zebracat API balance does not cover this. Top it up at ${topUp}.`,
		};
	}
	if (typeof body.error === 'string') {
		return {
			status,
			message: typeof body.hint === 'string' ? `${body.error} ${body.hint}` : body.error,
		};
	}
	return { status };
}

function describeAccountError(status: number | undefined, body: JsonObject): string | undefined {
	if (status === 401) {
		return 'Your Zebracat sign-in has ended. Open the credential in n8n and connect it again.';
	}
	if (status === 402) {
		const reason =
			typeof body.error === 'string'
				? body.error
				: "Your Zebracat plan's credits do not cover this.";
		const upgrade = typeof body.upgrade_url === 'string' ? body.upgrade_url : UPGRADE_PAGE;
		return `${reason} ${typeof body.hint === 'string' ? body.hint : `Get more at ${upgrade}.`}`;
	}
	if (status === 403 && body.error === 'insufficient_scope') {
		return 'This Zebracat sign-in may not create videos. Open the credential in n8n, connect it again and allow it.';
	}
	return undefined;
}

export interface Quote extends IDataObject {
	usd?: string | null;
	credits?: number;
	sufficient?: boolean | null;
	plan?: { media_type?: string; seconds?: number | null };
}

const NO_PRICE_YET =
	'This plan has no price yet, so it cannot be checked against your limit. Make a new plan with Length (Seconds) set in Create.';

/**
 * The API answers 0 credits both for a free video and for a price it does not know yet. An AI video is never free.
 * Motion graphics and 3D animation are charged by the second, so 0 is a real price only when the length is known.
 */
function isUnpriced(quote: Quote): boolean {
	if ((quote.credits ?? 0) !== 0) return false;
	const type = quote.plan?.media_type;
	if (type === 'ai_video') return true;
	return (type === 'motion_graphics' || type === 'animation_3d') && !quote.plan?.seconds;
}

/**
 * Whether a quote may be spent under the user's limit. A dollar price of 0 for a job that costs credits is read as
 * unknown, so a missing price never passes as free.
 */
export function checkPrice(
	quote: Quote | undefined,
	maxUsd: number,
): { ok: boolean; reason?: string } {
	if (!quote) return { ok: false, reason: 'Zebracat has no price for this plan yet.' };
	if (!Number.isFinite(maxUsd) || maxUsd < 0) {
		return {
			ok: false,
			reason: 'Set a price limit in US dollars to let this step make the video.',
		};
	}
	if (isUnpriced(quote)) return { ok: false, reason: NO_PRICE_YET };
	const cents =
		quote.usd === null || quote.usd === undefined ? NaN : Math.round(Number(quote.usd) * 100);
	if (!Number.isFinite(cents) || (cents === 0 && (quote.credits ?? 0) > 0)) {
		return {
			ok: false,
			reason: 'The dollar price is unknown, so it cannot be checked against your limit.',
		};
	}
	if (!quote.sufficient) {
		return {
			ok: false,
			reason: `Your API balance does not cover $${quote.usd}. Top it up at ${KEY_PAGE}.`,
		};
	}
	// The limit rounds down, so a limit of $2.999 never lets a $3.00 video through.
	if (cents > Math.floor(maxUsd * 100 + 1e-9)) {
		return {
			ok: false,
			reason: `The price, $${quote.usd}, is over your limit of $${maxUsd.toFixed(2)}.`,
		};
	}
	return { ok: true };
}

/** The same check for an account sign-in, whose quotes are in plan credits and carry no dollar price. */
export function checkCredits(
	quote: Quote | undefined,
	maxCredits: number,
): { ok: boolean; reason?: string } {
	if (!quote) return { ok: false, reason: 'Zebracat has no price for this plan yet.' };
	if (!Number.isFinite(maxCredits) || maxCredits < 0) {
		return { ok: false, reason: 'Set a price limit in credits to let this step make the video.' };
	}
	if (isUnpriced(quote)) return { ok: false, reason: NO_PRICE_YET };
	const credits = quote.credits;
	if (typeof credits !== 'number' || !Number.isFinite(credits)) {
		return {
			ok: false,
			reason: 'The price in credits is unknown, so it cannot be checked against your limit.',
		};
	}
	if (quote.sufficient === false) {
		return {
			ok: false,
			reason: `Your plan's credits do not cover this video, which costs ${credits}. Get more at ${UPGRADE_PAGE}.`,
		};
	}
	if (!quote.sufficient) {
		return { ok: false, reason: 'Zebracat could not read your credits. Run this step again.' };
	}
	if (credits > maxCredits) {
		return {
			ok: false,
			reason: `The price, ${credits} credits, is over your limit of ${maxCredits}.`,
		};
	}
	return { ok: true };
}

/** One flat shape for a video, whatever call it came from. */
export function toVideo(view: IDataObject): IDataObject {
	const plan = (view.plan_summary ?? {}) as IDataObject;
	const quote = (view.quote ?? {}) as IDataObject;
	const links = (view.links ?? {}) as IDataObject;
	const question = (view.question ?? {}) as IDataObject;
	const error = view.error as IDataObject | string | null | undefined;
	return {
		id: view.task_id,
		status: view.status ?? null,
		phase: view.phase ?? null,
		title: plan.title ?? null,
		seconds: plan.seconds ?? null,
		mediaType: plan.media_type ?? null,
		language: plan.language ?? null,
		planVersion: plan.rev ?? null,
		priceUsd: quote.usd ?? null,
		priceCredits: quote.credits ?? null,
		priceExplained: quote.why ?? null,
		balanceCoversPrice: quote.sufficient ?? null,
		question: question.question ?? null,
		videoUrl: view.video_url ?? null,
		editorUrl: view.editor_url ?? links.editor ?? null,
		projectId: view.project_id ?? null,
		error: typeof error === 'string' ? error : (error?.message ?? error?.code ?? null),
		pollAfterSeconds: view.poll_after_s ?? null,
		createdAt: view.created_at ?? null,
		updatedAt: view.updated_at ?? null,
	};
}
