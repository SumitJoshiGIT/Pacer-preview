import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import mermaid from 'astro-mermaid';

export default defineConfig({
  site: 'https://SumitJoshiGIT.github.io',
  base: '/Final-Year-Major-Project',

  integrations: [
    // Must run before Starlight so ```mermaid fences are transformed
    mermaid({
      theme: 'neutral',
      autoTheme: true,
      enableLog: false,
    }),
    starlight({
      title: 'Aether Docs',
      // Explicit chapters, not autogenerate-by-directory: the whole point of
      // this structure is a single deliberate reading order (Part I -> II ->
      // III -> Appendix) that teaches Aether from "what is this" through to
      // "how do I contribute", regardless of which folder a page's source
      // file happens to live in. Every chapter still links onward to the
      // next one in its own body text too (see each file's closing
      // "Continue to Chapter N" note) — the sidebar and the in-page nav
      // agree on one order.
      sidebar: [
        {
          label: 'Start Here',
          items: [{ label: 'Welcome', link: '/' }],
        },
        {
          label: 'Part I · Orientation',
          items: [
            { label: 'Chapter 1: What Aether Is', link: '/orientation/what-aether-is/' },
            { label: 'Chapter 2: Getting Started', link: '/orientation/getting-started/' },
            { label: 'Chapter 3: Finding Your Way Around the Repo', link: '/orientation/repository-map/' },
          ],
        },
        {
          label: 'Part II · Architecture',
          items: [
            { label: 'Chapter 4: System Design', link: '/architecture/system-design/' },
            { label: 'Chapter 5: Authentication', link: '/architecture/authentication/' },
            { label: 'Chapter 6: Access & Inheritance', link: '/architecture/access-and-inheritance/' },
            { label: 'Chapter 7: Roles & Permissions', link: '/architecture/roles-and-permissions/' },
            { label: 'Chapter 8: GitHub Integration', link: '/architecture/github-integration/' },
            { label: 'Chapter 9: Vector DB & LLM Integration', link: '/architecture/vector-search-and-llm/' },
            { label: 'Chapter 10: Worker Architecture', link: '/architecture/worker-architecture/' },
            { label: 'Chapter 11: Frontend Design Strategy', link: '/frontend/design-strategy/' },
          ],
        },
        {
          label: 'Part III · Working on Aether',
          items: [
            { label: 'Chapter 12: Developer Workflow', link: '/working-on-aether/developer-workflow/' },
            { label: 'Chapter 13: Testing Strategy', link: '/working-on-aether/testing-strategy/' },
            { label: 'Chapter 14: Contributing', link: '/working-on-aether/contributing/' },
            { label: 'Chapter 15: Code of Conduct', link: '/working-on-aether/code-of-conduct/' },
          ],
        },
        {
          label: 'Part IV · Product Direction',
          items: [
            { label: 'Chapter 16: Collaboration & Impact Analytics', link: '/architecture/collaboration-and-impact-analytics/' },
          ],
        },
        {
          label: 'Part V · Interview Prep',
          items: [
            { label: 'Chapter 17: Interview Prep', link: '/interview-prep/interview-prep/' },
          ],
        },
        {
          label: 'Appendix',
          items: [
            { label: 'A: Final Project Report', link: '/appendix/final-report/' },
            { label: 'B: Agent Prompts', link: '/appendix/agent-prompts/' },
          ],
        },
      ],
    }),
  ],
});
