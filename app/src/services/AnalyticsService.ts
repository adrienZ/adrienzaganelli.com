interface IAnalyticsEvents {
	"next project click": {
		projectTransition: `${string} -> ${string}`;
	};
	"project live url click": {
		projectName: string;
	};
	"main menu click": {
		label: string;
	};
	"homepage link click": {
		url: string;
	};
	"footer link click": {
		url: string;
	};
	"certification click": {
		id: string;
	};
	"showcase project click": {
		projectName: string;
		isVisual: boolean;
	};
	"Rich link clicked": {
		href: string;
		fromCard: boolean;
	};
	"showcase project selection": {
		projectName: string;
	};
	"toogle dark mode": undefined;
	"rss feed clicked": undefined;
	[key: `homepage contact:${string}`]: undefined;
}

// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export class AnalyticsService {
	static trackEvent<
		EventName extends keyof IAnalyticsEvents,
		EventPayLoad = IAnalyticsEvents[EventName],
	>(
		eventName: EventName,
		...eventProperties: EventPayLoad extends undefined
			? [undefined?]
			: [IAnalyticsEvents[EventName]]
	): void {
		if (import.meta.server) {
			return;
		}

		// window.umami is typed by @nuxt/scripts, but it stays undefined
		// until the tracker from app/plugins/umami.ts loads, or forever if it is blocked
		const umami: Window["umami"] | undefined = window.umami;
		umami?.track(eventName, eventProperties[0] ?? {});
	}
}
