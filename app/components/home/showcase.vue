<template>
	<section class="c-showcase relative">
		<h3 ref="title" class="landing-title">Selected Works:</h3>

		<div class="sm:flex justify-between items-start">
			<cList
				class="flex-grow-0 flex-shrink-0"
				ref="list"
				@update="onProjectChange"
			/>

			<NuxtLink
				:to="data.url"
				ref="media"
				class="c-showcase__media absolute mt-2 sm:mt-0 hidden xl:sticky lg:inline-block flex-grow-0 flex-shrink-0 right-0 top-0"
				@mouseover="$bus.emit('cursor-hover')"
				@mouseleave="$bus.emit('cursor-default')"
				@click="trackProjectClick(data.title)"
				aria-label="Showcase project preview"
				data-linkz-ai-ignore
			>
				<cThumbnail :media="data.media" />
			</NuxtLink>
		</div>
	</section>
</template>

<script setup lang="ts">
import type { CaseStudyCollectionItem } from "@nuxt/content";
import { NuxtLink } from "#components";
// components
import cThumbnail from "@/components/showcase/thumbnail.vue";
import cList from "@/components/showcase/list.vue";

// libs
import gsap from "gsap";
import { AnalyticsService } from "~/src/services/AnalyticsService";

type ShowcaseProject = Pick<
	CaseStudyCollectionItem,
	"path" | "title" | "cover"
>;

const instance = getCurrentInstance()!.proxy!;
const { $mouse } = useMouse();

const { data: projects } = await useAsyncData(
	`showcase-projects`,
	() => {
		return queryCollection("caseStudy").select("title", "path", "cover").all();
	},
	{ default: () => [] },
);

const title = ref<HTMLHeadingElement | null>(null);
const media = ref<ComponentPublicInstance | null>(null);
const list = useTemplateRef("list");

const firstProject = projects.value[0]!;

const data = reactive({
	...useAppConfig(),
	media: firstProject.cover,
	title: firstProject.title,
	url: firstProject.path,
	index: 0,
	isLoading: false,
	fadeObserver: null as IntersectionObserver | null,
	mouseObserver: null as IntersectionObserver | null,
	// start preview mouse track
	smoothMouse: { x: 0, y: 0 },
	lastRender: 0,
});

onMounted(() => {
	const tl = gsap.timeline({
		paused: true,
	});

	tl.fromTo(
		title.value,
		{ opacity: 0, y: 20 },
		{ opacity: 1, y: 0, duration: 0.2 },
		0,
	);
	tl.fromTo(
		media.value?.$el,
		{ opacity: 0 },
		{ opacity: 1, duration: 0.25 },
		0.2,
	);
	tl.fromTo(
		list.value?.getItemElements() ?? [],
		{ opacity: 0, y: 10 },
		{ opacity: 1, y: 0, duration: 0.3, stagger: 0.12 },
		0.2,
	);

	tl.timeScale(0.85);

	data.mouseObserver = new IntersectionObserver(([entry]) => {
		if (entry?.isIntersecting) {
			// dont follow mouse under 1280px (tailwind xl)
			if (document.documentElement.clientWidth >= 1280) {
				gsap.ticker.add(onFrame);
			}
		} else {
			gsap.ticker.remove(onFrame);
		}
	});
	data.mouseObserver.observe(instance.$el);

	// preload medias with ajax
	if (document.documentElement.clientWidth >= 1280) {
		projects.value.forEach((p) => {
			switch (p.cover.type) {
				case "image":
					// eslint-disable-next-line no-case-declarations
					const image = new Image();
					image.crossOrigin = "anonymous";
					image.src = p.cover.src;
					break;
				case "video":
					// eslint-disable-next-line no-case-declarations
					const video = document.createElement("video");
					video.crossOrigin = "anonymous";
					video.src = p.cover.src;
					video.load();
					break;
			}
		});
	}

	data.fadeObserver = new IntersectionObserver(
		([entry]) => {
			if (entry?.isIntersecting) {
				tl.play();
				data.fadeObserver?.disconnect();
			}
		},
		{
			threshold: 0.25, // quarter of item height
		},
	);

	data.fadeObserver.observe(instance.$el);
});

onBeforeUnmount(() => {
	data.fadeObserver?.disconnect();
	data.mouseObserver?.disconnect();
	// stop preview mouse track
	gsap.ticker.remove(onFrame);
});

function onFrame() {
	const now = Date.now();

	if (now - data.lastRender > data.RAF_DELTA_TIME) {
		followMouse();
	}
}

function onProjectChange([project, index]: [ShowcaseProject, number]) {
	if (project.path === data.url) {
		return false;
	}

	const tl = gsap.timeline({
		paused: true,
	});

	tl.to(media.value?.$el, {
		opacity: 0.75,
		scale: 0.95,
		duration: 0.1,
		onComplete: () => {
			data.media = project.cover;
			data.url = project.path;
			data.index = index;
			data.title = project.title;
		},
	});
	tl.to(media.value?.$el, {
		opacity: 1,
		scale: 1,
		duration: 0.2,
	});
	tl.play();

	list.value?.getItemElements().forEach((el, k) => {
		// eslint-disable-next-line @typescript-eslint/no-unused-expressions
		k === index ? el.classList.add("active") : el.classList.remove("active");
	});
}

function followMouse() {
	const mouse = $mouse.movement;

	data.smoothMouse.x += (mouse.x / 10 - data.smoothMouse.x) * 0.1;
	data.smoothMouse.y += (mouse.y / 10 - data.smoothMouse.y) * 0.1;

	gsap.set(media.value?.$el, {
		x: data.smoothMouse.x + "px",
		y: data.smoothMouse.y + "px",
		rotateY: data.smoothMouse.x / -5 + "deg",
		rotateX: data.smoothMouse.y / 4 + "deg",
		// rotateZ: ((data.smoothMouse.x - data.smoothMouse.y) / 50) + 'deg',
		force3D: true,
	});

	data.lastRender = Date.now();
}

function trackProjectClick(projectName: string) {
	AnalyticsService.trackEvent("showcase project click", {
		projectName,
		isVisual: true,
	});
}
</script>

<style scoped>
.c-showcase__media {
	max-width: 720px;
	width: 100%;
	backface-visibility: hidden;
}

@screen md {
	.c-showcase__media {
		will-change: transform;
		backface-visibility: hidden;
		width: 55%;
		top: 2vw;
	}
}
</style>
