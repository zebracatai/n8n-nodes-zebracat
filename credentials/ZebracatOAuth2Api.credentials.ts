import type { Icon, ICredentialType, INodeProperties } from 'n8n-workflow';

export class ZebracatOAuth2Api implements ICredentialType {
	name = 'zebracatOAuth2Api';

	extends = ['oAuth2Api'];

	displayName = 'Zebracat OAuth2 API';

	icon: Icon = { light: 'file:zebracat.svg', dark: 'file:zebracat.dark.svg' };

	documentationUrl = 'https://github.com/zebracatai/n8n-nodes-zebracat#sign-in';

	// Every n8n install has its own callback address, so each one registers itself with Zebracat.
	dynamicClientRegistration = true;

	properties: INodeProperties[] = [
		{
			displayName:
				"Connect opens Zebracat in your browser, where you sign in. Videos made with this credential spend your plan's credits.",
			name: 'spends',
			type: 'notice',
			default: '',
		},
		{
			displayName: 'Server URL',
			name: 'serverUrl',
			type: 'hidden',
			default: 'https://api.zebracat.ai',
		},
		{
			displayName: 'Grant Type',
			name: 'grantType',
			type: 'hidden',
			default: 'pkce',
		},
		{
			displayName: 'Authorization URL',
			name: 'authUrl',
			type: 'hidden',
			default: 'https://api.zebracat.ai/api/oauth/authorize',
			required: true,
		},
		{
			displayName: 'Access Token URL',
			name: 'accessTokenUrl',
			type: 'hidden',
			default: 'https://api.zebracat.ai/api/oauth/token',
			required: true,
		},
		{
			displayName: 'Scope',
			name: 'scope',
			type: 'hidden',
			default: 'video:read video:write account:read',
		},
		{
			displayName: 'Auth URI Query Parameters',
			name: 'authQueryParameters',
			type: 'hidden',
			default: '',
		},
		{
			displayName: 'Authentication',
			name: 'authentication',
			type: 'hidden',
			default: 'body',
		},
	];
}
