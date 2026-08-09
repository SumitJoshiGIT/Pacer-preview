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
      sidebar: [
        {
          label: 'Guides',
          items: [{ autogenerate: { directory: 'guides' } }],
        },
        {
          label: 'Architecture',
          items: [{ autogenerate: { directory: 'architecture' } }],
        },
        {
          label: 'UI',
          items: [{ autogenerate: { directory: 'ui' } }],
        },
        {
          label: 'Agents',
          items: [{ autogenerate: { directory: 'agents' } }],
        },
      ],
    }),
  ],
});
