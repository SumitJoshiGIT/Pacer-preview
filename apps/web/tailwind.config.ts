import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx}",
    "./components/**/*.{js,ts,jsx,tsx}"
  ],
  theme: {
    extend: {
      colors: {
        bg: "#0b1020",
        panel: "#141b33",
        accent: "#6ee7ff",
        danger: "#ef4444"
      }
    }
  },
  plugins: []
};

export default config;
