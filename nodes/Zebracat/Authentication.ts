import type { INodeCredentialDescription, INodeProperties } from 'n8n-workflow';

export const nodeCredentials: INodeCredentialDescription[] = [
	{
		name: 'zebracatApi',
		required: true,
		displayOptions: { show: { authentication: ['apiKey'] } },
	},
	{
		name: 'zebracatOAuth2Api',
		required: true,
		displayOptions: { show: { authentication: ['oAuth2'] } },
	},
];

// A workflow saved before this choice existed has no value here and gets the default, its API key.
export const authenticationProperty: INodeProperties = {
	displayName: 'Authentication',
	name: 'authentication',
	type: 'options',
	noDataExpression: true,
	options: [
		{
			name: 'API Key',
			value: 'apiKey',
			description: 'Videos are paid from your API balance',
		},
		{
			name: 'Zebracat Account',
			value: 'oAuth2',
			description: "Sign in with your account. Videos spend your plan's credits.",
		},
	],
	default: 'apiKey',
};
