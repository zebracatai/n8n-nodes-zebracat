# Changelog

## 0.2.1

- Generate no longer takes a price of 0 as free when the plan's length is not known yet. AI video, motion graphics and 3D animation plans without a length are refused, with an API key and with your account.

## 0.2.0

- Sign in with your Zebracat account: a new Zebracat OAuth2 API credential, connected in the browser. Videos made with it spend your plan's credits. Needs n8n 2.49.0 or later (on n8n 3, 3.2.2 or later).
- Generate has a price limit in credits for account sign-in.
- API key credentials and existing workflows work as before.

## 0.1.0

- Zebracat node: Create, Quote, Generate, Get and Wait for videos.
- Zebracat Trigger: plan ready, plan question, generating, finished, failed and low API balance events, with signature check.
- Zebracat API credential (API key).
