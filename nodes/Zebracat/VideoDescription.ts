import type { INodeProperties } from 'n8n-workflow';

export const videoOperations: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['video'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Plan a video from an idea, a script or a link. Planning is free.',
				action: 'Create a video plan',
			},
			{
				name: 'Generate',
				value: 'generate',
				description:
					'Make a planned video when its price is within your limit. This is paid from your API balance, or from your plan credits when you sign in with your account.',
				action: 'Generate a video',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Get a video: its stage, plan, price and, once made, the MP4 link',
				action: 'Get a video',
			},
			{
				name: 'Quote',
				value: 'quote',
				description: 'Get the price of a planned video, or an estimate for a brief',
				action: 'Quote a video',
			},
			{
				name: 'Wait',
				value: 'wait',
				description: 'Wait until the plan is ready or the video is finished',
				action: 'Wait for a video',
			},
		],
		default: 'create',
	},
];

// Create and an estimate Quote take the same brief, so the fields are listed once per operation.
const briefFields = (show: { [key: string]: string[] }): INodeProperties[] => [
	{
		displayName: 'Brief',
		name: 'brief',
		type: 'string',
		typeOptions: { rows: 4 },
		required: true,
		default: '',
		placeholder: 'A 30-second video on how bees make honey',
		description:
			'What the video is about: an idea, your own script, or a link. Up to 20,000 characters.',
		displayOptions: { show },
	},
	{
		displayName: 'Brief Is',
		name: 'inputKind',
		type: 'options',
		options: [
			{ name: 'An Idea (Zebracat Writes the Script)', value: 'idea' },
			{ name: 'My Script, Used Word for Word', value: 'script' },
			{ name: 'A Link to Make the Video From', value: 'url' },
		],
		default: 'idea',
		displayOptions: { show },
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: { show },
		options: [
			{
				displayName: 'Kind of Footage Name or ID',
				name: 'mediaType',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getMediaTypes' },
				default: '',
				description:
					'AI video, stock footage, motion graphics and more. Leave empty to let the plan pick. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Length (Seconds)',
				name: 'seconds',
				type: 'number',
				typeOptions: { minValue: 5 },
				default: 30,
				description: 'About how long the video should be. Your plan sets the longest length.',
			},
			{
				displayName: 'Quality',
				name: 'quality',
				type: 'options',
				options: [
					{ name: 'Quick', value: 'quick' },
					{ name: 'Balanced', value: 'balanced' },
					{ name: 'Cinematic', value: 'cinematic' },
				],
				default: 'balanced',
				description: 'Which video models film the shots. Higher quality costs more.',
			},
			{
				displayName: 'Shape',
				name: 'aspect',
				type: 'options',
				options: [
					{ name: 'Vertical 9:16 (Shorts, Reels, TikTok)', value: 'vertical' },
					{ name: 'Horizontal 16:9 (YouTube)', value: 'horizontal' },
					{ name: 'Square 1:1', value: 'square' },
				],
				default: 'vertical',
			},
			{
				displayName: 'Spoken Language Name or ID',
				name: 'language',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getLanguages' },
				default: '',
				description:
					'Leave empty to use the language of the brief. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Voice ID',
				name: 'voiceId',
				type: 'string',
				default: '',
				description:
					'A voice ID or one of your cloned voices. Leave empty to let the plan cast the voices.',
			},
		],
	},
];

export const videoFields: INodeProperties[] = [
	{
		displayName: 'Price For',
		name: 'quoteFor',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['video'], operation: ['quote'] } },
		options: [
			{
				name: 'A Planned Video (Exact Price)',
				value: 'video',
				description: 'The exact price Generate charges for the plan as it is now',
			},
			{
				name: 'A Brief (Estimate)',
				value: 'brief',
				description: 'An estimate before any plan exists. Nothing is created.',
			},
		],
		default: 'video',
	},
	...briefFields({ resource: ['video'], operation: ['create'] }),
	...briefFields({ resource: ['video'], operation: ['quote'], quoteFor: ['brief'] }),
	{
		displayName: 'Video ID',
		name: 'videoId',
		type: 'string',
		required: true,
		default: '',
		placeholder: '6f1c0d2e9b8a4c7d8e9f0a1b2c3d4e5f',
		description: 'The ID that Create returned',
		displayOptions: { show: { resource: ['video'], operation: ['get', 'generate', 'wait'] } },
	},
	{
		displayName: 'Video ID',
		name: 'videoId',
		type: 'string',
		required: true,
		default: '',
		placeholder: '6f1c0d2e9b8a4c7d8e9f0a1b2c3d4e5f',
		description: 'The ID that Create returned',
		displayOptions: { show: { resource: ['video'], operation: ['quote'], quoteFor: ['video'] } },
	},
	{
		displayName: 'Price Limit (USD)',
		name: 'maxUsd',
		type: 'number',
		required: true,
		typeOptions: { minValue: 0, numberPrecision: 2 },
		default: 0,
		description:
			'The most this one video may cost. It is made only when the exact price is known, your API balance covers it, and it is at or under this amount.',
		displayOptions: {
			show: { resource: ['video'], operation: ['generate'], authentication: ['apiKey'] },
		},
	},
	{
		displayName: 'Price Limit (Credits)',
		name: 'maxCredits',
		type: 'number',
		required: true,
		typeOptions: { minValue: 0, numberPrecision: 0 },
		default: 0,
		description:
			"The most plan credits this one video may cost. It is made only when the price is known, your plan's credits cover it, and it is at or under this amount.",
		displayOptions: {
			show: { resource: ['video'], operation: ['generate'], authentication: ['oAuth2'] },
		},
	},
	{
		displayName: 'Wait Until',
		name: 'waitUntil',
		type: 'options',
		options: [
			{
				name: 'The Plan Is Ready',
				value: 'planReady',
				description: 'Stop when the plan and its price are ready, or the plan has a question',
			},
			{
				name: 'The Video Is Finished',
				value: 'finished',
				description: 'Stop when the MP4 is ready',
			},
		],
		default: 'planReady',
		displayOptions: { show: { resource: ['video'], operation: ['wait'] } },
	},
	{
		displayName: 'Timeout (Minutes)',
		name: 'timeoutMinutes',
		type: 'number',
		typeOptions: { minValue: 1, maxValue: 120 },
		default: 30,
		description: 'How long to wait before this step fails. The video keeps going either way.',
		displayOptions: { show: { resource: ['video'], operation: ['wait'] } },
	},
];
