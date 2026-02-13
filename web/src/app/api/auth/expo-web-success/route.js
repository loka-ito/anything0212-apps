import { getToken } from '@auth/core/jwt';

function resolveTargetOrigin() {
	const raw =
		process.env.EXPO_WEB_AUTH_PARENT_ORIGIN ||
		process.env.APP_URL ||
		process.env.NEXT_PUBLIC_CREATE_APP_URL;

	if (!raw) return null;
	try {
		return new URL(String(raw)).origin;
	} catch {
		return null;
	}
}

function buildPostMessageHtml(message, targetOrigin) {
	return `
		<html>
			<body>
				<script>
					(function() {
						const message = ${JSON.stringify(message)};
						const targetOrigin = ${JSON.stringify(targetOrigin)};
						if (window.parent && targetOrigin) {
							window.parent.postMessage(message, targetOrigin);
						}
					})();
				</script>
			</body>
		</html>
	`;
}

export async function GET(request) {
	const jwt = await getToken({
		req: request,
		secret: process.env.AUTH_SECRET,
		secureCookie: process.env.AUTH_URL.startsWith('https'),
	});
	const targetOrigin = resolveTargetOrigin();

	if (!targetOrigin) {
		return new Response(
			'<html><body>AUTH_PARENT_ORIGIN is not configured.</body></html>',
			{
				status: 500,
				headers: {
					'Content-Type': 'text/html',
				},
			}
		);
	}

	if (!jwt) {
		return new Response(
			buildPostMessageHtml(
				{ type: 'AUTH_ERROR', error: 'Unauthorized' },
				targetOrigin
			),
			{
				status: 401,
				headers: {
					'Content-Type': 'text/html',
				},
			}
		);
	}

	const message = {
		type: 'AUTH_SUCCESS',
		rawJwtAvailable: false,
		user: {
			id: jwt.sub,
			email: jwt.email,
			name: jwt.name,
		},
	};

	return new Response(
		buildPostMessageHtml(message, targetOrigin),
		{
			headers: {
				'Content-Type': 'text/html',
			},
		}
	);
}
