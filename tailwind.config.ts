import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Studio: paper and sage for structure; clay and amber for exceptions.
        void: "rgb(var(--studio-canvas-rgb) / <alpha-value>)",
        studio: {
          line: "var(--studio-line)",
          tone: "rgb(var(--studio-tone-rgb) / <alpha-value>)",
        },
        surface: {
          DEFAULT: "rgb(var(--studio-canvas-rgb) / <alpha-value>)",
          1: "rgb(var(--studio-paper-rgb) / <alpha-value>)",
          2: "var(--studio-sage)",
          3: "var(--studio-subtle)",
          4: "var(--studio-selected)",
        },
        border: {
          DEFAULT: "var(--studio-line)",
          bright: "#b9c3b4",
          glow: "#31584340",
        },
        accent: {
          purple: "rgb(var(--studio-forest-rgb) / <alpha-value>)",
          violet: "#475d4d",
          blue: "#315843",
          cyan: "rgb(var(--studio-forest-rgb) / <alpha-value>)",
          green: "#37654d",
          amber: "#86541f",
          red: "#983e34",
          pink: "#795064",
        },
        text: {
          primary: "var(--studio-ink)",
          secondary: "rgb(var(--studio-muted-rgb) / <alpha-value>)",
          muted: "#5a665b",
          ghost: "#626d63",
        },
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono", "Fira Code", "monospace"],
      },
      backgroundImage: {
        "gradient-radial": "radial-gradient(var(--tw-gradient-stops))",
        "grid-pattern":
          "linear-gradient(rgba(65,84,66,0.04) 1px, transparent 1px), linear-gradient(90deg, rgba(65,84,66,0.04) 1px, transparent 1px)",
      },
      backgroundSize: {
        grid: "32px 32px",
      },
      animation: {
        "pulse-slow": "pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite",
        "float": "float 6s ease-in-out infinite",
        "glow": "glow 2s ease-in-out infinite alternate",
        "slide-in": "slideIn 0.3s ease-out",
        "fade-in": "fadeIn 0.2s ease-out",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-6px)" },
        },
        glow: {
          "0%": { boxShadow: "0 0 5px rgba(34,46,38,0.10)" },
          "100%": { boxShadow: "0 0 20px rgba(99,102,241,0.6), 0 0 40px rgba(99,102,241,0.2)" },
        },
        slideIn: {
          "0%": { transform: "translateX(100%)", opacity: "0" },
          "100%": { transform: "translateX(0)", opacity: "1" },
        },
        fadeIn: {
          "0%": { opacity: "0", transform: "translateY(4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
      boxShadow: {
        glow: "0 0 15px rgba(34,46,38,0.10)",
        "glow-lg": "0 0 30px rgba(34,46,38,0.12)",
        "glow-green": "0 0 15px rgba(49,88,67,0.12)",
        "inner-glow": "inset 0 1px 0 rgba(65,84,66,0.03)",
        card: "0 2px 8px rgba(34,46,38,0.07)",
      },
    },
  },
  plugins: [],
};

export default config;
