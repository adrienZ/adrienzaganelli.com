<template>
	<div>
		<Container :variant="containerVariant">
			<div class="menu-bar w-full flex justify-between items-center">
				<nav class="font-bold">
					<ul class="flex gap-4 text-xl items-center">
						<li v-for="link in inlineLinks" :key="link.to">
							<NuxtLink
								:to="link.to"
								activeClass="text-pimper"
								@click="trackMenuClick(link.label)"
							>
								{{ link.label }}
							</NuxtLink>
						</li>
						<!-- the rest collapses into a native popover (top layer, no z-index needed) -->
						<li>
							<button
								class="menu-more-trigger flex items-center"
								popovertarget="menu-more"
							>
								More
								<Icon
									size="1.25rem"
									name="i-heroicons-chevron-down-20-solid"
									aria-hidden="true"
									class="menu-more-chevron transition-transform"
								/>
							</button>
							<ul
								ref="morePopover"
								id="menu-more"
								popover
								class="menu-more p-4 flex-col gap-3 whitespace-nowrap rounded-md bg-surface text-black shadow-lg"
							>
								<li v-for="link in moreLinks" :key="link.to">
									<NuxtLink
										:to="link.to"
										activeClass="text-pimper"
										@click="trackMenuClick(link.label)"
									>
										{{ link.label }}
									</NuxtLink>
								</li>
							</ul>
						</li>
					</ul>
				</nav>
				<MenuActions />
			</div>
		</Container>
	</div>
</template>

<script setup lang="ts">
import { Icon, NuxtLink } from "#components";
import { useMediaQuery } from "@vueuse/core";
import Container from "@/components/Container.vue";
import MenuActions from "@/components/MenuActions.vue";
import { AnalyticsService } from "~/src/services/AnalyticsService";

defineProps<{
	containerVariant: "home" | "blog";
}>();

const links = [
	{ to: "/", label: "Home" },
	{ to: "/blog", label: "Blog" },
	{ to: "/tech-gems", label: "Tech gems" },
	{ to: "/certifications", label: "Certifications" },
	{ to: "/open-source", label: "Open source" },
];

// same breakpoint as Tailwind `md`; render one set of links instead of hiding a duplicate with CSS.
// ssrWidth: prerender (and hydration) assume desktop, so desktop visitors get no flash
const isDesktop = useMediaQuery("(min-width: 768px)", { ssrWidth: 1024 });
// desktop shows "Tech gems" inline; everything after goes under "More"
const inlineCount = computed(() => (isDesktop.value ? 3 : 2));
const inlineLinks = computed(() => links.slice(0, inlineCount.value));
const moreLinks = computed(() => links.slice(inlineCount.value));
const route = useRoute();

function trackMenuClick(label: string) {
	AnalyticsService.trackEvent("main menu click", { label });
}
const morePopover = useTemplateRef<HTMLElement>("morePopover");

// popover light-dismisses on outside click / Escape; close it on navigation too
watch(
	() => route.path,
	() => morePopover.value?.hidePopover(),
);
</script>

<style scoped>
/* the popover spans the bar (= container) width, anchored under it */
.menu-bar {
	anchor-name: --menu-bar;
}
.menu-more {
	position-anchor: --menu-bar;
	inset: auto;
	top: anchor(bottom);
	left: anchor(left);
	right: anchor(right);
	width: auto;
	margin: 0.5rem 0 0;
}
/* desktop: a compact dropdown under the "More" button instead of a full-width sheet */
@media (min-width: 768px) {
	.menu-more-trigger {
		anchor-name: --menu-more;
	}
	.menu-more {
		position-anchor: --menu-more;
		left: anchor(left);
		right: auto;
	}
}
.menu-more:popover-open {
	display: flex;
}
/* the popover sits outside the button, so key off the trigger's open state */
.menu-more-trigger:has(~ .menu-more:popover-open) .menu-more-chevron {
	transform: rotate(180deg);
}
</style>
