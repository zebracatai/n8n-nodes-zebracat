import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class ZebracatApi implements ICredentialType {
	name = 'zebracatApi';

	displayName = 'Zebracat API';

	icon: Icon = { light: 'file:zebracat.svg', dark: 'file:zebracat.dark.svg' };

	documentationUrl = 'https://docs.zebracat.ai';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'Make a key on the Developers page of Zebracat (https://studio.zebracat.ai/developers). It starts with sk-. Videos made with it are paid from the API balance on that page.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-API-KEY': '={{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: 'https://api.zebracat.ai/api/v1/public',
			url: '/account',
			method: 'GET',
		},
	};
}
