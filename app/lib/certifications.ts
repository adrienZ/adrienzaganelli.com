export interface Certification {
	id: string;
	title: string;
	issuer: string;
	/** Short topic label shown on some variants */
	topic: string;
	/** Iconify name of the brand logo */
	icon: string;
	/** Public verification URL */
	url: string;
}

export const certifications: Certification[] = [
	{
		id: "vuejs-developer",
		title: "Vue.js Developers Certification",
		issuer: "Certificates.dev",
		icon: "i-logos-vue",
		topic: "Vue.js",
		url: "https://certificates.dev/vuejs/certificates/9c44c78e-9b94-4c50-83e0-39255c839a4c",
	},
	{
		id: "claude-101",
		title: "Claude 101",
		issuer: "Claude Academy",
		icon: "i-logos-claude-icon",
		topic: "Fundamentals",
		url: "https://academy.claude.com/verify/e5250fbab8dd52df2d05a79d3a0d4c38",
	},
	{
		id: "claude-code-101",
		title: "Claude Code 101",
		issuer: "Claude Academy",
		icon: "i-logos-claude-icon",
		topic: "Claude Code",
		url: "https://academy.claude.com/verify/805a32c357cb5ef30fe1f98166ebdaca",
	},
	{
		id: "claude-platform-101",
		title: "Claude Platform 101",
		issuer: "Claude Academy",
		icon: "i-logos-claude-icon",
		topic: "Platform",
		url: "https://academy.claude.com/verify/1fc1620d3691e75b4f95d7495b0230c4",
	},
	{
		id: "claude-code-in-action",
		title: "Claude Code in Action",
		issuer: "Claude Academy",
		icon: "i-logos-claude-icon",
		topic: "Claude Code",
		url: "https://academy.claude.com/verify/0d245bf46b8b3b89f96c5b626a37875f",
	},
	{
		id: "building-with-the-claude-api",
		title: "Building with the Claude API",
		issuer: "Claude Academy",
		icon: "i-logos-claude-icon",
		topic: "API",
		url: "https://academy.claude.com/verify/c8416847456ca36ef93b2ba3a17148d5",
	},
	{
		id: "introduction-to-mcp",
		title: "Introduction to MCP",
		issuer: "Claude Academy",
		icon: "i-logos-claude-icon",
		topic: "MCP",
		url: "https://academy.claude.com/verify/2ac4375251ba2d93189658335fcf0fcd",
	},
	{
		id: "introduction-to-agent-skills",
		title: "Introduction to Agent Skills",
		issuer: "Claude Academy",
		icon: "i-logos-claude-icon",
		topic: "Agent Skills",
		url: "https://verify.skilljar.com/c/mabrah95hcpg",
	},
];
